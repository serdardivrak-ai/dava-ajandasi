#!/usr/bin/env python3
"""Dosya kimliği normalizasyonu ve aktif/arşiv kararı (Paket F).

Paket D ile aynı kural uygulanır: UYAP durumu "Karara Çıkmış", "Kapalı" veya
"Arşivde" ile başlıyorsa dosya arşivdir. Ancak o dosyaya ait açık bir süre
(son günü geçmemiş) veya ileri tarihli duruşma varsa dosya yine aktif sayılır.
Türkçe harf duyarsızlığı `I` -> `ı`, `İ` -> `i` eşlemesiyle sağlanır.

Ağ/dosya erişimi yoktur; yalnızca saf fonksiyonlar içerir. E2 bu modülü
`dosya_aktif_mi()` için aynı imzayla kullanır.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import date

_TR_MAP = str.maketrans({"I": "ı", "İ": "i"})

# Arşiv sayılacak UYAP durum önekleri (Türkçe küçük harf).
ARSIV_ONCEK = ("karara çıkmış", "kapalı", "arşivde")

# Unvan / kısaltma eşdeğerliği: A.Ş., A.S., Anonim Şirketi, ŞİRKETİ, ŞTİ vb.
_UNVAN_KELIMELER = {
    "a", "s", "ş", "as", "şti", "sti", "ltd", "limited", "co", "company",
    "sirket", "şirket", "sirketi", "şirketi", "anonim", "anonimsirketi",
    "anonimşirketi", "ltdsirketi", "ltdşirketi", "ltdsti", "ltdşti",
}


def tr_lower(s: object) -> str:
    """Türkçe harf duyarsız küçük harf: I -> ı, İ -> i."""
    return str(s or "").replace("İ", "i").translate(_TR_MAP).lower()


def norm_text(s: object) -> str:
    s = unicodedata.normalize("NFC", tr_lower(s))
    return re.sub(r"\s+", " ", s).strip()


def norm_mahkeme(s: object) -> str:
    """Mahkeme adını eşleştirme için sadeleştirir (mahkemesi/dairesi/Mah. atılır)."""
    s = unicodedata.normalize("NFC", tr_lower(s))
    s = re.sub(r"\b(mahkemesi|mahkeme|dairesi|hâkimliği|hakimliği)\b|\bmah\.", " ", s)
    return re.sub(r"[^0-9a-zçğıöşü]+", "", s)


def esas_norm(s: object) -> str:
    """Esas no'yu `YYYY/N` biçimine indirger; nokta ve sıfır farkını eşitler."""
    m = re.search(r"(\d{4})\s*[/.]\s*(\d+)", str(s or ""))
    return f"{m.group(1)}/{int(m.group(2))}" if m else ""


def dosya_anahtari(mahkeme: object, esas: object) -> str:
    return norm_mahkeme(mahkeme) + "|" + esas_norm(esas)


def ad_anahtar(s: object) -> str:
    """Müvekkil adını karşılaştırma anahtarına çevirir (unvan eşdeğerliği dahil)."""
    s = tr_lower(s).replace("'", " ").replace("’", " ")
    s = re.sub(r"(?:^|[\s.])(?:av|dr)(?=[\s.]|$)", " ", s)
    parcalar = re.findall(r"[0-9a-zçğıöşü]+", s)
    return "".join(p for p in parcalar if p not in _UNVAN_KELIMELER)


def _tarih(s: object) -> date | None:
    if not s:
        return None
    try:
        return date.fromisoformat(str(s).strip()[:10])
    except (TypeError, ValueError):
        return None


def dosya_aktif_mi(dosya: dict, acik_isler: list, *, bugun: date | str | None = None) -> bool:
    """Bir dosyanın aktif olup olmadığını verir.

    `dosya`: `taraflar` öğesi (en az `uyapDurumu` alanı).
    `acik_isler`: o dosyaya ait `otomatik-sureler.json` `kayitlar` öğeleri.
    `bugun`: testler için sabit tarih; verilmezse sistem tarihi.
    """
    bugun_t = _tarih(bugun) if isinstance(bugun, str) else bugun
    today = bugun_t or date.today()

    d = dosya if isinstance(dosya, dict) else {}
    durum = norm_text(d.get("uyapDurumu") or d.get("uyapDurum") or "")
    arsiv = any(durum.startswith(oncek) for oncek in ARSIV_ONCEK)
    if not arsiv:
        return True

    # Arşiv dosyada açık süre veya ileri tarihli duruşma varsa yine aktif.
    for k in acik_isler or []:
        if not isinstance(k, dict):
            continue
        son_gun = _tarih(k.get("sonGun"))
        if son_gun and son_gun >= today:
            return True
        if k.get("tarih") or norm_text(k.get("durum") or "") == "durusma":
            durusma = _tarih(k.get("tarih"))
            if durusma and durusma >= today:
                return True
    return False


__all__ = [
    "tr_lower", "norm_text", "norm_mahkeme", "esas_norm", "dosya_anahtari",
    "ad_anahtar", "dosya_aktif_mi", "ARSIV_ONCEK",
]
