#!/usr/bin/env python3
"""
Dava Ajandası — Tek Merkezî İndeks, Otomatik Günlük İş Listesi ve Artımlı Güncelleme Motoru.

Beş temel mimari ilke:
1. Tek merkezî indeks (`ajanda-indeks.json`): Müvekkil kodu, adı, dosyaları, takip durumu
   ve kart bağlantıları tek bir arama indeksinde tutulur; YZ klasörleri tek tek dolaşmaz.
2. Mükerrer bilgileri kaldırma: Dosya/süre/görev sayıları ayrı kartlarda kopyalanmaz,
   yalnızca tek doğru kaynaktan (`dava-ajandasi-yedek.json` + `not-*.md`) dinamik hesaplanır;
   Markdown kartlarında sabit yazılmış eski sayılar tutarsızlık olarak raporlanır.
3. Otomatik günlük iş listesi (`gunluk-is-listesi.json` & `.md`): Ara kararlar, süreler,
   duruşmalar ve tamamlanmamış `- [ ]` işler hazır liste olarak derlenir.
4. Katmanlı okuma desteği: Katman 1 (kısa müvekkil/ajanda özeti), Katman 2 (dava/müvekkil kartı),
   Katman 3 (tam `.md` / evrak metni yalnızca dosya bağlantısıyla gerektiğinde okunur).
5. Artımlı güncelleme (`indeks-durum.json`): SHA-256 + mtime + boyut manifesti ile yalnızca
   değişen/eklenen/silinen dosyalar işlenir (`--tam` ile tam yenileme desteklenir).
6. İki katmanlı arşiv, tek dosya: `ajanda-indeks.json` içinde mevcut üst düzey alanlar aktif
   katmandır; yanına eklenen tek `"arsiv"` anahtarı arşiv katmanıdır. Varsayılan özet ve arama
   yalnızca üst düzey aktif alanları okur; arşiv bölümüne yalnızca MCP `arsiv_ara` erişir.
   Aktiflik kuralı `bot/aktiflik.py`'den alınır (Paket F); `aktif` / `durumKaynak` dava kartında,
   `archived` müvekkilde tanımlıdır. Kimlik numaraları yalnız maskeli olarak yazılır.

Yalnızca Python standart kütüphanesi kullanır; harici paket ve ağ çağrısı yoktur.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

INDEKS_DOSYASI = "ajanda-indeks.json"
IS_LISTESI_JSON = "gunluk-is-listesi.json"
IS_LISTESI_MD = "gunluk-is-listesi.md"
DURUM_MANIFESTI = "indeks-durum.json"
YEDEK_DOSYASI = "dava-ajandasi-yedek.json"
SURELER_DOSYASI = "otomatik-sureler.json"

_TR_LOWER_MAP = str.maketrans({"I": "ı", "İ": "i"})

try:
    # Aktiflik kuralının tek kaynağı Paket F'dir; geçici kopya da aynı imzayı taşır.
    from aktiflik import (  # type: ignore
        ARSIV_ONCEK as _ARSIV_ONCEK,
        dosya_aktif_mi as _dosya_aktif_mi,
        dosya_anahtari as _dosya_anahtari,
        norm_text as _norm_text_aktiflik,
    )
except ImportError as exc:  # pragma: no cover - kurulum hatası açıkça görünür
    raise RuntimeError(
        "bot/aktiflik.py bulunamadı. Paket F imzası (dosya_aktif_mi) gereklidir."
    ) from exc


def tr_lower(s: str) -> str:
    return str(s or "").translate(_TR_LOWER_MAP).lower()


def norm_text(s: str) -> str:
    return re.sub(r"\s+", " ", tr_lower(s)).strip()


def client_name_key(ad: str) -> str:
    t = tr_lower(ad).replace("'", " ").replace("’", " ")
    t = re.sub(r"(?:^|[\s.])(?:av|dr)(?=[\s.]|$)", " ", t)
    return re.sub(r"[\s.]+", "", t).strip()


def _durum_kaynak(case: dict[str, Any], aktif: bool) -> str:
    """Sınıflandırmanın kaynağını dava kartındaki `durumKaynak` alanıyla uyumlu döndürür."""
    if case.get("durumKaynak"):
        return str(case["durumKaynak"])
    if case.get("aktif") is not None:
        return "davaKarti"
    durum = _norm_text_aktiflik(
        case.get("uyapDurumu") or case.get("uyapStatus") or case.get("takip") or ""
    )
    if not aktif and any(durum.startswith(oncek) for oncek in _ARSIV_ONCEK):
        return "uyapDurumu"
    if aktif and any(durum.startswith(oncek) for oncek in _ARSIV_ONCEK):
        return "acikIs"
    return "uyapDurumu" if durum else "varsayilanAktif"


def _case_open_isler(
    case_key: str,
    case: dict[str, Any],
    items: list[dict[str, Any]],
    sure_kayitlari: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """F imzasındaki `acik_isler` listesini yedek kayıtlarından ve süre dosyasından kurar."""
    out: list[dict[str, Any]] = []
    for it in items:
        if it.get("done") or str(it.get("caseKey") or "") != case_key:
            continue
        tip = str(it.get("type") or "")
        tarih = str(it.get("date") or "")
        out.append({
            "sonGun": tarih if tip == "sure" else "",
            "durum": "durusma" if tip in ("durusma", "on_inceleme", "kesif") else "",
            "tarih": tarih if tip in ("durusma", "on_inceleme", "kesif") else "",
        })
    anahtar = _dosya_anahtari(case.get("court") or case.get("mahkeme"), case.get("no") or case.get("esasNo"))
    if anahtar and not anahtar.endswith("|"):
        for k in sure_kayitlari:
            k_anahtar = _dosya_anahtari(k.get("mahkeme"), k.get("esasNo") or k.get("esas"))
            if k_anahtar != anahtar:
                continue
            durum = str(k.get("durum") or "")
            if k.get("tarih") and durum != "hesaplandi":
                durum = "durusma"
            out.append({
                "sonGun": str(k.get("sonGun") or ""),
                "durum": durum,
                "tarih": str(k.get("tarih") or ""),
            })
    return out


def case_aktif(
    case: dict[str, Any],
    acik_isler: list[dict[str, Any]],
    bugun: date,
) -> tuple[bool, str]:
    """Dava kartı ve açık işlerden (paket F kuralı) aktif/arşiv kararı verir."""
    if case.get("aktif") is not None:
        ham = case["aktif"]
        aktif = ham if isinstance(ham, bool) else tr_lower(str(ham)) in ("true", "1", "aktif", "evet")
        return bool(aktif), _durum_kaynak(case, bool(aktif))
    durum = case.get("uyapDurumu") or case.get("uyapStatus") or case.get("takip") or ""
    aktif = bool(_dosya_aktif_mi({"uyapDurumu": durum}, acik_isler, bugun=bugun))
    return aktif, _durum_kaynak({**case, "uyapDurumu": durum}, aktif)


def _client_case_keys(client: dict[str, Any], cid: str, cases: dict[str, dict[str, Any]]) -> set[str]:
    """Bir müvekkilin bağlı olduğu dosya anahtarlarını dava kartlarından türetir."""
    ad = str(client.get("ad") or "")
    ad_key = client_name_key(ad)
    keys: set[str] = set()
    for case_key, c in cases.items():
        parties = c.get("parties") or []
        eslesdi = (
            (isinstance(c.get("clientIds"), list) and cid in c["clientIds"])
            or any(isinstance(p, dict) and p.get("muvekkil") and client_name_key(p.get("ad", "")) == ad_key for p in parties)
            or any(client_name_key(n) == ad_key for n in str(c.get("client") or "").split(";") if n.strip())
        )
        if eslesdi:
            keys.add(case_key)
    return keys


def _maskele_numara(deger: object) -> str:
    """Kimlik numarasını yalnız son dört hanesiyle indekse yazılabilir biçime getirir."""
    parcalar = []
    for parca in str(deger or "").split(" ; "):
        s = str(parca).strip()
        if not s:
            continue
        parcalar.append(("*" * max(0, len(s) - 4) + s[-4:]) if len(s) > 4 else ("*" * len(s)))
    return " ; ".join(parcalar)


def _kimlik_alanlari(client: dict[str, Any]) -> dict[str, Any]:
    """İndekse yalnız maskeli kimlik bilgisi yazar; tam numara asla yazılmaz."""
    kimlik = client.get("kimlik") if isinstance(client.get("kimlik"), dict) else {}

    def al(*adlar: str) -> str:
        for ad in adlar:
            deger = client.get(ad) or kimlik.get(ad)
            if deger:
                return str(deger)
        return ""

    return {
        "tur": al("tur", "mukellefTuru", "müvekkilTuru"),
        "tckn": _maskele_numara(al("tckn", "TCKN", "müvekkilTCKN")),
        "vkn": _maskele_numara(al("vkn", "VKN", "müvekkilVKN")),
        "vergiDairesi": al("vergiDairesi", "vergi_dairesi"),
        "kimlikDurumu": al("kimlikDurumu", "kimlik_durumu", "identityStatus") or "Doğrulanmadı",
        "kaynakDosya": al("kimlikKaynakDosyasi", "kaynakDosya", "kimlikDosyasi") or "dava-ajandasi-yedek.json",
    }


def build_arsiv_indeks(
    cases: dict[str, dict[str, Any]],
    clients: dict[str, dict[str, Any]],
    notes: dict[str, dict[str, Any]],
    aktif_case_keys: set[str],
    durum_kaynaklari: dict[str, str],
    today_s: str,
    now_iso: str,
) -> dict[str, Any]:
    """Yalnız istenince yüklenecek ayrı arşiv katmanını üretir."""
    arsiv_keys = set(cases) - set(aktif_case_keys)
    arsiv_davalar: list[dict[str, Any]] = []
    for case_key in sorted(arsiv_keys):
        c = cases[case_key]
        arsiv_davalar.append({
            "caseKey": case_key,
            "kod": str(c.get("code") or ""),
            "mahkeme": str(c.get("court") or c.get("mahkeme") or ""),
            "esasNo": str(c.get("no") or c.get("esasNo") or ""),
            "muvekkiller": [p["ad"] for p in (c.get("parties") or []) if isinstance(p, dict) and p.get("muvekkil") and p.get("ad")],
            "takipDurumu": str(c.get("takip") or c.get("uyapStatus") or ""),
            "aktif": False,
            "durumKaynak": durum_kaynaklari.get(case_key, "uyapDurumu"),
            "etiket": "Arşiv",
            "kartBaglantisi": f"case://{case_key}",
        })

    arsiv_muvekkiller: list[dict[str, Any]] = []
    for cid, cl in sorted(clients.items(), key=lambda kv: tr_lower(kv[1].get("ad", ""))):
        linked = _client_case_keys(cl, cid, cases)
        arsiv_linked = sorted(linked & arsiv_keys)
        if not cl.get("archived") and not arsiv_linked:
            continue
        kod = str(cl.get("kod") or cl.get("mkod") or "")
        if not kod:
            for case_key in sorted(linked):
                aday = str(cases[case_key].get("code") or "")
                m = re.match(r"^([A-Za-zÇĞİÖŞÜçğıöşü]{1,4}\d{2,6})", aday)
                if m:
                    kod = m.group(1).upper()
                    break
        arsiv_muvekkiller.append({
            "kod": kod,
            "mkod": str(cl.get("mkod") or cl.get("Mkod") or kod or ""),
            "id": cid,
            "ad": str(cl.get("ad") or ""),
            "archived": True,
            "dosyalar": [
                {
                    "caseKey": case_key,
                    "kod": str(cases[case_key].get("code") or ""),
                    "mahkeme": str(cases[case_key].get("court") or ""),
                    "esasNo": str(cases[case_key].get("no") or ""),
                    "aktif": False,
                    "durumKaynak": durum_kaynaklari.get(case_key, "uyapDurumu"),
                }
                for case_key in arsiv_linked
            ],
            "kartBaglantisi": f"client://{cid}",
            "_kimlik": _kimlik_alanlari(cl),
        })

    arsiv_muvekkil_idleri = {m["id"] for m in arsiv_muvekkiller}
    arsiv_notlar = [
        {
            "id": nt["id"],
            "dosyaAdi": nt["dosyaAdi"],
            "baslik": nt["baslik"],
            "tarih": nt["tarih"],
            "caseKey": nt["caseKey"],
            "esasNo": nt["esasNo"],
            "muvekkil": nt["muvekkil"],
            "etiket": "Arşiv",
        }
        for nt in sorted(notes.values(), key=lambda x: str(x.get("updatedAt") or x.get("tarih") or ""), reverse=True)
        if nt.get("archived") or str(nt.get("caseKey") or "") in arsiv_keys
        or any(client_name_key(nt.get("muvekkil", "")) == client_name_key(m.get("ad", "")) for m in arsiv_muvekkiller)
        or str(nt.get("clientId") or "") in arsiv_muvekkil_idleri
    ]

    return {
        "surum": 1,
        "katman": "arsiv",
        "uretim": now_iso,
        "tarih": today_s,
        "ozetSayilar": {
            "muvekkil": len(arsiv_muvekkiller),
            "dava": len(arsiv_davalar),
            "not": len(arsiv_notlar),
        },
        "muvekkiller": arsiv_muvekkiller,
        "davalar": arsiv_davalar,
        "notlar": arsiv_notlar,
    }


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


def atomic_write_json(target: Path, payload: Any) -> None:
    atomic_write_text(target, json.dumps(payload, ensure_ascii=False, indent=2) + "\n")


def file_signature(path: Path) -> dict[str, Any]:
    st = path.stat()
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return {
        "mtime_ns": st.st_mtime_ns,
        "size": st.st_size,
        "sha256": h.hexdigest(),
    }


def parse_md_frontmatter_and_tasks(text: str, file_name: str = "") -> dict[str, Any]:
    raw = str(text or "").lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    meta: dict[str, Any] = {}
    body = raw
    m = re.match(r"^---\n([\s\S]*?)\n---\n?([\s\S]*)$", raw)
    if m:
        for line in m.group(1).split("\n"):
            kv = re.match(r"^([a-zA-Z0-9_]+)\s*:\s*(.*)$", line)
            if not kv:
                continue
            k, v = kv.group(1), kv.group(2).strip()
            if k == "etiketler" and v.startswith("[") and v.endswith("]"):
                meta[k] = [
                    x.strip().strip("'\"")
                    for x in v[1:-1].split(",")
                    if x.strip().strip("'\"")
                ]
            else:
                meta[k] = v.strip("'\"")
        body = m.group(2)

    stem = re.sub(r"\.md$", "", file_name, flags=re.I)
    clean_stem = re.sub(r"^not[-_]", "", stem, flags=re.I)
    note_id = meta.get("id") or (f"not_{clean_stem}" if clean_stem else f"not_{hashlib.sha1(raw.encode()).hexdigest()[:8]}")
    h1 = re.search(r"^#\s+(.+)$", body, flags=re.M)
    baslik = meta.get("baslik") or (h1.group(1).strip() if h1 else stem or "Başlıksız not")

    tasks: list[dict[str, Any]] = []
    hardcoded_counts: list[dict[str, Any]] = []
    for idx, line in enumerate(body.split("\n")):
        tm = re.match(r"^\s*[-*]\s+\[([ xX])\]\s+(.*)$", line)
        if tm:
            tasks.append({
                "satir": idx,
                "tamamlandi": tm.group(1).lower() == "x",
                "metin": tm.group(2).strip(),
            })
        # Mükerrer sayı denetimi (ör. "Dosya sayısı: 4" veya "Toplam 3 dava")
        cm = re.search(r"(?:dosya\s*say[ıi]s[ıi]\s*[:=]\s*(\d+)|toplam\s+(\d+)\s+(?:dosya|dava))", tr_lower(line))
        if cm:
            num = int(cm.group(1) or cm.group(2))
            hardcoded_counts.append({"satir": idx, "beyanEdilenSayi": num, "metin": line.strip()})

    return {
        "id": note_id,
        "dosyaAdi": file_name,
        "baslik": baslik,
        "tarih": meta.get("tarih", ""),
        "caseKey": meta.get("caseKey", ""),
        "esasNo": meta.get("esasNo", ""),
        "clientId": meta.get("clientId", ""),
        "muvekkil": meta.get("muvekkil", ""),
        "etiketler": meta.get("etiketler", []) if isinstance(meta.get("etiketler"), list) else [],
        "kaynak": meta.get("kaynak", "md-dosya"),
        "updatedAt": meta.get("updatedAt", ""),
        "acikGorevler": [t for t in tasks if not t["tamamlandi"]],
        "tumGorevSayisi": len(tasks),
        "karakterUzunlugu": len(body),
        "hardcodedCounts": hardcoded_counts,
    }


def _derive_client_code(client: dict[str, Any], linked_cases: list[dict[str, Any]], idx_pos: int) -> str:
    explicit = str(client.get("kod") or "").strip()
    if explicit:
        return explicit
    for c in linked_cases:
        code = str(c.get("kod") or c.get("code") or "").strip()
        if code:
            m = re.match(r"^([A-Za-zÇĞİÖŞÜçğıöşü]{1,4}\d{2,6})", code)
            if m:
                return m.group(1).upper()
    return f"M{idx_pos:04d}"


def build_index_and_worklist(
    veri_klasoru: Path,
    bugun: date | None = None,
    tam_yenile: bool = False,
) -> dict[str, Any]:
    """
    Artımlı olarak tek merkezî indeks (`ajanda-indeks.json`) ve günlük iş listesi
    (`gunluk-is-listesi.json`, `gunluk-is-listesi.md`) üretir.
    """
    veri_klasoru = Path(veri_klasoru)
    veri_klasoru.mkdir(parents=True, exist_ok=True)
    today = bugun or date.today()
    today_s = today.isoformat()
    week_s = (today + timedelta(days=7)).isoformat()
    now_iso = datetime.now(timezone.utc).isoformat()

    manifest_path = veri_klasoru / DURUM_MANIFESTI
    indeks_path = veri_klasoru / INDEKS_DOSYASI
    is_json_path = veri_klasoru / IS_LISTESI_JSON
    is_md_path = veri_klasoru / IS_LISTESI_MD
    eski_arsiv_var = bool(list(veri_klasoru.glob("*-indeks-arsiv.json")))
    eski_arsiv_uyarisi = (
        "Eski arşiv dosyası artık kullanılmıyor, elle silebilirsiniz" if eski_arsiv_var else ""
    )

    prev_manifest: dict[str, Any] = {}
    if not tam_yenile and manifest_path.exists():
        try:
            prev_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception:
            prev_manifest = {}

    prev_files: dict[str, Any] = prev_manifest.get("dosyalar", {}) if isinstance(prev_manifest, dict) else {}
    prev_md_cache: dict[str, Any] = prev_manifest.get("notOnbellek", {}) if isinstance(prev_manifest, dict) else {}

    # İzlenen dosyaları topla
    watched: dict[str, Path] = {}
    yedek_path = veri_klasoru / YEDEK_DOSYASI
    if yedek_path.exists():
        watched[YEDEK_DOSYASI] = yedek_path
    sureler_path = veri_klasoru / SURELER_DOSYASI
    if sureler_path.exists():
        watched[SURELER_DOSYASI] = sureler_path
    for md_file in sorted(veri_klasoru.glob("not-*.md")):
        if md_file.is_file():
            watched[md_file.name] = md_file

    # Değişiklik tespiti (artımlı kontrol)
    cur_files: dict[str, Any] = {}
    changed_files: list[str] = []
    removed_files = [name for name in prev_files.keys() if name not in watched]

    for name, path in watched.items():
        prev_sig = prev_files.get(name)
        st = path.stat()
        if (
            not tam_yenile
            and prev_sig
            and prev_sig.get("mtime_ns") == st.st_mtime_ns
            and prev_sig.get("size") == st.st_size
        ):
            cur_files[name] = prev_sig
        else:
            sig = file_signature(path)
            cur_files[name] = sig
            if tam_yenile or not prev_sig or prev_sig.get("sha256") != sig["sha256"]:
                changed_files.append(name)

    tarih_degisti = prev_manifest.get("sonTarih") != today_s
    cikti_eksik = not (
        indeks_path.exists() and is_json_path.exists() and is_md_path.exists()
    )

    if not tam_yenile and not changed_files and not removed_files and not tarih_degisti and not cikti_eksik:
        return {
            "durum": "degisiklik_yok",
            "artimliAtlandi": True,
            "degisenDosyalar": [],
            "silinenDosyalar": [],
            "indeksYolu": str(indeks_path),
            "isListesiYolu": str(is_json_path),
            "uyari": eski_arsiv_uyarisi,
        }

    # Yedek verisini oku
    backup_data: dict[str, Any] = {"items": [], "cases": {}, "clients": {}, "notes": []}
    if yedek_path.exists():
        try:
            loaded = json.loads(yedek_path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                backup_data = loaded
        except Exception:
            pass

    sure_kayitlari: list[dict[str, Any]] = []
    if sureler_path.exists():
        try:
            sure_data = json.loads(sureler_path.read_text(encoding="utf-8"))
            if isinstance(sure_data, dict):
                sure_kayitlari = [k for k in (sure_data.get("kayitlar") or []) if isinstance(k, dict)]
        except Exception:
            sure_kayitlari = []

    tum_items: list[dict[str, Any]] = [
        x for x in (backup_data.get("items") or []) if isinstance(x, dict) and not x.get("archived")
    ]
    tum_cases: dict[str, dict[str, Any]] = {
        k: v for k, v in (backup_data.get("cases") or {}).items() if isinstance(v, dict)
    }
    tum_clients: dict[str, dict[str, Any]] = {
        k: v for k, v in (backup_data.get("clients") or {}).items() if isinstance(v, dict)
    }

    # Aktif/arşiv kararı: dava kartındaki `aktif`/`durumKaynak` alanları prioritize edilir;
    # aksi halde Paket F'nin `dosya_aktif_mi` kuralı uygulanır.
    aktif_case_keys: set[str] = set()
    durum_kaynaklari: dict[str, str] = {}
    for case_key, c in tum_cases.items():
        acik_isler = _case_open_isler(case_key, c, tum_items, sure_kayitlari)
        aktif, kaynak = case_aktif(c, acik_isler, today)
        durum_kaynaklari[case_key] = kaynak
        if aktif:
            aktif_case_keys.add(case_key)

    items: list[dict[str, Any]] = [
        i for i in tum_items
        if not str(i.get("caseKey") or "") or str(i.get("caseKey")) in aktif_case_keys
    ]
    cases_map: dict[str, dict[str, Any]] = {
        k: v for k, v in tum_cases.items() if k in aktif_case_keys
    }
    clients_map: dict[str, dict[str, Any]] = {
        k: v for k, v in tum_clients.items() if not v.get("archived")
    }

    # Markdown dosyalarını artımlı ayrıştır (yalnızca değişen .md dosyaları yeniden okunur)
    new_md_cache: dict[str, Any] = {}
    for name, path in watched.items():
        if not name.startswith("not-") or not name.endswith(".md"):
            continue
        if name not in changed_files and name in prev_md_cache:
            new_md_cache[name] = prev_md_cache[name]
        else:
            try:
                content = path.read_text(encoding="utf-8")
                new_md_cache[name] = parse_md_frontmatter_and_tasks(content, name)
            except Exception:
                continue

    # Yedekteki notları ve .md dosyalarını id bazında tekilleştir (mükerrerliği önle)
    tum_notlar: dict[str, dict[str, Any]] = {}
    for n in (backup_data.get("notes") or []):
        if not isinstance(n, dict):
            continue
        nid = str(n.get("id") or "").strip()
        if not nid:
            continue
        parsed = parse_md_frontmatter_and_tasks(str(n.get("icerikMd") or ""), f"{nid.replace('not_', 'not-')}.md")
        parsed.update({
            "id": nid,
            "baslik": str(n.get("baslik") or parsed["baslik"]),
            "tarih": str(n.get("tarih") or parsed["tarih"]),
            "caseKey": str(n.get("caseKey") or parsed["caseKey"]),
            "esasNo": str(n.get("esasNo") or parsed["esasNo"]),
            "clientId": str(n.get("clientId") or parsed["clientId"]),
            "muvekkil": str(n.get("muvekkil") or parsed["muvekkil"]),
            "etiketler": n.get("etiketler") if isinstance(n.get("etiketler"), list) else parsed["etiketler"],
            "kaynak": str(n.get("kaynak") or parsed["kaynak"]),
            "updatedAt": str(n.get("updatedAt") or parsed["updatedAt"]),
            "archived": bool(n.get("archived")),
        })
        tum_notlar[nid] = parsed

    for md_entry in new_md_cache.values():
        nid = md_entry["id"]
        ex = tum_notlar.get(nid)
        if not ex or str(md_entry.get("updatedAt", "")) >= str(ex.get("updatedAt", "")):
            tum_notlar[nid] = {**md_entry, "archived": bool(ex and ex.get("archived"))}

    notes_by_id: dict[str, dict[str, Any]] = {
        nid: nt for nid, nt in tum_notlar.items()
        if not nt.get("archived")
        and (not str(nt.get("caseKey") or "") or str(nt.get("caseKey")) in aktif_case_keys)
    }

    # Dava bazlı dinamik ilişkilendirme (mükerrer sayı tutulmaz, tek kaynaktan hesaplanır)
    items_by_case: dict[str, list[dict[str, Any]]] = {}
    for it in items:
        ck = str(it.get("caseKey") or "")
        if ck:
            items_by_case.setdefault(ck, []).append(it)

    notes_by_case: dict[str, list[dict[str, Any]]] = {}
    for nt in notes_by_id.values():
        ck = str(nt.get("caseKey") or "")
        if ck:
            notes_by_case.setdefault(ck, []).append(nt)

    # Müvekkil listesi + davalardan türetilmiş eksiksiz tek merkezî indeks
    clients_by_key: dict[str, dict[str, Any]] = {}
    for cid, cl in clients_map.items():
        ck_name = client_name_key(cl.get("ad", ""))
        clients_by_key[ck_name or cid] = {"id": cid, **cl}

    # Sadece davalarda geçen ama henüz S.clients'ta olmayan müvekkilleri de indekse ekle
    for ck, c in cases_map.items():
        for p in (c.get("parties") or []):
            if isinstance(p, dict) and p.get("muvekkil") and p.get("ad"):
                nk = client_name_key(p["ad"])
                if nk and nk not in clients_by_key:
                    clients_by_key[nk] = {
                        "id": f"cl_auto_{hashlib.sha1(nk.encode()).hexdigest()[:8]}",
                        "ad": str(p["ad"]).strip(),
                        "telefonlar": [],
                        "epostalar": [c["clientEmail"]] if c.get("clientEmail") else [],
                        "adres": "",
                        "iletisimTercihi": "",
                        "vekaletname": {},
                        "notMd": "",
                    }

    # Tutarsızlık denetimi listesi
    tutarsizliklar: list[dict[str, Any]] = []

    muvekkil_indeksi: list[dict[str, Any]] = []
    for pos, (_, cl) in enumerate(sorted(clients_by_key.items(), key=lambda kv: tr_lower(kv[1].get("ad", ""))), start=1):
        cid = cl["id"]
        ck_name = client_name_key(cl.get("ad", ""))
        linked_cases: list[dict[str, Any]] = []
        for case_k, c in cases_map.items():
            parties = c.get("parties") or []
            matched = (
                (isinstance(c.get("clientIds"), list) and cid in c["clientIds"])
                or any(isinstance(p, dict) and p.get("muvekkil") and client_name_key(p.get("ad", "")) == ck_name for p in parties)
                or any(client_name_key(n) == ck_name for n in str(c.get("client") or "").split(";") if n.strip())
            )
            if not matched:
                continue
            c_items = items_by_case.get(case_k, [])
            open_deadlines = [i for i in c_items if i.get("type") == "sure" and not i.get("done")]
            next_hearing = sorted(
                [i for i in c_items if i.get("type") in ("durusma", "on_inceleme", "kesif") and not i.get("done") and str(i.get("date") or "") >= today_s],
                key=lambda x: (x.get("date", "9999"), x.get("time", "99")),
            )
            linked_cases.append({
                "caseKey": case_k,
                "kod": str(c.get("code") or ""),
                "mahkeme": str(c.get("court") or ""),
                "esasNo": str(c.get("no") or ""),
                "takipDurumu": str(c.get("takip") or c.get("uyapStatus") or ("kapsam_disi" if c.get("kapsamDisi") else "aktif")),
                "aktif": True,
                "durumKaynak": durum_kaynaklari.get(case_k, "uyapDurumu"),
                "vekalet": str(c.get("vekalet") or ""),
                "acikSureSayisi": len(open_deadlines),
                "sonrakiDurusma": f"{next_hearing[0]['date']} {next_hearing[0].get('time','')}".strip() if next_hearing else "",
                "kartBaglantisi": f"case://{case_k}",
            })

        kod = _derive_client_code(cl, linked_cases, pos)
        client_notes = [
            nt for nt in notes_by_id.values()
            if nt.get("clientId") == cid or (ck_name and client_name_key(nt.get("muvekkil", "")) == ck_name)
        ]

        # Mükerrer sabit sayı tutarsızlığı kontrolü (müvekkil notMd + bağlı .md notları)
        gercek_dosya_sayisi = len(linked_cases)
        cl_not_parsed = parse_md_frontmatter_and_tasks(str(cl.get("notMd") or ""), f"client-{cid}.md")
        for hc in cl_not_parsed["hardcodedCounts"]:
            if hc["beyanEdilenSayi"] != gercek_dosya_sayisi:
                tutarsizliklar.append({
                    "tur": "mukerrer_dosya_sayisi",
                    "muvekkil": cl.get("ad", ""),
                    "kaynak": f"client://{cid}",
                    "beyanEdilen": hc["beyanEdilenSayi"],
                    "gercekSayi": gercek_dosya_sayisi,
                    "satir": hc["metin"],
                })
        for nt in client_notes:
            for hc in nt.get("hardcodedCounts") or []:
                if hc["beyanEdilenSayi"] != gercek_dosya_sayisi:
                    tutarsizliklar.append({
                        "tur": "mukerrer_dosya_sayisi",
                        "muvekkil": cl.get("ad", ""),
                        "kaynak": nt.get("dosyaAdi") or nt["id"],
                        "beyanEdilen": hc["beyanEdilenSayi"],
                        "gercekSayi": gercek_dosya_sayisi,
                        "satir": hc["metin"],
                    })

        muvekkil_indeksi.append({
            "kod": kod,
            "id": cid,
            "ad": cl.get("ad", ""),
            "telefonlar": cl.get("telefonlar") or [],
            "epostalar": cl.get("epostalar") or [],
            "iletisimTercihi": cl.get("iletisimTercihi") or "",
            "kartBaglantisi": f"client://{cid}",
            "dosyalar": linked_cases,
            "notBaglantilari": [
                {"id": nt["id"], "baslik": nt["baslik"], "dosyaAdi": nt["dosyaAdi"]}
                for nt in client_notes
            ],
        })

    # Dava indeksi (Katman 1/2 hızlı arama)
    dava_indeksi: list[dict[str, Any]] = []
    for case_k, c in sorted(cases_map.items()):
        c_items = items_by_case.get(case_k, [])
        c_notes = notes_by_case.get(case_k, [])
        dava_indeksi.append({
            "caseKey": case_k,
            "kod": str(c.get("code") or ""),
            "mahkeme": str(c.get("court") or ""),
            "esasNo": str(c.get("no") or ""),
            "muvekkiller": [p["ad"] for p in (c.get("parties") or []) if isinstance(p, dict) and p.get("muvekkil") and p.get("ad")],
            "takipDurumu": str(c.get("takip") or c.get("uyapStatus") or ("kapsam_disi" if c.get("kapsamDisi") else "aktif")),
            "aktif": True,
            "durumKaynak": durum_kaynaklari.get(case_k, "uyapDurumu"),
            "kartBaglantisi": f"case://{case_k}",
            "notIdleri": [nt["id"] for nt in c_notes],
            "acikSureSayisi": sum(1 for i in c_items if i.get("type") == "sure" and not i.get("done")),
        })

    # Not dizini (Katman 3: yalnız metadata + dosya yolu; gövde gerektiğinde okunur)
    not_indeksi = [
        {
            "id": nt["id"],
            "dosyaAdi": nt["dosyaAdi"],
            "baslik": nt["baslik"],
            "tarih": nt["tarih"],
            "caseKey": nt["caseKey"],
            "esasNo": nt["esasNo"],
            "muvekkil": nt["muvekkil"],
            "etiketler": nt["etiketler"],
            "acikGorevSayisi": len(nt["acikGorevler"]),
            "updatedAt": nt["updatedAt"],
        }
        for nt in sorted(notes_by_id.values(), key=lambda x: str(x.get("updatedAt") or x.get("tarih") or ""), reverse=True)
    ]

    arsiv_payload = build_arsiv_indeks(
        tum_cases,
        tum_clients,
        tum_notlar,
        aktif_case_keys,
        durum_kaynaklari,
        today_s,
        now_iso,
    )

    indeks_payload = {
        "surum": 1,
        "katman": "aktif",
        "uretim": now_iso,
        "tarih": today_s,
        "artimliBilgi": {
            "tamYenileme": tam_yenile,
            "degisenDosyalar": changed_files,
            "silinenDosyalar": removed_files,
        },
        "ozetSayilar": {
            "muvekkil": len(muvekkil_indeksi),
            "dava": len(dava_indeksi),
            "not": len(not_indeksi),
            "acikSure": sum(1 for i in items if i.get("type") == "sure" and not i.get("done")),
        },
        "muvekkiller": muvekkil_indeksi,
        "davalar": dava_indeksi,
        "notlar": not_indeksi,
        "tutarsizliklar": tutarsizliklar,
        # Tek dosya kuralı: arşiv ayrı dosyaya değil, bu anahtarın altına yazılır.
        # Üst düzey aktif alanlar eski okuyucularla uyumlu olduğu için değişmedi.
        "arsiv": arsiv_payload,
    }

    # Otomatik Günlük İş Listesi: süreler, ara kararlar, duruşmalar, tamamlanmamış işler
    sureler: list[dict[str, Any]] = []
    ara_kararlar: list[dict[str, Any]] = []
    durusmalar: list[dict[str, Any]] = []
    tamamlanmamis_isler: list[dict[str, Any]] = []

    for it in items:
        if it.get("done"):
            continue
        d_str = str(it.get("date") or "")
        title = str(it.get("title") or "")
        evrak_turu = str(it.get("evrakTuru") or "")
        is_ara_karar = (
            "ara karar" in tr_lower(title)
            or "arakarar" in tr_lower(evrak_turu)
            or "ara karar" in tr_lower(str(it.get("notes") or ""))
        )
        entry = {
            "id": it.get("id", ""),
            "tarih": d_str,
            "saat": str(it.get("time") or ""),
            "baslik": title,
            "mahkeme": str(it.get("court") or ""),
            "esasNo": str(it.get("no") or ""),
            "caseKey": str(it.get("caseKey") or ""),
        }
        if it.get("type") == "sure":
            if d_str and d_str <= week_s:
                sureler.append({**entry, "gecikmis": d_str < today_s})
            if is_ara_karar:
                ara_kararlar.append(entry)
        elif it.get("type") in ("durusma", "on_inceleme", "kesif"):
            if d_str and today_s <= d_str <= week_s:
                durusmalar.append(entry)

    # Notlardan ara kararlar ve tamamlanmamış `- [ ]` görevleri
    for nt in notes_by_id.values():
        tags_low = [tr_lower(t) for t in (nt.get("etiketler") or [])]
        if "ara-karar" in tags_low or "ara karar" in tr_lower(nt.get("baslik", "")):
            ara_kararlar.append({
                "id": nt["id"],
                "tarih": nt.get("tarih", ""),
                "baslik": nt["baslik"],
                "esasNo": nt.get("esasNo", ""),
                "caseKey": nt.get("caseKey", ""),
                "kaynak": nt.get("dosyaAdi") or nt["id"],
            })
        for task in nt.get("acikGorevler") or []:
            tamamlanmamis_isler.append({
                "noteId": nt["id"],
                "notBaslik": nt["baslik"],
                "esasNo": nt.get("esasNo", ""),
                "muvekkil": nt.get("muvekkil", ""),
                "satir": task["satir"],
                "metin": task["metin"],
            })

    # Müvekkil kartı notMd içindeki açık `- [ ]` görevleri
    for _, cl in clients_by_key.items():
        cl_parsed = parse_md_frontmatter_and_tasks(str(cl.get("notMd") or ""), "")
        for task in cl_parsed["acikGorevler"]:
            tamamlanmamis_isler.append({
                "noteId": f"client:{cl['id']}",
                "notBaslik": f"Müvekkil: {cl.get('ad', '')}",
                "esasNo": "",
                "muvekkil": cl.get("ad", ""),
                "satir": task["satir"],
                "metin": task["metin"],
            })

    sureler.sort(key=lambda x: (x.get("tarih") or "9999", x.get("esasNo") or ""))
    durusmalar.sort(key=lambda x: (x.get("tarih") or "9999", x.get("saat") or "99"))

    is_listesi_payload = {
        "surum": 1,
        "uretim": now_iso,
        "tarih": today_s,
        "pencereBitis": week_s,
        "sayilar": {
            "sureler": len(sureler),
            "araKararlar": len(ara_kararlar),
            "durusmalar": len(durusmalar),
            "tamamlanmamisIsler": len(tamamlanmamis_isler),
        },
        "sureler": sureler,
        "araKararlar": ara_kararlar,
        "durusmalar": durusmalar,
        "tamamlanmamisIsler": tamamlanmamis_isler,
    }

    # Okunabilir Markdown günlük iş listesi
    md_lines = [
        f"# Günlük İş Listesi ({today_s})",
        "",
        f"## Yaklaşan / Gecikmiş Süreler ({len(sureler)})",
    ]
    if sureler:
        for s in sureler:
            flag = " [GECİKMİŞ]" if s.get("gecikmis") else ""
            md_lines.append(f"- [ ] **{s['tarih']}**{flag} — {s['baslik']} ({s['mahkeme']} E. {s['esasNo']})")
    else:
        md_lines.append("- Yaklaşan süre yok.")

    md_lines += ["", f"## Önümüzdeki 7 Gün Duruşmalar ({len(durusmalar)})"]
    if durusmalar:
        for d in durusmalar:
            md_lines.append(f"- **{d['tarih']} {d['saat']}** — {d['mahkeme']} E. {d['esasNo']}")
    else:
        md_lines.append("- Önümüzdeki 7 günde duruşma yok.")

    md_lines += ["", f"## Ara Kararlar ({len(ara_kararlar)})"]
    if ara_kararlar:
        for a in ara_kararlar:
            md_lines.append(f"- {a.get('tarih') or '—'} — {a['baslik']} (E. {a.get('esasNo') or '—'})")
    else:
        md_lines.append("- Açık ara karar kaydı yok.")

    md_lines += ["", f"## Tamamlanmamış İşler ({len(tamamlanmamis_isler)})"]
    if tamamlanmamis_isler:
        for t in tamamlanmamis_isler:
            ref = f" [E. {t['esasNo']}]" if t.get("esasNo") else ""
            md_lines.append(f"- [ ] {t['metin']}{ref} _({t['notBaslik']})_")
    else:
        md_lines.append("- Tamamlanmamış not görevi yok.")

    if eski_arsiv_uyarisi:
        md_lines += ["", f"> {eski_arsiv_uyarisi}."]

    atomic_write_json(indeks_path, indeks_payload)
    atomic_write_json(is_json_path, is_listesi_payload)
    atomic_write_text(is_md_path, "\n".join(md_lines) + "\n")
    atomic_write_json(
        manifest_path,
        {
            "surum": 1,
            "guncellendi": now_iso,
            "sonTarih": today_s,
            "dosyalar": cur_files,
            "notOnbellek": new_md_cache,
        },
    )

    return {
        "durum": "guncellendi",
        "artimliAtlandi": False,
        "degisenDosyalar": changed_files,
        "silinenDosyalar": removed_files,
        "indeksYolu": str(indeks_path),
        "isListesiYolu": str(is_json_path),
        "arsivSayilari": arsiv_payload["ozetSayilar"],
        "tutarsizlikSayisi": len(tutarsizliklar),
        "sayilar": is_listesi_payload["sayilar"],
        "uyari": eski_arsiv_uyarisi,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Dava Ajandası merkezî indeks ve günlük iş listesi üretici")
    parser.add_argument("--veri-klasoru", default=os.environ.get("AJANDA_VERI_KLASORU", "."), help="Veri klasörü yolu")
    parser.add_argument("--tam", action="store_true", help="Artımlı önbelleği yoksayıp tam yeniden oluştur")
    parser.add_argument("--tarih", default="", help="Test/sabit tarih (YYYY-AA-GG)")
    args = parser.parse_args(argv)
    bugun = date.fromisoformat(args.tarih) if args.tarih else None
    res = build_index_and_worklist(Path(args.veri_klasoru), bugun=bugun, tam_yenile=args.tam)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
