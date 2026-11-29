#!/usr/bin/env python3
"""Aktif müvekkillerin vekâletnamelerinden yerel kimlik bilgisi çıkarımı (Paket E2).

Kullanım:
  python3 -I bot/vekaletname_kimlik.py \
      --vekaletname-klasoru <Büro/Vekâletnameler> \
      --sureler <otomatik-sureler.json> \
      --cikti <Büro/Vekâletnameler/_araclar/aktif-muvekkil-kimlik.tsv> \
      [--kuru] [--tarih YYYY-AA-GG]

Gizlilik: betik yalnızca yerelde çalışır. PDF içeriği hiçbir buluta, hiçbir YZ
servisine gönderilmez; ağ isteği yoktur. `VEKALETNAME_INDEKS.tsv` ve
`vekaletname_indeksle.py` DEĞİŞTİRİLMEZ ve ÇALIŞTIRILMAZ; indeks salt okunur.
İndeks bilerek TCKN/VKN tutmaz, bu kural sürer.

Metin katmanı: önce basit yerel PDF okuyucu, sonra `pdftotext`, sonra `pypdf`
(kuruluysa). Taranmış PDF: `pdftoppm` + `tesseract` (tur) yerel OCR; yoksa
"okunamadı (OCR yok)" denir, tahmin yapılmaz.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from aktiflik import ad_anahtar, dosya_aktif_mi, dosya_anahtari, norm_text, tr_lower  # noqa: E402

CIKTI_SUTUNLARI = [
    "muvekkil_ad", "mkod", "tur", "tckn", "vkn", "vergi_dairesi",
    "vekaletnameler", "noter", "noter_no", "tarih", "yevmiye",
    "avukatlar", "kaynak_dosya", "kimlik_durumu", "not",
]

# İndeks satırında vekâletname sayılmayan belge türleri. KIMLIK yalnızca TCKN kaynağıdır.
VEKALET_DEGIL = {"azilname", "azılname", "azil", "kimlik", "sunumdilekcesi", "sunumdilekçesi", "sunum dilekçesi"}
KIMLIK_TURU = "kimlik"

_TCKN_RX = re.compile(r"(?<!\d)(\d{11})(?!\d)")
_VKN_RX = re.compile(r"(?<!\d)(\d{10})(?!\d)")
_TARIH_RX = re.compile(r"(\d{2}[./-]\d{2}[./-]\d{4}|\d{4}-\d{2}-\d{2})")


# ------------------------------------------------------------------ doğrulama
def tckn_gecerli_mi(deger: object) -> bool:
    """11 hane + ilk hane sıfır olamaz + 10. ve 11. kontrol haneleri."""
    s = re.sub(r"\D", "", str(deger or ""))
    if len(s) != 11 or not s.isdigit() or s[0] == "0":
        return False
    d = [int(c) for c in s]
    if (7 * sum(d[i] for i in (0, 2, 4, 6, 8)) + 3 * sum(d[i] for i in (1, 3, 5, 7))) % 10 != d[9]:
        return False
    return sum(d[:10]) % 10 == d[10]


def _norm_baslik(s: object) -> str:
    return re.sub(r"[^0-9a-zçğıöşü]+", "", tr_lower(s))


# ------------------------------------------------------------------ okuma
def _oku_json(yol: Path) -> dict:
    with yol.open("r", encoding="utf-8-sig") as fh:
        veri = json.load(fh)
    if not isinstance(veri, dict):
        raise ValueError("Süre dosyası beklenen JSON nesnesi değil.")
    return veri


def oku_indeks(klasor: Path) -> list[dict]:
    """VEKALETNAME_INDEKS.tsv'yi salt okunur okur, sütun adlarını normalize eder."""
    yol = klasor / "VEKALETNAME_INDEKS.tsv"
    if not yol.exists():
        raise FileNotFoundError(f"Vekâletname indeksi bulunamadı: {yol}")
    satirlar = []
    with yol.open("r", encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh, delimiter="\t"):
            norm = {_norm_baslik(k): str(v or "").strip() for k, v in row.items()}
            satirlar.append({**row, **norm})
    return satirlar


def _deger(row: dict, *alias: str) -> str:
    for a in alias:
        v = row.get(_norm_baslik(a)) or row.get(a)
        if v:
            return str(v).strip()
    return ""


def _tarih_deger(s: str) -> date | None:
    if not s:
        return None
    for fmt in ("%d.%m.%Y", "%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(s.strip()[:10], fmt).date()
        except ValueError:
            continue
    return None


def aktif_muvekkiller(sureler_yolu: Path, *, bugun: date | str | None = None) -> list[str]:
    """Aktif dosyaların müvekkil adlarını tekilleştirilmiş olarak döndürür."""
    veri = _oku_json(sureler_yolu)
    gruplar: dict[str, list[dict]] = {}
    for k in veri.get("kayitlar") or []:
        if isinstance(k, dict):
            key = dosya_anahtari(k.get("mahkeme"), k.get("esasNo") or k.get("esas"))
            if key and not key.endswith("|"):
                gruplar.setdefault(key, []).append(k)

    sonuc, gorulen = [], set()
    for dosya in veri.get("taraflar") or []:
        if not isinstance(dosya, dict):
            continue
        key = dosya_anahtari(dosya.get("mahkeme"), dosya.get("esasNo"))
        if not dosya_aktif_mi(dosya, gruplar.get(key, []), bugun=bugun):
            continue
        for m in dosya.get("muvekkiller") or []:
            if not isinstance(m, dict):
                continue
            ad = str(m.get("ad") or "").strip()
            ak = ad_anahtar(ad)
            if ad and ak and ak not in gorulen:
                gorulen.add(ak)
                sonuc.append(ad)
    return sonuc


# ------------------------------------------------------------------ PDF metni
def _pdf_dahili(yol: Path) -> str:
    """Sıkıştırılmamış basit PDF'lerde BT..ET bloklarındaki metni okur (bağımlılık yok)."""
    veri = yol.read_bytes()
    parcalar = []
    for m in re.finditer(rb"stream\r?\n([\s\S]*?)\r?\nendstream", veri):
        icerik = m.group(1)
        # /Filter varsa sıkıştırılmıştır; bu basit okuyucu onu çözmez.
        baslangic = max(0, m.start() - 400)
        if b"/Filter" in veri[baslangic:m.start()]:
            continue
        metin = icerik.decode("latin-1", errors="replace")
        for blok in re.findall(r"BT[\s\S]*?ET", metin):
            dizeler = []
            for d in re.findall(r"\((?:\\.|[^\\)])*\)", blok):
                ham = d[1:-1]
                ham = re.sub(r"\\([0-7]{1,3})", lambda x: chr(int(x.group(1), 8)), ham)
                ham = (ham.replace("\\n", "\n").replace("\\r", "\n").replace("\\t", "\t")
                       .replace("\\(", "(").replace("\\)", ")").replace("\\\\", "\\"))
                dizeler.append(ham)
            if dizeler:
                parcalar.append(" ".join(dizeler))
    return "\n".join(parcalar).strip()


def _pdf_pdftotext(yol: Path) -> str:
    if not shutil.which("pdftotext"):
        return ""
    try:
        r = subprocess.run(["pdftotext", "-layout", str(yol), "-"],
                           capture_output=True, timeout=45, check=False)
    except (OSError, subprocess.SubprocessError):
        return ""
    return r.stdout.decode("utf-8", errors="replace").strip() if r.returncode == 0 else ""


def _pdf_pypdf(yol: Path) -> str:
    try:
        from pypdf import PdfReader  # isteğe bağlı; kurulu değilse atlanır
    except ImportError:
        return ""
    try:
        return "\n".join((p.extract_text() or "") for p in PdfReader(str(yol)).pages).strip()
    except Exception:
        return ""


def _tesseract_dilleri() -> set[str]:
    if not shutil.which("tesseract"):
        return set()
    try:
        r = subprocess.run(["tesseract", "--list-langs"], capture_output=True, timeout=15, check=False)
    except (OSError, subprocess.SubprocessError):
        return set()
    return {x.strip() for x in r.stdout.decode("utf-8", errors="replace").splitlines()[1:] if x.strip()}


def _pdf_ocr(yol: Path) -> str:
    """Yerel OCR: pdftoppm ile sayfa -> PNG, tesseract (tur) ile metin."""
    if not (shutil.which("pdftoppm") and shutil.which("tesseract")):
        return ""
    if "tur" not in _tesseract_dilleri():
        return ""
    metinler = []
    with tempfile.TemporaryDirectory(prefix="vek-ocr-") as td:
        for i in range(1, 21):
            prefix = str(Path(td) / f"sayfa{i}")
            try:
                r = subprocess.run(["pdftoppm", "-f", str(i), "-l", str(i), "-r", "180", "-png", str(yol), prefix],
                                   capture_output=True, timeout=45, check=False)
            except (OSError, subprocess.SubprocessError):
                break
            png = Path(prefix + "-1.png")
            if not png.exists():
                png = Path(prefix + ".png")
            if not png.exists():
                break
            try:
                o = subprocess.run(["tesseract", str(png), "stdout", "-l", "tur"],
                                   capture_output=True, timeout=60, check=False)
            except (OSError, subprocess.SubprocessError):
                break
            if o.returncode == 0:
                metinler.append(o.stdout.decode("utf-8", errors="replace"))
    return "\n".join(metinler).strip()


def pdf_okuma(yol: Path) -> tuple[str, str]:
    """(metin, kaynak) döndürür; kaynak: metin | ocr | yok."""
    for fn in (_pdf_dahili, _pdf_pdftotext, _pdf_pypdf):
        try:
            metin = fn(yol)
        except Exception:
            metin = ""
        if metin and len(metin) > 5:
            return metin, "metin"
    metin = _pdf_ocr(yol)
    if metin:
        return metin, "ocr"
    return "", "yok"


# ------------------------------------------------------------------ çıkarım
def _ad_eslesir(ad: str, satir: str) -> bool:
    anahtar = ad_anahtar(ad)
    if not anahtar:
        return False
    if anahtar in ad_anahtar(satir):
        return True
    parcalar = [p for p in re.findall(r"[0-9a-zçğıöşü]{4,}", tr_lower(ad)) if p not in {"av", "dr"}]
    return bool(parcalar) and any(p in ad_anahtar(satir) for p in parcalar[:2])


def _etiketli_deger(metin: str, etiketler: tuple[str, ...], rx: re.Pattern, dogrula=None) -> list[str]:
    bulunan = []
    for satir in metin.splitlines():
        low = tr_lower(satir)
        if not any(e in low for e in etiketler):
            continue
        for m in rx.finditer(satir):
            deger = m.group(1)
            if dogrula is None or dogrula(deger):
                bulunan.append(deger)
    return bulunan


def bilgi_cikar(metin: str, ad: str) -> dict:
    """Bir PDF metninden tek müvekkil için bilgi çıkarır."""
    satirlar = [s for s in metin.splitlines() if s.strip()]
    ayni_satir = [s for s in satirlar if _ad_eslesir(ad, s)]

    tum_tckn = [n for n in _TCKN_RX.findall(metin) if tckn_gecerli_mi(n)]
    tum_vkn = _VKN_RX.findall(metin)

    def _sec(tum: list[str], etiketler: tuple[str, ...], rx: re.Pattern, dogrula=None) -> tuple[str, str]:
        def _uygun(deger: str) -> bool:
            return dogrula is None or dogrula(deger)

        yak = list(dict.fromkeys(n for s in ayni_satir for n in rx.findall(s) if _uygun(n)))
        etiketli = list(dict.fromkeys(
            n for s in satirlar if any(e in tr_lower(s) for e in etiketler)
            for n in rx.findall(s) if _uygun(n)
        ))
        tek = list(dict.fromkeys(n for n in tum if _uygun(n)))
        if len(yak) == 1:
            return yak[0], ""
        if len(etiketli) == 1:
            return etiketli[0], ""
        if len(tek) == 1:
            return tek[0], ""
        if len(yak) > 1 or len(etiketli) > 1 or len(tek) > 1:
            return "", "Çelişkili"
        return "", ""

    tckn, tckn_not = _sec(tum_tckn, ("tckn", "kimlik no", "t.c. kimlik"), _TCKN_RX, tckn_gecerli_mi)
    vkn, vkn_not = _sec(tum_vkn, ("vkn", "vergi no", "vergi numarası", "vergi kimlik"), _VKN_RX)

    vergi_dairesi = ""
    for satir in satirlar:
        if "vergi dairesi" in tr_lower(satir):
            vergi_dairesi = re.split(r"vergi\s*dairesi\s*[:.]?", satir, maxsplit=1, flags=re.I)[-1].strip(" :-;|")
            if vergi_dairesi:
                break
    noter = ""
    for satir in satirlar:
        if "noter" in tr_lower(satir):
            noter = re.split(r"noter(?:liği)?\s*[:.]?", satir, maxsplit=1, flags=re.I)[-1].strip(" :-;|")
            if noter:
                break
    noter_no = ""
    for satir in satirlar:
        low = tr_lower(satir)
        if any(e in low for e in ("noter no", "noterlik no", "noter numaras", "noterlik numaras")):
            m = re.search(r"(\d{1,8})", satir.split(":", 1)[-1] if ":" in satir else satir)
            if m:
                noter_no = m.group(1)
                break
    tarih = ""
    for satir in satirlar:
        if "tarih" in tr_lower(satir):
            m = _TARIH_RX.search(satir)
            if m:
                tarih = m.group(1)
                break
    yevmiye = ""
    for satir in satirlar:
        if "yevmiye" in tr_lower(satir):
            m = re.search(r"(\d{2,8})", satir.split(":", 1)[-1] if ":" in satir else satir)
            if m:
                yevmiye = m.group(1)
                break
    # Kimlik belgesi yalnızca TCKN kaynağıdır; kaynak not yazılır.
    kimlik_tckn = _etiketli_deger(metin, ("tckn", "t.c. kimlik", "kimlik no"), _TCKN_RX, tckn_gecerli_mi)
    if not tckn and kimlik_tckn and len(set(kimlik_tckn)) == 1:
        tckn = kimlik_tckn[0]

    notlar = [n for n in (tckn_not, vkn_not) if n]
    return {
        "tckn": tckn, "vkn": vkn, "vergi_dairesi": vergi_dairesi,
        "noter": noter, "noter_no": noter_no, "tarih": tarih, "yevmiye": yevmiye,
        "notlar": notlar,
    }


# ------------------------------------------------------------------ adaylar
def adaylar(ad: str, indeks: list[dict]) -> list[dict]:
    """m_kodu, ad_tam ve diğer vekil eden eşleşmesiyle aday satırlar (en yeni önce)."""
    anahtar = ad_anahtar(ad)
    mkodlar = {_deger(r, "m_kodu", "mkod") for r in indeks if _deger(r, "m_kodu", "mkod")}
    mkod_adlari: dict[str, set[str]] = {}
    for r in indeks:
        mk = _deger(r, "m_kodu", "mkod")
        ad_tam = _deger(r, "ad_tam")
        if mk and ad_tam:
            mkod_adlari.setdefault(mk, set()).add(ad_anahtar(ad_tam))

    sonuc = []
    for r in indeks:
        ad_tam = _deger(r, "ad_tam")
        diger = _deger(r, "diger_vekil_edenler")
        mk = _deger(r, "m_kodu", "mkod")
        eslesme = (
            (ad_tam and ad_anahtar(ad_tam) == anahtar)
            or (mk and anahtar in mkod_adlari.get(mk, set()))
            or any(ad_anahtar(x) == anahtar for x in re.split(r"[;,]", diger))
        )
        if eslesme:
            sonuc.append(r)
    sonuc.sort(key=lambda r: (_tarih_deger(_deger(r, "tarih")) or date.min,
                              _deger(r, "tarih")), reverse=True)
    return sonuc


def _pdf_yolu(klasor: Path, satir: dict) -> Path | None:
    dosya = _deger(satir, "dosya")
    if not dosya:
        return None
    p = Path(dosya)
    return p if p.is_absolute() else klasor / p


def _belge_turu(satir: dict) -> str:
    return re.sub(r"\s+", "", tr_lower(_deger(satir, "belge_turu")))


def _kimlik_durumu_ve_degerler(ad: str, klasor: Path, indeks: list[dict]) -> dict:
    aday = adaylar(ad, indeks)
    vekaletnameler = [r for r in aday if _belge_turu(r) not in VEKALET_DEGIL]
    kimlikler = [r for r in aday if _belge_turu(r) in VEKALET_DEGIL]

    mkod = ""
    for r in aday:
        mk = _deger(r, "m_kodu", "mkod")
        if mk:
            mkod = mk
            break

    veri = {"tckn": "", "vkn": "", "vergi_dairesi": "", "noter": "", "noter_no": "",
            "tarih": "", "yevmiye": ""}
    durum = "Bulunamadı"
    notlar: list[str] = []
    kaynak_dosya = ""
    dosyalar: list[str] = []
    avukatlar: list[str] = []

    for r in vekaletnameler + kimlikler:
        yol = _pdf_yolu(klasor, r)
        if not yol or not yol.exists():
            notlar.append("PDF bulunamadı")
            continue
        metin, kaynak = pdf_okuma(yol)
        if not metin:
            durum = "Okunamadı" if durum != "Çelişkili" else durum
            notlar.append("okunamadı (OCR yok)" if kaynak == "yok" else "okunamadı")
            continue
        c = bilgi_cikar(metin, ad)
        if "Çelişkili" in c["notlar"]:
            durum = "Çelişkili"
            notlar.extend(c["notlar"])
            continue
        tur = _belge_turu(r)
        if tur == KIMLIK_TURU:
            # KIMLIK yalnızca TCKN kaynağı olarak kullanılır; kaynak not yazılır.
            if c["tckn"] and not veri["tckn"]:
                veri["tckn"] = c["tckn"]
                kaynak_dosya = yol.name + " (kimlik belgesi)"
                notlar.append("TCKN kimlik belgesinden alındı")
            continue
        if tur in VEKALET_DEGIL:
            # Azilname / sunum dilekçesi vekâletname sayılmaz; hiçbir alan doldurulmaz.
            notlar.append("vekaletname degil")
            continue
        dosyalar.append(yol.name)
        for k in ("tckn", "vkn", "vergi_dairesi", "noter", "noter_no", "tarih", "yevmiye"):
            if c.get(k) and not veri[k]:
                veri[k] = c[k]
        # Vekâletname indeksindeki "avukatlar" sütunu: kullanıcı dışındaki vekiller.
        for av in re.split(r"\s*[;,]\s*|\s+ve\s+", _deger(r, "avukatlar")):
            if av.strip():
                avukatlar.append(av.strip())
        yetki = _deger(r, "yetki")
        if yetki:
            notlar.append("yetki=" + yetki)
        if not kaynak_dosya:
            kaynak_dosya = yol.name
        if durum != "Çelişkili" and any(veri.values()):
            durum = "Bulundu"

    if durum == "Bulunamadı" and veri["tckn"]:
        durum = "Bulundu"
    return {
        "mkod": mkod, **veri,
        "vekaletnameler": " ; ".join(dict.fromkeys(dosyalar)),
        "avukatlar": " ; ".join(dict.fromkeys(avukatlar)),
        "kaynak_dosya": kaynak_dosya,
        "kimlik_durumu": durum,
        "not": " ; ".join(dict.fromkeys(notlar)),
    }


# ------------------------------------------------------------------ kart yazımı
def kart_guncelle(klasor: Path, mkod: str, bulgular: dict, *, kuru: bool) -> tuple[bool, bool, str]:
    """Mxxxx README/kart YAML başlığına boş alanları ekler; dolu farklı alanı ezmez.

    Dönen: (güncellendi, çelişki_var, not).
    """
    if not mkod:
        return False, False, "mkod yok"
    kartlar = [p for p in klasor.parent.rglob("M*.md")
               if re.search(rf"\b{re.escape(mkod)}\b", p.name, flags=re.I)]
    degisen = False
    celiski = False
    for kart in kartlar[:20]:
        metin = kart.read_text(encoding="utf-8", errors="replace")
        m = re.match(r"^---\n([\s\S]*?)\n---\n?([\s\S]*)$", metin.lstrip("\ufeff"))
        if not m:
            continue
        baslik, govde = m.group(1).splitlines(), m.group(2)
        yeni = list(baslik)
        degisen_kart = False
        for alan in ("tckn", "vkn", "vergi_dairesi"):
            deger = bulgular.get(alan, "")
            if not deger:
                continue
            mevcut = None
            for i, satir in enumerate(yeni):
                kv = re.match(rf"^{alan}\s*:\s*(.*)$", satir)
                if kv:
                    mevcut = (i, kv.group(1).strip().strip("'\""))
                    break
            if mevcut and mevcut[1] and mevcut[1] != deger:
                celiski = True
                continue
            if mevcut and mevcut[1]:
                continue
            satir_yeni = f"{alan}: {deger}"
            if mevcut:
                yeni[mevcut[0]] = satir_yeni
            else:
                yeni.append(satir_yeni)
            degisen_kart = True
        if degisen_kart and not kuru:
            kart.write_text("---\n" + "\n".join(yeni) + "\n---\n" + govde, encoding="utf-8")
            degisen = True
    if celiski:
        return degisen, True, "kartta dolu alan farklı"
    return degisen, False, "güncellendi" if degisen else "değişiklik yok"


# ------------------------------------------------------------------ çıktı
def _onceki_satirlar(yol: Path) -> list[str]:
    if not yol.exists():
        return []
    with yol.open("r", encoding="utf-8-sig", newline="") as fh:
        return list(csv.reader(fh))


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Aktif müvekkil kimlik çıkarımı (yerel, uydurmasız)")
    p.add_argument("--vekaletname-klasoru", required=True)
    p.add_argument("--sureler", required=True)
    p.add_argument("--cikti", required=True)
    p.add_argument("--kuru", action="store_true", help="Hiçbir dosyaya yazmaz")
    p.add_argument("--tarih", default="", help="Test/sabit tarih (YYYY-AA-GG)")
    args = p.parse_args(argv)

    try:
        klasor = Path(args.vekaletname_klasoru)
        sureler = Path(args.sureler)
        cikti = Path(args.cikti)
        if not klasor.is_dir():
            raise FileNotFoundError(f"Vekâletname klasörü bulunamadı: {klasor}")
        if not sureler.exists():
            raise FileNotFoundError(f"Süre dosyası bulunamadı: {sureler}")
        indeks = oku_indeks(klasor)
        adlar = aktif_muvekkiller(sureler, bugun=args.tarih or None)
        satirlar = []
        sayilar = {"Bulundu": 0, "Bulunamadı": 0, "Çelişkili": 0, "Okunamadı": 0}

        for ad in adlar:
            b = _kimlik_durumu_ve_degerler(ad, klasor, indeks)
            durum = b["kimlik_durumu"]
            sayilar[durum] = sayilar.get(durum, 0) + 1
            _, kart_celiski, kart_not = kart_guncelle(klasor, b["mkod"], b, kuru=args.kuru)
            if kart_celiski:
                sayilar[durum] -= 1
                durum = "Çelişkili"
                sayilar[durum] = sayilar.get(durum, 0) + 1
            notlar = [b["not"]]
            if kart_not and kart_not != "değişiklik yok":
                notlar.append(kart_not)
            # Eski tüketiciler için `not` alanında da taşınır; yeni şemada ayrı sütunlar var.
            belge_not = " ; ".join(f"{k}={b[k]}" for k in ("noter", "noter_no", "tarih", "yevmiye") if b.get(k))
            if belge_not:
                notlar.append(belge_not)
            satirlar.append([
                ad, b["mkod"], "Kurum" if b["vkn"] else "Kişi",
                b["tckn"], b["vkn"], b["vergi_dairesi"], b["vekaletnameler"],
                b["noter"], b["noter_no"], b["tarih"], b["yevmiye"], b["avukatlar"],
                b["kaynak_dosya"], durum, " ; ".join(x for x in notlar if x),
            ])

        if not args.kuru:
            cikti.parent.mkdir(parents=True, exist_ok=True)
            fd, tmp = tempfile.mkstemp(prefix=f".{cikti.name}.", suffix=".tmp", dir=str(cikti.parent))
            try:
                with os.fdopen(fd, "w", encoding="utf-8", newline="") as fh:
                    w = csv.writer(fh, delimiter="\t")
                    w.writerow(CIKTI_SUTUNLARI)
                    w.writerows(satirlar)
                    fh.flush()
                    os.fsync(fh.fileno())
                os.replace(tmp, cikti)
            except Exception:
                try:
                    os.unlink(tmp)
                except OSError:
                    pass
                raise
    except Exception as exc:
        print(f"Hata: {exc}", file=sys.stderr)
        return 2

    # Özet: ad ve numara içermez.
    print(f"Aktif müvekkil {len(adlar)}, bulundu {sayilar['Bulundu']}, "
          f"bulunamadı {sayilar['Bulunamadı']}, çelişkili {sayilar['Çelişkili']}, "
          f"okunamadı {sayilar['Okunamadı']}")
    print("[KURU] Hiçbir dosyaya yazılmadı." if args.kuru else f"Çıktı: {cikti.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
