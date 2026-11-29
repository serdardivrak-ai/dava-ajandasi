#!/usr/bin/env python3
"""Taraf rehberini tek kaynaktan (otomatik-sureler.json -> taraflar) üretir.

Kullanım:
  python3 -I bot/taraf_rehberi.py \
      --sureler <otomatik-sureler.json> \
      --arsiv-listesi <Dava_Arsiv_Listesi.tsv> \
      [--kimlik <aktif-muvekkil-kimlik.tsv>] \
      --cikti <dava-taraflari.csv> [--kuru]

Drive Büro kartları yalnız ek bilgidir (Mkod, Kart, Klasör); rehberin
tek ve güncel kaynağı De Jure'dür. İlk 11 sütun uygulamanın okuduğu ad ve
sırayla korunur; yenileri sona eklenir.

Gerçek müvekkil verisi bu dosyaya yazılmaz; betik yerelde çalışır. Ağ isteği
yoktur. Çıktı geçici dosyaya yazılıp atomik olarak değiştirilir; önceki
çıktıya göre satır sayısı %10'dan fazla düşerse yazmaz ve hata koduyla çıkar.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import tempfile
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from aktiflik import ad_anahtar, dosya_aktif_mi, dosya_anahtari, esas_norm, norm_mahkeme, tr_lower  # noqa: E402

ESKI_SUTUNLAR = [
    "Kod", "Mahkeme", "Esas No", "Müvekkil", "Müvekkil Sıfatı", "Vekâlet",
    "Karşı Taraf", "Diğer Taraflar", "Takip", "UYAP Durumu", "Kaynak",
]
YENI_SUTUNLAR = [
    "Aktif", "Mkod", "Kart", "Klasör", "Müvekkil Tür", "Müvekkil TCKN",
    "Müvekkil VKN", "Vergi Dairesi", "Vekâletname", "Noter", "Noter No",
    "Vekâletname Tarihi", "Yevmiye No", "Diğer Avukatlar", "Kimlik Durumu",
]
SUTUNLAR = ESKI_SUTUNLAR + YENI_SUTUNLAR

KAYNAK_ETIKETI = "De Jure"
DUSUS_YUZDE = 10  # %10'dan fazla satır düşüşünde yazma


def _baslik(s: object) -> str:
    return re.sub(r"[^0-9a-zçğıöşü]+", "", tr_lower(s))


def _oku_json(yol: Path) -> dict:
    with yol.open("r", encoding="utf-8-sig") as fh:
        veri = json.load(fh)
    if not isinstance(veri, dict):
        raise ValueError("Süre dosyası beklenen JSON nesnesi değil.")
    return veri


def _satir_deger(row: dict, alias: set[str]) -> str:
    for k, v in row.items():
        if _baslik(k) in alias:
            return str(v or "").strip()
    return ""


def oku_arsiv_listesi(yol: Path | None) -> dict[str, dict]:
    """Dava_Arsiv_Listesi.tsv -> dosya anahtarı başına Mkod/Kod/Kart/Klasör."""
    if not yol:
        return {}
    if not yol.exists():
        raise FileNotFoundError(f"Arşiv listesi bulunamadı: {yol}")
    alias = {
        "mahkeme": {"mahkeme"},
        "esas": {"esasno", "esas"},
        "kod": {"kod", "dosyakodu", "davakodu"},
        "mkod": {"mkod", "mkodu", "mvekkilkodu", "musterikodu"},
        "kart": {"kart", "kartbaglantisi", "kartlinki", "kartlink"},
        "klasor": {"klasor", "klasorbaglantisi", "klasorlinki", "klasorlink"},
    }
    out: dict[str, dict] = {}
    with yol.open("r", encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh, delimiter="\t"):
            mahkeme = _satir_deger(row, alias["mahkeme"])
            esas = _satir_deger(row, alias["esas"])
            if not mahkeme or not esas:
                continue
            key = dosya_anahtari(mahkeme, esas)
            if not key.endswith("|"):
                out[key] = {
                    "kod": _satir_deger(row, alias["kod"]),
                    "mkod": _satir_deger(row, alias["mkod"]),
                    "kart": _satir_deger(row, alias["kart"]),
                    "klasor": _satir_deger(row, alias["klasor"]),
                }
    return out


def oku_kimlik(yol: Path | None) -> dict[str, dict]:
    """E2 çıktısını müvekkil ad anahtarıyla eşleştirir (yalnızca aktif dosyalarda kullanılır)."""
    if not yol:
        return {}
    if not yol.exists():
        raise FileNotFoundError(f"Kimlik dosyası bulunamadı: {yol}")
    out: dict[str, dict] = {}
    with yol.open("r", encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh, delimiter="\t"):
            ad = str(row.get("muvekkil_ad") or "").strip()
            key = ad_anahtar(ad)
            if key:
                out.setdefault(key, row)
    return out


def _kayitlari_grupla(kayitlar: list) -> dict[str, list[dict]]:
    gruplar: dict[str, list[dict]] = {}
    for k in kayitlar or []:
        if not isinstance(k, dict):
            continue
        key = dosya_anahtari(k.get("mahkeme"), k.get("esasNo") or k.get("esas"))
        if key and not key.endswith("|"):
            gruplar.setdefault(key, []).append(k)
    return gruplar


def _birlesik(adlar: list[str]) -> str:
    gorulen, sonuc = set(), []
    for ad in adlar:
        ad = str(ad or "").strip()
        if ad and ad not in gorulen:
            gorulen.add(ad)
            sonuc.append(ad)
    return " ; ".join(sonuc)


def _taraf_metinler(ler: list) -> str:
    sonuc = []
    for t in ler or []:
        if not isinstance(t, dict):
            continue
        ad = str(t.get("ad") or "").strip()
        if not ad:
            continue
        sifat = str(t.get("sifat") or "").strip()
        sonuc.append(f"{ad} ({sifat})" if sifat else ad)
    return _birlesik(sonuc)


def _nottan_deger(not_metin: object, anahtar: str) -> str:
    """Eski E2 çıktılarında noter/tarih/yevmiye ayrı sütun yoktu; `not` içinde taşınırdı."""
    for parca in re.split(r"\s*;\s*", str(not_metin or "")):
        if "=" in parca:
            k, v = parca.split("=", 1)
            if k.strip() == anahtar:
                return v.strip()
    return ""


def _kimlik_degerleri(adlar: list[str], kimlik: dict[str, dict]) -> dict[str, str]:
    tur, tckn, vkn, vergi, vekalet, durum = [], [], [], [], [], []
    noter, noter_no, tarih, yevmiye, avukatlar = [], [], [], [], []
    for ad in adlar:
        k = kimlik.get(ad_anahtar(ad))
        if not k:
            durum.append("Bulunamadı")
            continue
        for hedef, kaynak in (
            (tur, "tur"), (tckn, "tckn"), (vkn, "vkn"),
            (vergi, "vergi_dairesi"), (vekalet, "vekaletnameler"),
            (durum, "kimlik_durumu"), (noter, "noter"), (noter_no, "noter_no"),
            (tarih, "tarih"), (yevmiye, "yevmiye"), (avukatlar, "avukatlar"),
        ):
            deger = str(k.get(kaynak) or "").strip()
            if not deger:
                deger = _nottan_deger(k.get("not"), kaynak)
            if deger:
                hedef.append(deger)
    return {
        "tur": _birlesik(tur), "tckn": _birlesik(tckn), "vkn": _birlesik(vkn),
        "vergi_dairesi": _birlesik(vergi), "vekaletnameler": _birlesik(vekalet),
        "noter": _birlesik(noter), "noter_no": _birlesik(noter_no),
        "tarih": _birlesik(tarih), "yevmiye": _birlesik(yevmiye),
        "avukatlar": _birlesik(avukatlar), "kimlik_durumu": _birlesik(durum),
    }


def uret(sureler_yolu: Path, arsiv_yolu: Path | None, kimlik_yolu: Path | None,
         *, bugun: date | str | None = None) -> tuple[list[str], list[list[str]], dict]:
    """(başlıklar, satırlar, özet) döndürür; hiçbir dosyaya yazmaz."""
    veri = _oku_json(sureler_yolu)
    kayitlar = veri.get("kayitlar") or []
    taraflar = veri.get("taraflar") or []
    arsiv = oku_arsiv_listesi(arsiv_yolu)
    kimlik = oku_kimlik(kimlik_yolu)
    gruplar = _kayitlari_grupla(kayitlar)

    birlesik: dict[str, dict] = {}
    for dosya in taraflar:
        if not isinstance(dosya, dict):
            continue
        key = dosya_anahtari(dosya.get("mahkeme"), dosya.get("esasNo"))
        if not key or key.endswith("|"):
            continue
        if key not in birlesik:
            birlesik[key] = {"dosya": dosya, "muvekkiller": []}
        for m in dosya.get("muvekkiller") or []:
            if isinstance(m, dict) and str(m.get("ad") or "").strip():
                birlesik[key]["muvekkiller"].append(m)

    satirlar: list[list[str]] = []
    aktif_say = 0
    for key in sorted(birlesik, key=lambda k: (norm_mahkeme(birlesik[k]["dosya"].get("mahkeme")), esas_norm(birlesik[k]["dosya"].get("esasNo")))):
        dosya = birlesik[key]["dosya"]
        muvekkiller = birlesik[key]["muvekkiller"]
        acik_isler = gruplar.get(key, [])
        aktif = dosya_aktif_mi(dosya, acik_isler, bugun=bugun)
        if aktif:
            aktif_say += 1
        bilgi = arsiv.get(key, {})
        adlar = [str(m.get("ad") or "").strip() for m in muvekkiller]
        sifatlar = _birlesik([str(m.get("sifat") or "").strip() for m in muvekkiller])
        vekiller = _birlesik([str(v.get("ad") or "").strip()
                              for v in (dosya.get("vekiller") or []) if isinstance(v, dict)])
        kimlik_deger = _kimlik_degerleri(adlar, kimlik) if (aktif and kimlik_yolu) else {}

        satir = [
            bilgi.get("kod", ""),
            str(dosya.get("mahkeme") or "").strip(),
            str(dosya.get("esasNo") or "").strip(),
            _birlesik(adlar),
            sifatlar,
            vekiller,
            _taraf_metinler(dosya.get("karsiTaraf") or []),
            _taraf_metinler(dosya.get("digerTaraflar") or []),
            str(dosya.get("takip") or "").strip(),
            str(dosya.get("uyapDurumu") or "").strip(),
            KAYNAK_ETIKETI,
            "Evet" if aktif else "Hayır",
            bilgi.get("mkod", ""),
            bilgi.get("kart", ""),
            bilgi.get("klasor", ""),
            kimlik_deger.get("tur", ""),
            kimlik_deger.get("tckn", ""),
            kimlik_deger.get("vkn", ""),
            kimlik_deger.get("vergi_dairesi", ""),
            kimlik_deger.get("vekaletnameler", ""),
            kimlik_deger.get("noter", ""),
            kimlik_deger.get("noter_no", ""),
            kimlik_deger.get("tarih", ""),
            kimlik_deger.get("yevmiye", ""),
            kimlik_deger.get("avukatlar", ""),
            kimlik_deger.get("kimlik_durumu", ""),
        ]
        satirlar.append(satir)

    ozet = {
        "satir": len(satirlar),
        "aktif": aktif_say,
        "arsiv": len(satirlar) - aktif_say,
    }
    return SUTUNLAR, satirlar, ozet


def _onceki_satir_sayisi(yol: Path) -> int:
    if not yol.exists():
        return 0
    with yol.open("r", encoding="utf-8-sig", newline="") as fh:
        return max(0, sum(1 for _ in csv.reader(fh)) - 1)


def yaz(yol: Path, basliklar: list[str], satirlar: list[list[str]], *, kuru: bool = False) -> tuple[bool, str]:
    """Atomik yazar. Dönen: (yazildi, mesaj)."""
    onceki = _onceki_satir_sayisi(yol)
    if onceki and len(satirlar) * 100 < onceki * (100 - DUSUS_YUZDE):
        return False, (
            f"Güvenlik: satır sayısı {onceki} -> {len(satirlar)} (%{DUSUS_YUZDE}+ düşüş); "
            "dosya YAZILMADI. Rehberi kontrol edin."
        )
    if kuru:
        return False, "[KURU] Dosyaya yazılmadı."
    yol.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=f".{yol.name}.", suffix=".tmp", dir=str(yol.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(basliklar)
            w.writerows(satirlar)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, yol)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    return True, "Yazıldı."


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="De Jure taraflarından taraf rehberi CSV üretir")
    p.add_argument("--sureler", required=True, help="otomatik-sureler.json yolu")
    p.add_argument("--arsiv-listesi", default="", help="Dava_Arsiv_Listesi.tsv yolu (isteğe bağlı)")
    p.add_argument("--kimlik", default="", help="aktif-muvekkil-kimlik.tsv yolu (isteğe bağlı)")
    p.add_argument("--cikti", required=True, help="dava-taraflari.csv yolu")
    p.add_argument("--kuru", action="store_true", help="Hiçbir dosyaya yazmaz, yalnız özet basar")
    p.add_argument("--tarih", default="", help="Test/sabit tarih (YYYY-AA-GG)")
    args = p.parse_args(argv)

    try:
        sureler = Path(args.sureler)
        if not sureler.exists():
            raise FileNotFoundError(f"Süre dosyası bulunamadı: {sureler}")
        basliklar, satirlar, ozet = uret(
            sureler,
            Path(args.arsiv_listesi) if args.arsiv_listesi else None,
            Path(args.kimlik) if args.kimlik else None,
            bugun=args.tarih or None,
        )
        yazildi, mesaj = yaz(Path(args.cikti), basliklar, satirlar, kuru=args.kuru)
    except Exception as exc:
        print(f"Hata: {exc}", file=sys.stderr)
        return 2

    print(f"Taraf rehberi: satır={ozet['satir']}, aktif={ozet['aktif']}, arşiv={ozet['arsiv']}")
    print(mesaj)
    return 0 if (yazildi or args.kuru) else 3


if __name__ == "__main__":
    raise SystemExit(main())
