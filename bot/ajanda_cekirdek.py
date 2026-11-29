"""Ajanda botu çekirdeği: ayrıştırma ve kayıt üretimi (ağ/dosya erişimi yok, test edilebilir).

Hukuki notlar (docs/SURE-KURALLARI.md ve AGENTS.md kural 6 gereği):
- Elektronik tebligat, muhatabın elektronik adresine ulaştığı tarihi izleyen BEŞİNCİ günün sonunda
  yapılmış sayılır (7201 s. Tebligat Kanunu m.7/a; UETS bildirim e-postası da bunu yazar).
  Bu nedenle tebliğ tarihi = ulaşma günü + 5 gün.
- Bot süre UYDURMAZ. Süre miktarı yalnız De Jure Desktop'ın tebligat analizinden ("isler[].sure")
  gelir; o da model çıkarımıdır ve uygulamada onaylanmadıkça taslaktır. Süre yoksa veya evrak türü
  anlaşılamıyorsa kayıt "tur_belirsiz" olur, son_gun null kalır.
- Son gün uygulamanın kendi motoruyla (index.html calcDeadline + suggestRegime) hesaplanır.
  Avukat teyidi gerekir.
"""
from __future__ import annotations

import hashlib
import html
import re
import unicodedata
from datetime import date, datetime, timedelta, timezone

TR = timezone(timedelta(hours=3))  # Türkiye 2016'dan beri sabit UTC+3

UETS_GONDEREN = "uets@bilgi.ptt.gov.tr"
UETS_KONU = "Yeni Elektronik Tebligat"


# ---------------------------------------------------------------- yardımcılar
def tr_lower(s: str) -> str:
    s = str(s or "").replace("I", "ı").replace("İ", "i")
    return unicodedata.normalize("NFC", s).lower()


def norm_mahkeme(s: str) -> str:
    """Mahkeme adını karşılaştırma için sadeleştirir (nokta, boşluk, 'mahkemesi' atılır)."""
    s = tr_lower(s)
    s = re.sub(r"\b(mahkemesi|mah\.|mahkeme|dairesi|hâkimliği|hakimliği)\b", " ", s)
    s = re.sub(r"[^0-9a-zçğıöşü]+", "", s)
    return s


def esas_norm(s: str) -> str:
    m = re.search(r"(\d{4})\s*/\s*(\d+)", str(s or ""))
    return f"{m.group(1)}/{int(m.group(2))}" if m else ""


def kararli_id(*parcalar: str) -> str:
    return "OTO-" + hashlib.sha256("|".join(str(p) for p in parcalar).encode("utf-8")).hexdigest()[:16]


def html_metin(raw: str) -> str:
    t = re.sub(r"(?is)<(script|style).*?</\1>", " ", raw or "")
    t = re.sub(r"(?i)<br\s*/?>", "\n", t)
    t = re.sub(r"<[^>]+>", " ", t)
    t = html.unescape(t).replace("\xa0", " ")
    return re.sub(r"[ \t]+", " ", t)


def iso_utc_to_tr(s: str) -> datetime | None:
    if not s:
        return None
    try:
        d = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except ValueError:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=TR)
    return d.astimezone(TR)


def teblig_tarihi(ulasma: datetime | date) -> date:
    """Tebligat K. m.7/a: ulaştığı tarihi izleyen beşinci günün sonunda tebliğ edilmiş sayılır."""
    gun = ulasma.date() if isinstance(ulasma, datetime) else ulasma
    return gun + timedelta(days=5)


def gmail_baglanti(message_id: str) -> str:
    mid = (message_id or "").strip().strip("<>")
    return f"https://mail.google.com/mail/u/0/#search/rfc822msgid:{mid}" if mid else ""


# ---------------------------------------------------------------- UETS e-postası
_UETS_RX = re.compile(
    r"(?P<tarih>\d{2}\.\d{2}\.\d{4})\s+(?P<saat>\d{2}:\d{2})\s*tarihinde\s*(?P<gonderen>.+?)\s*tarafından\s*"
    r"(?P<barkod>\d{8,})\s*barkod\s*numaralı\s*ve\s*(?P<konu>.+?)\s*konulu",
    re.S | re.I,
)


def uets_ayristir(govde: str) -> dict | None:
    """UETS 'Yeni Elektronik Tebligat' bildirimini ayrıştırır. HTML veya düz metin kabul eder."""
    metin = " ".join(html_metin(govde).split())
    m = _UETS_RX.search(metin)
    if not m:
        return None
    ulasma = datetime.strptime(m["tarih"] + " " + m["saat"], "%d.%m.%Y %H:%M").replace(tzinfo=TR)
    konu = m["konu"].strip()
    mahkeme = konu.split("[", 1)[0].strip()
    esas = ""
    k = re.search(r"\[(\d{4}/\d+)\]", konu)
    if k:
        esas = k.group(1)
    return {
        "barkod": m["barkod"],
        "ulasma": ulasma.isoformat(timespec="minutes"),
        "gonderen": " ".join(m["gonderen"].split()),
        "mahkeme": mahkeme,
        "esas_no": esas,
        "konu": konu,
        "teblig_tarihi": teblig_tarihi(ulasma).isoformat(),
    }


_ADALET_RX = re.compile(
    r"(?P<mahkeme>[A-ZÇĞİÖŞÜ][\wÇĞİÖŞÜçğıöşü\.\s]{3,80}?(?:Mahkemesi|Dairesi|Hâkimliği|Hakimliği|Başsavcılığı))"
    r"[^0-9]{0,40}?(?P<esas>\d{4}/\d+)")


def adalet_ayristir(konu: str, govde: str) -> dict | None:
    """adalet.gov.tr / UYAP bildirimlerinden mahkeme + esas çıkarır; evrak türü belirlenmez."""
    metin = " ".join(html_metin((konu or "") + "\n" + (govde or "")).split())
    m = _ADALET_RX.search(metin)
    if not m:
        return None
    return {"mahkeme": " ".join(m["mahkeme"].split()), "esas_no": m["esas"]}


# ---------------------------------------------------------------- evrak türü
# Yalnızca adlandırma eşlemesi; süre içermez.
_EVRAK_TURLERI = (
    ("gerekcelikarar", "gerekçeli karar"),
    ("kisakarar", "kısa karar"),
    ("arakarar", "ara karar"),
    ("kesinsure", "kesin süre / muhtıra"),
    ("muhtira", "kesin süre / muhtıra"),
    ("durusmazapti", "duruşma zaptı"),
    ("durusmatutanagi", "duruşma zaptı"),
    ("davadilekcesi", "dava dilekçesi"),
    ("cevapdilekcesi", "cevap dilekçesi"),
    ("cevabacevap", "cevaba cevap dilekçesi"),
    ("ikinci cevap", "ikinci cevap dilekçesi"),
    ("istinafdilekcesi", "istinaf dilekçesi"),
    ("istinafbasvuru", "istinaf dilekçesi"),
    ("temyizdilekcesi", "temyiz dilekçesi"),
    ("odemeemri", "ödeme emri"),
    ("icraemri", "icra emri"),
    ("bilirkisiraporu", "bilirkişi raporu"),
    ("iddianame", "iddianame"),
    ("davetiye", "davetiye"),
)


def _sade(s: str) -> str:
    s = tr_lower(s)
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c)).replace("ı", "i")
    return re.sub(r"[^a-z0-9]", "", s)


def evrak_turleri(adlar) -> list[str]:
    bulunan = []
    for ad in adlar or []:
        a = _sade(ad)
        for anahtar, etiket in _EVRAK_TURLERI:
            if _sade(anahtar) in a and etiket not in bulunan:
                bulunan.append(etiket)
    return bulunan


def birim_kodu(birim: str) -> str:
    b = _sade(birim)
    if b in ("gun", "gunluk", "day", "days"):
        return "gun"
    if b in ("hafta", "haftalik", "week", "weeks"):
        return "hafta"
    if b in ("ay", "aylik", "month", "months"):
        return "ay"
    return ""


def barkod_hamkonu(ham: str) -> str:
    m = re.search(r"-(\d{8,})-\d+-\d{4}/\d+", ham or "")
    return m.group(1) if m else ""


# Başlangıç olayı tebliğ sayılabilecek kodlar; 'unknown' tebliğden başlatılır ama not düşülür.
_TEBLIG_KODLARI = {"service", "teblig", "tebliğ", "notification", "service_of_notice", "delivery"}


# ---------------------------------------------------------------- kayıt üretimi
def dejure_tebligat_kayitlari(ozet: dict, detay: dict, mail: dict | None, uretim: date) -> tuple[list[dict], list[dict]]:
    """Bir De Jure tebligatından ajanda kayıtları ve motor istekleri üretir.

    Dönen kayıtlarda son_gun henüz doldurulmamıştır; 'motor_istegi' alanı olan kayıtlar
    uygulama motoruyla hesaplanır.
    """
    kayitlar, istekler = [], []
    mahkeme = detay.get("mahkeme") or ozet.get("mahkeme") or ""
    esas = detay.get("dosyaNo") or ozet.get("dosyaNo") or ""
    barkod = barkod_hamkonu(detay.get("hamKonu") or "") or (mail or {}).get("barkod", "")
    ulasma = iso_utc_to_tr(detay.get("teslimTarihi") or ozet.get("teslimTarihi"))
    teblig = teblig_tarihi(ulasma).isoformat() if ulasma else (mail or {}).get("teblig_tarihi", "")
    belge_adlari = [b.get("ad", "") for b in (detay.get("belgeler") or [])]
    isler = detay.get("isler") or []
    turler = evrak_turleri(belge_adlari + [i.get("is", "") for i in isler])
    kapsam = (detay.get("kapsam") or {}).get("durum")
    baglanti = gmail_baglanti(mail["message_id"]) if mail and mail.get("message_id") else ""
    taban = {
        "kaynak": "dejure_tebligat",
        "otomatik": True,
        "mahkeme": mahkeme,
        "esas_no": esas,
        "barkod": barkod,
        "teblig_tarihi": teblig,
        "kaynak_baglanti": baglanti,
        "dejure_tebligat_id": detay.get("id") or ozet.get("id"),
        "uets_mail_eslesti": bool(mail),
    }
    sureli = 0
    for i in isler:
        sure = i.get("sure") or {}
        miktar, birim = sure.get("miktar"), birim_kodu(sure.get("birim") or sure.get("etiket") or "")
        if not miktar or not birim:
            continue
        sureli += 1
        bas_olay = (i.get("baslangicOlayi") or {})
        kod = str(bas_olay.get("kod") or "").lower()
        notlar = []
        baslangic = (i.get("onerilenBaslangic") or "")[:10]
        if not baslangic:
            if kod in _TEBLIG_KODLARI or kod in ("", "unknown"):
                baslangic = teblig
                if kod in ("", "unknown"):
                    notlar.append("Başlangıç olayı belgeden belirlenemedi; süre tebliğ tarihinden başlatıldı, kontrol edin.")
            else:
                baslangic = ""
        k = dict(taban)
        k.update({
            "id": kararli_id(barkod or taban["dejure_tebligat_id"], _sade(i.get("is") or "") or i.get("kimlik") or ""),
            "evrak_turu": ", ".join(turler) or "belirsiz",
            "is": i.get("is") or "",
            "kural": None,
            "son_gun": None,
            "durum": "tur_belirsiz",
            "kaynak_ozet": f"{i.get('is') or ''} — {sure.get('etiket') or (str(miktar) + ' ' + birim)}",
            "onay": (i.get("onay") or {}).get("durum") or "",
            "notlar": notlar + ["Süre De Jure belge analizinden (model çıkarımı) alındı; avukat teyidi gerekir."],
        })
        if "belirlenemedi" in _sade(i.get("is") or "") or not (i.get("is") or "").strip():
            # İşin türü belli değilse süre tahmini yapılmaz (kullanıcı kuralı: tür belirsizse tahmin yok).
            k["notlar"] = [n for n in k["notlar"] if "tebliğ tarihinden başlatıldı" not in n]
            k["notlar"].append(f"De Jure işin türünü belirleyemedi ({sure.get('etiket') or ''} önerdi); son gün hesaplanmadı.")
        elif baslangic:
            k["motor_istegi"] = {"baslangic": baslangic, "miktar": int(miktar), "birim": birim, "mahkeme": mahkeme}
            istekler.append(k)
        else:
            k["notlar"].append(f"Başlangıç olayı '{bas_olay.get('etiket') or kod}' tebliğ değil; son gün hesaplanmadı.")
        kayitlar.append(k)
    if not sureli:
        k = dict(taban)
        tamam = kapsam == "complete"
        k.update({
            "id": kararli_id(barkod or taban["dejure_tebligat_id"], "tebligat"),
            "evrak_turu": ", ".join(turler) or "belirsiz",
            "is": "",
            "kural": None,
            "son_gun": None,
            "durum": "sure_yok" if (tamam and turler) else "tur_belirsiz",
            "kaynak_ozet": (detay.get("ozet") or "") + (" · analiz: " + str(kapsam) if kapsam else ""),
            "notlar": (["De Jure analizi tamamlandı, süreli iş bulunmadı."] if tamam and turler else
                       ["Evrak türü/süre belirlenemedi; tebligatı açıp kontrol edin."]),
        })
        for t in detay.get("tarihler") or []:
            if t.get("tur") in ("durusma", "kesif") and t.get("tarih"):
                k["notlar"].append(f"{t.get('etiket') or t.get('tur')}: {t['tarih']} {t.get('saat') or ''}".strip())
        kayitlar.append(k)
    return kayitlar, istekler


def uets_mail_kaydi(mail: dict) -> dict:
    """De Jure'de karşılığı bulunmayan UETS e-postası: evrak türü bilinmez, süre tahmin edilmez."""
    return {
        "id": kararli_id(mail.get("barkod") or mail.get("message_id")),
        "kaynak": "uets_mail",
        "otomatik": True,
        "mahkeme": mail.get("mahkeme", ""),
        "esas_no": mail.get("esas_no", ""),
        "barkod": mail.get("barkod", ""),
        "evrak_turu": "belirsiz",
        "teblig_tarihi": mail.get("teblig_tarihi", ""),
        "kural": None,
        "son_gun": None,
        "durum": "tur_belirsiz",
        "kaynak_baglanti": gmail_baglanti(mail.get("message_id", "")),
        "message_id": (mail.get("message_id") or "").strip().strip("<>"),
        "kaynak_ozet": f"UETS: {mail.get('gonderen', '')} · ulaşma {mail.get('ulasma', '')}",
        "notlar": ["De Jure'de bu tebligat henüz yok (UETS senkronu güncel olmayabilir); evrak türü bilinmediğinden süre hesaplanmadı."],
    }


REJIMLER = {"HMK", "HMK_103", "ICRA_MAH", "ICRA_DAIRE", "IS_ISCI", "CMK", "IYUK", "MADDI", "YOK"}
TUR_BELIRSIZ = "Tür belirsiz – kontrol et"


def _tercih_anahtari(k: dict):
    """Aynı id'li kayıtlardan hangisinin kalacağı: önce hesaplanmış olan, sonra en erken son gün (temkinli)."""
    hesap = k.get("durum") == "hesaplandi"
    return (0 if hesap else 1, k.get("son_gun") or "9999-12-31")


def tekillestir(kayitlar: list[dict]) -> list[dict]:
    """Aynı id'yi alan kayıtları (ör. De Jure'de iki kez listelenen aynı barkodlu tebligat) tek kayda indirir.

    Sıra korunur; kalan kayıt, birleştirilen kopya sayısını notlarına yazar.
    """
    # Aynı barkodun De Jure'de türü belli bir işi varsa, türü belirsiz kopyası ("İş belirlenemedi" ya da
    # işsiz "tür belirsiz"/"süre yok") düşer. Türü belli ama son günü hesaplanamayan işler KALIR:
    # ayrı bir yükümlülük olabilir (ör. tefhimden işleyen süre), gizlemek riskli.
    def _issiz(k):
        return not k.get("is") or "belirlenemedi" in _sade(k.get("is") or "")
    isli_barkodlar = {k["barkod"] for k in kayitlar
                      if k.get("kaynak") == "dejure_tebligat" and k.get("barkod") and not _issiz(k)}
    kayitlar = [k for k in kayitlar
                if not (k.get("kaynak") == "dejure_tebligat" and _issiz(k)
                        and k.get("barkod") in isli_barkodlar)]
    gruplar: dict[str, list[dict]] = {}
    sira: list[str] = []
    for k in kayitlar:
        if k["id"] not in gruplar:
            gruplar[k["id"]] = []
            sira.append(k["id"])
        gruplar[k["id"]].append(k)
    sonuc = []
    for kid in sira:
        grup = gruplar[kid]
        secilen = dict(min(grup, key=_tercih_anahtari))
        if len(grup) > 1:
            secilen["notlar"] = list(secilen.get("notlar") or []) + [
                f"Aynı tebligat De Jure'de {len(grup)} kez listelendi; tek kayıt olarak gösteriliyor."]
            gorevler = sorted({g for k in grup for g in (k.get("is_listesi_gorevleri") or [])})
            if gorevler:
                secilen["is_listesi_gorevleri"] = gorevler
        sonuc.append(secilen)
    return sonuc


def disa_aktar(k: dict) -> dict:
    """İç kaydı uygulamayla kararlaştırılan şemaya çevirir. Kişi/taraf adı ve belge alıntısı dışarı çıkmaz."""
    kaynak = k["kaynak"].replace("_", "-")
    kural = k.get("kural") or {}
    hesaplandi = k.get("durum") == "hesaplandi"
    rejim = kural.get("rejim") if hesaplandi and kural.get("rejim") in REJIMLER else ""
    if k.get("durum") == "durusma":
        islem = k.get("evrak_turu") or "Duruşma"
    elif k.get("durum") == "sure_yok":
        islem = "Süreli iş bulunmadı – kontrol et"
    elif k["kaynak"] == "dejure_icra":
        islem = k.get("evrak_turu") or "İcra süresi"
    elif hesaplandi and k.get("is"):
        islem = k["is"]
    elif k.get("is") and "belirlenemedi" not in _sade(k["is"]):
        # İş belli ama son gün hesaplanamadı (ör. başlangıç olayı tebliğ değil): aynı barkodun
        # diğer kayıtlarından ayırt edilebilsin diye iş adı gösterilir. id değişmez.
        islem = f"{k['is']} – son gün belirsiz, kontrol et"
    else:
        islem = TUR_BELIRSIZ
    sure = kural.get("miktar") if hesaplandi else None
    birim = kural.get("birim") if hesaplandi else None
    guven = "yuksek" if (k["kaynak"] == "dejure_tebligat" and hesaplandi
                         and k.get("evrak_turu") not in (None, "", "belirsiz")) else "dusuk"
    out = {
        "id": k["id"],
        "mahkeme": k.get("mahkeme") or "",
        "esasNo": k.get("esas_no") or "",
        "islem": islem,
        "tebligTarihi": k.get("teblig_tarihi") or None,
        "sure": sure,
        "birim": birim,
        "rejim": rejim,
        "sonGun": k.get("son_gun") if hesaplandi else None,
        "kaynak": kaynak,
        "kaynakRef": (k.get("message_id") or k.get("dejure_tebligat_id") or k.get("kaynak_ref") or ""),
        "etiket": "otomatik",
        "guven": guven,
        "evrakTuru": k.get("evrak_turu") or "",
        "durum": k.get("durum"),
    }
    if k.get("kaynak_baglanti"):
        out["kaynakBaglanti"] = k["kaynak_baglanti"]
    if k.get("barkod"):
        out["barkod"] = k["barkod"]
    out["uzamasizSonGun"] = k["uzamasiz_son_gun"] if (k.get("uzamasiz_son_gun") and hesaplandi) else None
    if k.get("tarih"):
        out["tarih"], out["saat"] = k["tarih"], k.get("saat")
    if k.get("is_listesi_gorevleri"):
        out["isListesiGorevleri"] = k["is_listesi_gorevleri"]
    if k.get("notlar"):
        out["notlar"] = k["notlar"]
    return out


def motor_sonucu_uygula(kayit: dict, sonuc: dict | None) -> dict:
    istek = kayit.pop("motor_istegi", None)
    if not istek:
        return kayit
    if not sonuc or not sonuc.get("end"):
        kayit["notlar"].append("Uygulama süre motoru çalıştırılamadı; son gün uygulamada hesaplanmalı.")
        kayit["kural"] = {"rejim": None, "miktar": istek["miktar"], "birim": istek["birim"], "baslangic": istek["baslangic"]}
        kayit["durum"] = "tur_belirsiz"
        return kayit
    kayit["kural"] = {"rejim": sonuc.get("rejim"), "miktar": istek["miktar"], "birim": istek["birim"],
                      "baslangic": istek["baslangic"], "motor": "index.html calcDeadline"}
    kayit["son_gun"] = sonuc["end"]
    if sonuc.get("rawEnd"):
        kayit["uzamasiz_son_gun"] = sonuc["rawEnd"]
    kayit["notlar"] += [n for n in (sonuc.get("rejimNotu"), *(sonuc.get("notes") or []), *(sonuc.get("warnings") or [])) if n]
    kayit["durum"] = "hesaplandi"
    return kayit


# ---------------------------------------------------------------- taraflar (De Jure get_case_details)
TARAF_TAZELIK_SAAT = 24


def avukat_dosyasi_mi(oge: dict, avukat: str) -> bool:
    """list_cases öğesinde büro kullanıcısı (avukatlar) içinde verilen avukat var mı (Türkçe harfe duyarsız)."""
    hedef = re.sub(r"\s+", " ", tr_lower(avukat).replace("ı", "i")).strip()
    for a in oge.get("avukatlar") or []:
        if re.sub(r"\s+", " ", tr_lower(a).replace("ı", "i")).strip() == hedef:
            return True
    return False


def _ad_sifat(t: dict) -> dict:
    return {"ad": str(t.get("adi") or "").strip(), "sifat": str(t.get("sifat") or "").strip()}


KARSI_SIFAT = {"davaci": {"davali"}, "davali": {"davaci"}, "alacakli": {"borclu"}, "borclu": {"alacakli"}}


def taraf_kaydi(oge: dict, detay: dict) -> dict:
    """list_cases öğesi + get_case_details yanıtından uygulamaya gidecek taraf kaydını kurar.
    Karşı taraf: önce De Jure'nin muvekkiller.karsiTaraf listesi (ad eşleşmesi), yoksa müvekkilin kaba
    sıfatının karşıtı (davacı↔davalı, alacaklı↔borçlu). Ceza dosyalarında karşı taraf ayrımı yapılmaz."""
    d = (detay or {}).get("dosya") or {}
    tr = (detay or {}).get("taraflar") or {}
    mv = (detay or {}).get("muvekkiller") or {}
    vk = (detay or {}).get("vekiller") or {}
    items = tr.get("items") or []
    karsi_adlar = {ad_norm(x.get("adi")) for x in ((mv.get("karsiTaraf") or {}).get("items") or [])} - {""}
    muvekkil_adlar = {ad_norm(x.get("adi")) for x in (mv.get("items") or [])} - {""}
    tekil, gorulen = [], set()
    for t in items:
        anahtar = (ad_norm(t.get("adi")), ad_norm(t.get("sifat")))
        if not anahtar[0] or anahtar in gorulen:
            continue
        gorulen.add(anahtar)
        tekil.append((anahtar[0], t))
    muv = [t for a, t in tekil if t.get("muvekkil") or a in muvekkil_adlar]
    muv_kod = {str(t.get("sifatKodu") or "") for t in muv}
    karsi_kod = set().union(*(KARSI_SIFAT.get(k, set()) for k in muv_kod)) if muv_kod else set()
    muvekkiller, karsi, diger = [], [], []
    for a, t in tekil:
        if t.get("muvekkil") or a in muvekkil_adlar:
            muvekkiller.append(_ad_sifat(t))
        elif (karsi_adlar and a in karsi_adlar) or (not karsi_adlar and str(t.get("sifatKodu") or "") in karsi_kod):
            karsi.append(_ad_sifat(t))
        else:
            diger.append(_ad_sifat(t))
    vekiller = []
    for v in vk.get("items") or []:
        ad = str(v.get("adi") or "").strip()
        if not ad:
            continue
        vekiller.append({"ad": ad, "buro": bool(v.get("kullanici")),
                         "temsil": [str(x.get("adi") or "").strip() for x in (v.get("temsilEttigi") or []) if x.get("adi")]})
    kullanici = (mv.get("kullanici") or [{}])[0] if mv.get("kullanici") else {}
    durum = tr.get("durum") or ("hazir" if items else "bos")
    return {
        "mahkeme": d.get("mahkeme") or oge.get("mahkeme") or "",
        "esasNo": d.get("dosyaNo") or oge.get("dosyaNo") or "",
        "dosyaTuru": d.get("dosyaTuru") or oge.get("dosyaTuru") or "",
        "uyapDurumu": d.get("durum") or "",
        "sonSenkron": d.get("sonSenkron") or oge.get("sonSenkron") or None,
        "tarafDurumu": durum if durum in ("hazir", "bos", "hata") else ("hazir" if items else "bos"),
        "kullaniciUnvan": str(kullanici.get("unvan") or ""),
        "muvekkiller": muvekkiller,
        "karsiTaraf": karsi,
        "digerTaraflar": diger,
        "vekiller": vekiller,
        "eksikSayfa": bool(tr.get("devamVar") or vk.get("devamVar")),
    }


def detay_birlestir(ilk: dict, sonraki: dict) -> dict:
    """get_case_details devam sayfasındaki taraflar/vekiller öğelerini ilk yanıta ekler."""
    for ad in ("taraflar", "vekiller"):
        ek = (sonraki or {}).get(ad) or {}
        if not ek.get("items"):
            continue
        hedef = ilk.setdefault(ad, {})
        hedef["items"] = list(hedef.get("items") or []) + list(ek["items"])
        hedef["devamVar"], hedef["sonrakiImlec"] = ek.get("devamVar"), ek.get("sonrakiImlec")
    return ilk


def yenilenecekler(liste: list[dict], onbellek: dict, simdi_utc: datetime, parti: int,
                   tazelik_saat: int = TARAF_TAZELIK_SAAT) -> list[str]:
    """Bu turda get_case_details çağrılacak caseId'ler. Öncelik: önbellekte hiç yok > UYAP senkronu değişmiş >
    en eski çekilen (tazelik süresini aşmış). En fazla `parti` kadar."""
    yok, degisen, bayat = [], [], []
    for oge in liste:
        cid = oge.get("caseId")
        if not cid:
            continue
        o = onbellek.get(cid)
        if not o:
            yok.append(cid)
            continue
        if (oge.get("sonSenkron") or None) != o.get("sonSenkron"):
            degisen.append(cid)
            continue
        try:
            cekildi = datetime.fromisoformat(o.get("cekildi"))
        except Exception:
            bayat.append((datetime.min.replace(tzinfo=timezone.utc), cid))
            continue
        if simdi_utc - cekildi >= timedelta(hours=tazelik_saat):
            bayat.append((cekildi, cid))
    bayat.sort()
    return (yok + degisen + [c for _, c in bayat])[:max(0, parti)]


def taraf_bolumu(liste: list[dict], onbellek: dict) -> list[dict]:
    """Güncel listede olan ve önbellekte kaydı bulunan dosyaların taraf kayıtları (mahkeme + esas sırasıyla)."""
    out = []
    for oge in liste:
        o = onbellek.get(oge.get("caseId") or "")
        if o and o.get("kayit"):
            out.append(o["kayit"])
    out.sort(key=lambda k: (tr_lower(k.get("mahkeme")), esas_norm(k.get("esasNo"))))
    return out


# ---------------------------------------------------------------- kapsam (hangi dosyalar ajandaya gelir)
def ad_norm(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^0-9a-zçğıöşü ]+", " ", tr_lower(s).replace("ı", "i"))).strip()


def kapsam_sec(liste_tum: list[dict], avukat: str) -> tuple[list[dict], list[dict]]:
    """De Jure dosya listesini ikiye ayırır.
    Dahil: avukata kayıtlı dosyalar + başka büro kullanıcısına kayıtlı olup müvekkili avukatın müvekkillerinden
    biri (ya da avukatın kendisi) olan dosyalar. Hariç: yalnız başka büro kullanıcısına kayıtlı, müvekkili
    avukatla ilgisiz dosyalar. Büro kullanıcısı (avukatlar) boş olan dosyalar hiçbir tarafa konmaz (bilinmiyor)."""
    kendi = [o for o in liste_tum if avukat_dosyasi_mi(o, avukat)]
    muvekkiller = {ad_norm(avukat)}
    for o in kendi:
        muvekkiller.update(ad_norm(m) for m in (o.get("muvekkiller") or []) if ad_norm(m))
    dahil, haric = list(kendi), []
    for o in liste_tum:
        if not o.get("avukatlar") or avukat_dosyasi_mi(o, avukat):
            continue
        if any(ad_norm(m) in muvekkiller for m in (o.get("muvekkiller") or [])):
            dahil.append(o)
        else:
            haric.append(o)
    return dahil, haric


def dosya_anahtari(mahkeme: str, esas: str) -> str:
    return norm_mahkeme(mahkeme) + "|" + esas_norm(esas)


def kayit_kapsamda_mi(kayit: dict, haric_anahtarlar: set[str]) -> bool:
    """Bilinmeyen dosya ajandada kalır; yalnız açıkça hariç tutulan dosyanın kaydı düşer."""
    return dosya_anahtari(kayit.get("mahkeme"), kayit.get("esas_no") or kayit.get("esasNo")) not in haric_anahtarlar
