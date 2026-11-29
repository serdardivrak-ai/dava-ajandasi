#!/usr/bin/env python3
"""
Dava Ajandası — Sesli Not Transkripsiyon ve Yapılandırma Botu (Adım Y4).

Klasördeki `ses-*.{m4a,ogg,mp3,wav,webm}` dosyalarını (ve varsa yanındaki `.meta.json`
bağlamını) işler, yapılandırılabilir sağlayıcı (`openai`, `faster-whisper`, `mock`) ile
metne döker, atomik olarak `not-<id>.md` (YAML frontmatter + özet + `- [ ]` görevler +
`<details>` ham transkript) üretir ve başarıyla işlenen sesi `islenen-sesler/` altına taşır.
Hata durumunda ses dosyasını ASLA silmez.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import tempfile
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Callable

sys.path.insert(0, str(Path(__file__).resolve().parent))
import indeks_olustur  # noqa: E402

AUDIO_EXTS = {".m4a", ".ogg", ".mp3", ".wav", ".webm", ".opus"}
DONE_DIR_NAME = "islenen-sesler"
BOT_ADI = "ses_notu_botu"


def atomic_write_text(target: Path, text: str) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(prefix=f".{target.name}.", suffix=".tmp", dir=str(target.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, target)
    except Exception:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass
        raise


def transcribe_audio(audio_path: Path, provider: str = "faster-whisper", config: dict[str, Any] | None = None) -> str:
    cfg = config or {}
    prov = str(provider or "faster-whisper").strip().lower()

    if prov == "mock":
        mock_text = cfg.get("mock_text")
        if mock_text is not None:
            return str(mock_text)
        sidecar = audio_path.with_suffix(".txt")
        if sidecar.exists():
            return sidecar.read_text(encoding="utf-8").strip()
        return f"Örnek transkript ({audio_path.name}). Yapılacak: Müvekkil ile görüşülecek."

    if prov == "faster-whisper":
        try:
            from faster_whisper import WhisperModel  # type: ignore
        except ImportError as exc:
            raise RuntimeError("faster-whisper kurulu değil (pip install faster-whisper)") from exc
        model_size = str(cfg.get("whisper_model") or "medium")
        device = str(cfg.get("whisper_device") or "auto")
        model = WhisperModel(model_size, device=device)
        segments, _ = model.transcribe(str(audio_path), language="tr")
        return " ".join(seg.text.strip() for seg in segments if seg.text and seg.text.strip()).strip()

    if prov == "openai":
        api_key = str(cfg.get("openai_api_key") or os.environ.get("OPENAI_API_KEY") or "").strip()
        if not api_key:
            raise RuntimeError("OPENAI_API_KEY tanımlı değil")
        boundary = "----DavaAjandasiBoundary7MA4YWxkTrZu0gW"
        audio_bytes = audio_path.read_bytes()
        model_name = str(cfg.get("openai_model") or "whisper-1")
        parts = [
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\n{model_name}\r\n".encode("utf-8"),
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"language\"\r\n\r\ntr\r\n".encode("utf-8"),
            (
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{audio_path.name}\"\r\n"
                f"Content-Type: application/octet-stream\r\n\r\n"
            ).encode("utf-8")
            + audio_bytes
            + b"\r\n",
            f"--{boundary}--\r\n".encode("utf-8"),
        ]
        body = b"".join(parts)
        req = urllib.request.Request(
            "https://api.openai.com/v1/audio/transcriptions",
            data=body,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": f"multipart/form-data; boundary={boundary}",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=120) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        return str(payload.get("text") or "").strip()

    raise ValueError(f"Desteklenmeyen transkripsiyon sağlayıcısı: {provider}")


def extract_tasks_and_esas(transcript: str) -> tuple[list[str], str]:
    esas_m = re.search(r"\b((?:19|20)\d{2}\s*/\s*\d{1,6})\b", transcript)
    esas_no = re.sub(r"\s*/\s*", "/", esas_m.group(1)) if esas_m else ""

    tasks: list[str] = []
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", transcript) if s.strip()]
    task_rx = re.compile(
        r"(yap[ıi]lacak|haz[ıi]rlanacak|gönderilecek|istenecek|aranacak|sunulacak|bildirilecek|yat[ıi]r[ıi]lacak|kontrol\s+edilecek|itiraz\s+edilecek)",
        re.I,
    )
    for sent in sentences:
        if task_rx.search(sent):
            clean = re.sub(r"^(?:yap[ıi]lacak\s*[:\-]\s*)", "", sent, flags=re.I).strip()
            if clean and clean not in tasks:
                tasks.append(clean)
    return tasks, esas_no


def build_voice_note_markdown(
    note_id: str,
    baslik: str,
    tarih: str,
    transcript: str,
    meta: dict[str, Any],
    audio_name: str,
) -> tuple[str, list[str], str]:
    tasks, detected_esas = extract_tasks_and_esas(transcript)
    esas_no = str(meta.get("esasNo") or detected_esas or "").strip()
    case_key = str(meta.get("caseKey") or "").strip()
    client_id = str(meta.get("clientId") or "").strip()
    muvekkil = str(meta.get("muvekkil") or "").strip()
    now_iso = datetime.now(timezone.utc).isoformat()

    etiketler = ["sesli-not"]
    if isinstance(meta.get("etiketler"), list):
        for t in meta["etiketler"]:
            ts = str(t or "").strip()
            if ts and ts not in etiketler:
                etiketler.append(ts)

    fm_lines = [
        "---",
        f"id: {note_id}",
        f"baslik: {baslik}",
        f"tarih: {tarih}",
    ]
    if case_key:
        fm_lines.append(f"caseKey: {case_key}")
    if esas_no:
        fm_lines.append(f"esasNo: {esas_no}")
    if client_id:
        fm_lines.append(f"clientId: {client_id}")
    if muvekkil:
        fm_lines.append(f"muvekkil: {muvekkil}")
    fm_lines.extend([
        "kaynak: sesli-not",
        f"sesDosyasi: {audio_name}",
        f"etiketler: [{', '.join(etiketler)}]",
        f"updatedAt: {now_iso}",
        "---",
        "",
    ])

    summary_line = transcript[:220].strip() + ("…" if len(transcript) > 220 else "")
    body_lines = [
        f"# {baslik}",
        "",
        "## Özet",
        summary_line or "(Transkript boş)",
        "",
    ]
    if tasks:
        body_lines.append("## Yapılacaklar")
        for t in tasks:
            body_lines.append(f"- [ ] {t}")
        body_lines.append("")

    body_lines.extend([
        "<details><summary>Ham transkript</summary>",
        transcript or "(Boş)",
        "</details>",
        "",
    ])
    return "\n".join(fm_lines + body_lines), tasks, esas_no


def process_voice_notes(
    veri_klasoru: Path,
    provider: str = "faster-whisper",
    config: dict[str, Any] | None = None,
    transcriber: Callable[[Path, str, dict[str, Any] | None], str] | None = None,
) -> dict[str, Any]:
    veri_klasoru = Path(veri_klasoru)
    veri_klasoru.mkdir(parents=True, exist_ok=True)
    fn = transcriber or transcribe_audio

    audio_files = sorted(
        p for p in veri_klasoru.iterdir()
        if p.is_file() and p.name.startswith("ses-") and p.suffix.lower() in AUDIO_EXTS
    )
    processed: list[str] = []
    skipped: list[str] = []
    errors: list[dict[str, str]] = []

    for audio_path in audio_files:
        stem = audio_path.stem  # ses-<ts>-<id>
        meta_path = veri_klasoru / f"{stem}.meta.json"
        meta: dict[str, Any] = {}
        if meta_path.exists():
            try:
                loaded = json.loads(meta_path.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    meta = loaded
            except Exception:
                meta = {}

        note_id = str(meta.get("noteId") or f"not_{re.sub(r'^ses[-_]', '', stem)}")
        safe_md_name = f"{note_id.replace('not_', 'not-')}.md"
        md_target = veri_klasoru / safe_md_name

        try:
            transcript = fn(audio_path, provider, config)
            if not str(transcript or "").strip():
                raise RuntimeError("Boş transkript döndü")
        except Exception as exc:
            # Hata durumunda ses dosyası ASLA silinmez
            errors.append({"dosya": audio_path.name, "hata": str(exc)})
            continue

        tarih = str(meta.get("tarih") or date.today().isoformat())
        baslik = str(meta.get("baslik") or f"Sesli Not ({tarih})").strip()
        md_content, tasks, esas_no = build_voice_note_markdown(
            note_id=note_id,
            baslik=baslik,
            tarih=tarih,
            transcript=transcript.strip(),
            meta=meta,
            audio_name=audio_path.name,
        )
        atomic_write_text(md_target, md_content)

        # Uygulamanın notu anında güncelleyebilmesi için komut-*.json yaz
        cmd_id = f"cmd_ses_{stem}"
        cmd_file = veri_klasoru / f"komut-ses-{stem}.json"
        cmd_payload = {
            "surum": 1,
            "kaynak": "ses_notu_botu",
            "olusturuldu": datetime.now(timezone.utc).isoformat(),
            "komutlar": [
                {
                    "id": cmd_id,
                    "islem": "not_guncelle",
                    "kaynak": "ses_notu_botu",
                    "veri": {
                        "id": note_id,
                        "baslik": baslik,
                        "tarih": tarih,
                        "caseKey": str(meta.get("caseKey") or ""),
                        "esasNo": esas_no,
                        "clientId": str(meta.get("clientId") or ""),
                        "muvekkil": str(meta.get("muvekkil") or ""),
                        "etiketler": ["sesli-not"],
                        "sesDosyasi": audio_path.name,
                        "durum": "hazir",
                        "icerikMd": md_content.split("---\n", 2)[-1].strip(),
                    },
                }
            ],
        }
        atomic_write_text(cmd_file, json.dumps(cmd_payload, ensure_ascii=False, indent=2) + "\n")

        # Başarılı işlenen sesi ve meta dosyasını islenen-sesler/ klasörüne taşı
        done_dir = veri_klasoru / DONE_DIR_NAME
        done_dir.mkdir(parents=True, exist_ok=True)
        shutil.move(str(audio_path), str(done_dir / audio_path.name))
        if meta_path.exists():
            shutil.move(str(meta_path), str(done_dir / meta_path.name))
        processed.append(audio_path.name)

    if processed:
        try:
            indeks_olustur.build_index_and_worklist(veri_klasoru)
        except Exception:
            pass

    return {
        "ok": len(errors) == 0,
        "islenen": processed,
        "atlanan": skipped,
        "hatalar": errors,
    }


def bot_durum_duraklatildi_mi(bot_adi: str, klasorler=()) -> bool:
    """`bot-durum.json` → `botlar.<ad>.duraklatildi` true ise True döndürür.

    Paket B madde 3: bot, herhangi bir kaynaktan çalıştırılsa da duraklatma
    bayrağını okur. Aday konumlar: veri klasörü, `AJANDA_VERI_KLASORU`,
    çalışma dizini ve bot klasörü.
    """
    aday_yollar = []
    for klasor in klasorler or ():
        if klasor:
            aday_yollar.append(Path(klasor) / "bot-durum.json")
    env = os.environ.get("AJANDA_VERI_KLASORU")
    if env:
        aday_yollar.append(Path(env) / "bot-durum.json")
    aday_yollar.append(Path.cwd() / "bot-durum.json")
    aday_yollar.append(Path(__file__).resolve().parent / "bot-durum.json")
    gorulen = set()
    for yol in aday_yollar:
        try:
            anahtar = str(yol.resolve())
        except OSError:
            anahtar = str(yol)
        if anahtar in gorulen:
            continue
        gorulen.add(anahtar)
        try:
            if not yol.exists():
                continue
            veri = json.loads(yol.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        botlar = veri.get("botlar") if isinstance(veri, dict) else None
        if isinstance(botlar, dict):
            kayit = botlar.get(bot_adi)
            if isinstance(kayit, dict) and bool(kayit.get("duraklatildi")):
                return True
    return False


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Dava Ajandası Sesli Not Botu")
    parser.add_argument("--veri-klasoru", default=os.environ.get("AJANDA_VERI_KLASORU", "."), help="Veri klasörü")
    parser.add_argument("--provider", default=os.environ.get("SES_NOTU_PROVIDER", "faster-whisper"), choices=["faster-whisper", "openai", "mock"])
    args = parser.parse_args(argv)
    # Paket B madde 3: duraklatılmış bot çalışmadan kod 0 ile çıkar.
    # NOT: `openai` sağlayıcı seçeneği olduğu gibi bırakıldı; gözetmen
    # `--provider` vermez (varsayılan `faster-whisper` kalır).
    veri_klasoru = Path(args.veri_klasoru)
    if bot_durum_duraklatildi_mi(BOT_ADI, [veri_klasoru]):
        print("duraklatıldı")
        return 0
    res = process_voice_notes(veri_klasoru, provider=args.provider)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
