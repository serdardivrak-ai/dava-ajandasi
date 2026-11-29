"""AJANDA BOTU — UETS e-postaları + De Jure tebligat/icra/duruşma kayıtlarından otomatik süre listesi üretir.

Tüm kaynaklar SALT OKUNUR:
- De Jure Desktop yerel MCP (dj_client.py ile; yalnız get_status, list_tebligat, get_tebligat_detail,
  list_icra_deadlines, list_hearings, list_cases, get_case_details). Senkron başlatmaz, yazmaz.
- Gmail IMAP: klasör readonly=True ile seçilir, ileti BODY.PEEK[] ile alınır (okundu işareti konmaz);
  STORE/EXPUNGE/COPY/APPEND/SMTP yoktur.
- Büro Ortak İş Listesi: worklist.sqlite3 mode=ro, gunluk_is_listesi.json yalnız okunur.
Tek yazılan dosya --cikti ile verilen JSON'dur (aynı klasörde geçici dosya + atomik değiştirme).
Ayrıca yerel taraf önbelleği bot/durum/taraf-onbellek.json (bu bilgisayarda kalır, Drive'a ve depoya girmez).
"""
from __future__ import annotations

import argparse
import ctypes
import email
import email.policy
import imaplib
import json
import os
import re
import sqlite3
import subprocess
import sys
from datetime import datetime, timedelta
from pathlib import Path

BOT = Path(__file__).resolve().parent
sys.path.insert(0, str(BOT))
import ajanda_cekirdek as ck  # noqa: E402

PIPELINE = Path(r"C:\Users\ADA-HUKUK\Documents\Codex\2026-11-22\yeni-ger-ek-zamanl-sesli-sohbet")
BURO = Path(r"C:\ADA-HUKUK-LOCAL\Büro Ortak İş Listesi")
MAIL_CONFIG = BURO / "config" / "mail_config.json"
WORKLIST_DB = BURO / "state" / "worklist.sqlite3"
WORKLIST_JSON = BURO / "current" / "gunluk_is_listesi.json"
VARSAYILAN_CIKTI = BOT / "cikti" / "otomatik-sureler.json"
MUTEX_ADI = "Global\\ADA-HUKUK-DEJURE-PIPELINE-LOCK"
GUN_PENCERESI = 30
SURUM = 1
# Kapsam: De Jure'de bu avukata kayıtlı dosyalar (başka büro kullanıcısında da kayıtlı olsa dahil) + yalnız başka
# büro kullanıcısına kayıtlı olup müvekkili bu avukatın müvekkili (ya da avukatın kendisi) olan dosyalar.
# Yalnız başka kullanıcıya kayıtlı, müvekkili ilgisiz dosyaların tebligat/duruşma kayıtları ajandaya gelmez.
TARAF_AVUKAT = "SERDAR DIVRAK"
TARAF_PARTI = 120  # bir turda en fazla bu kadar get_case_details; ilk doldurma birkaç turda tamamlanır
TARAF_ONBELLEK = BOT / "durum" / "taraf-onbellek.json"


def simdi():
    return datetime.now(ck.TR)


# ---------------------------------------------------------------- ortak kilit
class Kilit:
    """Diğer botlarla aynı adlı Windows mutex'i (PowerShell System.Threading.Mutex ile uyumlu)."""

    def __init__(self, ad=MUTEX_ADI, bekle_ms=120000):
        self.ad, self.bekle_ms, self.h, self.alindi = ad, bekle_ms, None, False

    def __enter__(self):
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.CreateMutexW.restype = ctypes.c_void_p
        self.k32 = k32
        self.h = k32.CreateMutexW(None, False, self.ad)
        if not self.h:
            raise OSError("Kilit açılamadı: " + str(ctypes.get_last_error()))
        r = k32.WaitForSingleObject(ctypes.c_void_p(self.h), self.bekle_ms)
        if r not in (0, 0x80):  # WAIT_OBJECT_0, WAIT_ABANDONED
            raise TimeoutError("De Jure ortak kilidi boşalmadı; bu tur atlandı")
        self.alindi = True
        return self

    def __exit__(self, *a):
        if self.alindi:
            self.k32.ReleaseMutex(ctypes.c_void_p(self.h))
        if self.h:
            self.k32.CloseHandle(ctypes.c_void_p(self.h))


# ---------------------------------------------------------------- De Jure
def dj_baglan():
    sys.path.insert(0, str(PIPELINE))
    from dj_client import DJ  # anahtar dj_client içinde okunur, burada tutulmaz
    dj = DJ()
    st = dj.call("get_status", kaynaklar=False, istemciler=False)
    if not (st.get("oturum") or {}).get("acik"):
        raise RuntimeError("De Jure oturumu kapalı; çıktı güncellenmedi")
    return dj


def sayfala(dj, arac, ust_sinir=2000, dur=None, **arg):
    satirlar, imlec, gorulen = [], None, set()
    while True:
        a = dict(arg)
        if imlec:
            a["imlec"] = imlec
        r = dj.call(arac, **a)
        vd = r.get("veriDurumu") or {}
        if vd.get("durum") in ("kaynak_hatasi", "oturum_yok"):
            raise RuntimeError(f"{arac}: De Jure kaynak durumu {vd.get('durum')}")
        parca = r.get("items") or []
        satirlar.extend(parca)
        imlec = r.get("sonrakiImlec")
        if not imlec or len(satirlar) >= ust_sinir or (dur and parca and dur(parca[-1])):
            return satirlar, vd
        if imlec in gorulen:
            raise RuntimeError(arac + ": imleç tekrarlandı")
        gorulen.add(imlec)


def dejure_oku(dj, sinir):
    hatalar = []
    eski = lambda x: (ck.iso_utc_to_tr(x.get("teslimTarihi")) or simdi()) < sinir
    tebl, _ = sayfala(dj, "list_tebligat", limit=100, dur=eski)
    tebl = [t for t in tebl if not eski(t)]
    detaylar = {}
    for t in tebl:
        try:
            detaylar[t["id"]] = dj.call("get_tebligat_detail", id=t["id"], hesap=t.get("hesap") or t.get("hesapId"))
        except Exception as e:  # tek tebligat hatası diğerlerini durdurmaz, raporlanır
            hatalar.append(f"get_tebligat_detail {t.get('id')}: {type(e).__name__}: {e}")
    icra, _ = sayfala(dj, "list_icra_deadlines", limit=200, gun=90)
    durusma, _ = sayfala(dj, "list_hearings", limit=200,
                         alanlar=["kayitId", "tarihSaat", "dosyaNo", "dosyaTuru", "birim", "islemTuru", "islemSonucu", "caseId", "vekil"])
    return tebl, detaylar, icra, durusma, hatalar


# ---------------------------------------------------------------- Gmail (salt okunur IMAP)
def onbellek_oku(yol: Path = None) -> dict:
    yol = yol or TARAF_ONBELLEK
    try:
        return json.loads(yol.read_text(encoding="utf-8"))
    except Exception:
        return {"liste": [], "dosyalar": {}}


def taraflari_guncelle(dj, onbellek: dict, hatalar: list, simdi_utc=None) -> dict:
    """De Jure dosya listesinden kapsamı seçer (avukata kayıtlı dosyalar + müvekkili avukatın müvekkili olan
    diğer büro dosyaları), hariç dosyaları önbelleğe yazar, kapsamdaki bayat/yeni dosyaların taraflarını çeker.
    Hata olursa önbellekteki son bilgi korunur; ajanda çıktısı hiçbir durumda bu yüzden durmaz."""
    simdi_utc = simdi_utc or datetime.now().astimezone()
    dosyalar = onbellek.setdefault("dosyalar", {})
    try:
        liste_tum, _ = sayfala(dj, "list_cases", ust_sinir=10000, sekme="hepsi", limit=200,
                               alanlar=["caseId", "dosyaNo", "mahkeme", "dosyaTuru", "sonSenkron", "avukatlar",
                                        "muvekkiller"])
        liste, haric = ck.kapsam_sec(liste_tum, TARAF_AVUKAT)
        onbellek["liste"] = [{"caseId": o.get("caseId"), "sonSenkron": o.get("sonSenkron"),
                              "mahkeme": o.get("mahkeme"), "dosyaNo": o.get("dosyaNo")} for o in liste]
        dahil_anahtar = {ck.dosya_anahtari(o.get("mahkeme"), o.get("dosyaNo")) for o in liste}
        # Aynı mahkeme+esas hem dahil hem hariç görünürse (mükerrer kayıt) dahil sayılır.
        onbellek["haric"] = sorted({ck.dosya_anahtari(o.get("mahkeme"), o.get("dosyaNo")) for o in haric} - dahil_anahtar)
        onbellek["haric_dosyalar"] = sorted(
            {(o.get("mahkeme") or "", o.get("dosyaNo") or "") for o in haric
             if ck.dosya_anahtari(o.get("mahkeme"), o.get("dosyaNo")) not in dahil_anahtar})
    except Exception as e:
        hatalar.append(f"taraf listesi: {type(e).__name__}: {e}")
        return onbellek
    for cid in ck.yenilenecekler(liste, dosyalar, simdi_utc, TARAF_PARTI):
        oge = next(o for o in liste if o.get("caseId") == cid)
        try:
            detay = dj.call("get_case_details", caseId=cid, limit=200)
            for _ in range(5):  # 200'den fazla taraf/vekil: devam sayfaları
                imlec = ((detay.get("taraflar") or {}).get("sonrakiImlec")
                         or (detay.get("vekiller") or {}).get("sonrakiImlec"))
                if not imlec:
                    break
                detay = ck.detay_birlestir(detay, dj.call("get_case_details", caseId=cid, limit=200, imlec=imlec))
            dosyalar[cid] = {"sonSenkron": oge.get("sonSenkron"), "cekildi": simdi_utc.isoformat(timespec="seconds"),
                             "kayit": ck.taraf_kaydi(oge, detay)}
        except Exception as e:  # tek dosya hatası diğerlerini durdurmaz
            hatalar.append(f"get_case_details {cid[:4]}…: {type(e).__name__}: {e}")
    gecerli = {o.get("caseId") for o in liste}
    for cid in [c for c in dosyalar if c not in gecerli]:
        dosyalar.pop(cid, None)  # artık kapsamda olmayan dosya
    return onbellek


def gmail_sifre():
    sys.path.insert(0, str(BURO / "src"))
    from gunluk_is_listesi_mail import dpapi_unprotect  # 08:30 postacısının çözücüsü
    cfg = json.loads(MAIL_CONFIG.read_text(encoding="utf-8-sig"))
    return cfg["sender"], dpapi_unprotect(Path(cfg["secret_dpapi_file"]).read_bytes())


def _tum_postalar(imap):
    typ, kutular = imap.list()
    for satir in kutular or []:
        s = satir.decode("utf-8", "replace") if isinstance(satir, bytes) else str(satir)
        if "\\All" in s:
            m = re.search(r'"([^"]+)"\s*$', s) or re.search(r"(\S+)\s*$", s)
            return m.group(1)
    return "INBOX"


def gmail_oku(gun=GUN_PENCERESI):
    kullanici, sifre = gmail_sifre()
    sonuc = {"uets": [], "adalet": [], "ayristirilamayan": 0}
    imap = imaplib.IMAP4_SSL("imap.gmail.com", 993, timeout=60)
    try:
        imap.login(kullanici, sifre)
        kutu = _tum_postalar(imap)
        typ, _ = imap.select('"' + kutu + '"', readonly=True)
        if typ != "OK":
            raise RuntimeError("Gmail klasörü salt okunur açılamadı")
        sorgular = {
            "uets": f'from:{ck.UETS_GONDEREN} subject:"{ck.UETS_KONU}" newer_than:{gun}d',
            "adalet": f"(from:adalet.gov.tr OR from:uyap) newer_than:{gun}d",
        }
        for tur, q in sorgular.items():
            typ, veri = imap.uid("SEARCH", "X-GM-RAW", '"' + q.replace('"', '\\"') + '"')
            uidler = (veri[0] or b"").split() if typ == "OK" else []
            for uid in uidler:
                typ, parca = imap.uid("FETCH", uid, "(BODY.PEEK[])")
                ham = next((p[1] for p in parca or [] if isinstance(p, tuple)), None)
                if not ham:
                    continue
                msg = email.message_from_bytes(ham, policy=email.policy.default)
                govde = ""
                for tercih in ("html", "plain"):
                    b = msg.get_body(preferencelist=(tercih,))
                    if b is not None:
                        govde = b.get_content()
                        break
                mid = str(msg.get("Message-ID") or "").strip()
                if tur == "uets":
                    p = ck.uets_ayristir(govde)
                else:
                    p = ck.adalet_ayristir(str(msg.get("Subject") or ""), govde)
                if not p:
                    sonuc["ayristirilamayan"] += 1
                    continue
                p["message_id"] = mid
                p["konu_satiri"] = str(msg.get("Subject") or "")
                sonuc[tur].append(p)
    finally:
        try:
            imap.logout()
        except Exception:
            pass
    return sonuc


# ---------------------------------------------------------------- iş listesi (salt okunur)
def is_listesi():
    gorevler = []
    try:
        uri = "file:" + WORKLIST_DB.as_posix() + "?mode=ro"
        c = sqlite3.connect(uri, uri=True, timeout=10)
        c.row_factory = sqlite3.Row
        for r in c.execute("SELECT task_id, case_label, office, title, status FROM tasks WHERE status<>'kapatildi'"):
            gorevler.append(dict(r))
        c.close()
    except Exception:
        if WORKLIST_JSON.exists():
            data = json.loads(WORKLIST_JSON.read_text(encoding="utf-8-sig"))
            gorevler = [t for t in data.get("tasks", []) if t.get("status") != "kapatildi"]
    return gorevler


def is_listesi_esle(kayit, gorevler):
    e = ck.esas_norm(kayit.get("esas_no"))
    m = ck.norm_mahkeme(kayit.get("mahkeme"))
    if not e:
        return []
    out = []
    for g in gorevler:
        if ck.esas_norm(g.get("case_label")) == e and (not m or not g.get("office")
                                                       or m in ck.norm_mahkeme(g.get("office"))
                                                       or ck.norm_mahkeme(g.get("office")) in m):
            out.append(g["task_id"])
    return out


# ---------------------------------------------------------------- motor
def motor_calistir(istekler):
    if not istekler:
        return []
    girdi = json.dumps([k["motor_istegi"] for k in istekler], ensure_ascii=False)
    r = subprocess.run(["node", str(BOT / "motor_kopru.mjs")], input=girdi, capture_output=True,
                       text=True, encoding="utf-8", timeout=60)
    if r.returncode != 0:
        raise RuntimeError("Süre motoru hatası: " + (r.stderr or "").strip()[:300])
    return json.loads(r.stdout)


# ---------------------------------------------------------------- akış
def uret(args):
    baslangic = simdi()
    sinir = baslangic - timedelta(days=GUN_PENCERESI)
    hatalar, kayitlar, istekler = [], [], []

    mail = {"uets": [], "adalet": [], "ayristirilamayan": 0}
    if not args.gmail_yok:
        try:
            mail = gmail_oku()
        except Exception as e:
            hatalar.append(f"gmail: {type(e).__name__}: {e}")

    onbellek = onbellek_oku()
    with Kilit():
        dj = dj_baglan()
        tebl, detaylar, icra, durusma, h = dejure_oku(dj, sinir)
        hatalar += h
        if not getattr(args, "taraf_yok", False):
            onbellek = taraflari_guncelle(dj, onbellek, hatalar)
    taraflar = ck.taraf_bolumu(onbellek.get("liste") or [], onbellek.get("dosyalar") or {})
    if not getattr(args, "taraf_yok", False) and not getattr(args, "kuru", False):
        try:
            atomik_yaz(TARAF_ONBELLEK, onbellek)
        except Exception as e:
            hatalar.append(f"taraf önbelleği: {type(e).__name__}: {e}")

    barkod_mail = {m["barkod"]: m for m in mail["uets"]}
    esas_mail = {}
    for m in mail["uets"]:
        esas_mail.setdefault((ck.norm_mahkeme(m["mahkeme"]), ck.esas_norm(m["esas_no"])), []).append(m)
    kullanilan = set()

    for t in tebl:
        d = detaylar.get(t["id"])
        if not d:
            continue
        bk = ck.barkod_hamkonu(d.get("hamKonu") or "")
        m = barkod_mail.get(bk)
        if not m:
            adaylar = esas_mail.get((ck.norm_mahkeme(d.get("mahkeme") or t.get("mahkeme")),
                                     ck.esas_norm(d.get("dosyaNo") or t.get("dosyaNo"))), [])
            m = adaylar[0] if len(adaylar) == 1 else None
        if m:
            kullanilan.add(m["barkod"])
        k, ist = ck.dejure_tebligat_kayitlari(t, d, m, baslangic.date())
        kayitlar += k
        istekler += ist

    eslesmeyen_mail = [m for m in mail["uets"] if m["barkod"] not in kullanilan]
    kayitlar += [ck.uets_mail_kaydi(m) for m in eslesmeyen_mail]

    for a in mail["adalet"]:
        kayitlar.append({
            "id": ck.kararli_id(a.get("message_id")), "kaynak": "uets_mail", "otomatik": True,
            "mahkeme": a["mahkeme"], "esas_no": a["esas_no"], "evrak_turu": "belirsiz", "teblig_tarihi": None,
            "kural": None, "son_gun": None, "durum": "tur_belirsiz",
            "kaynak_baglanti": ck.gmail_baglanti(a.get("message_id")),
            "message_id": (a.get("message_id") or "").strip().strip("<>"),
            "kaynak_ozet": "adalet.gov.tr / UYAP bildirimi",
            "notlar": ["UYAP bildirimi; evrak türü ve tebliğ tarihi bilinmiyor."]})

    for i in icra:
        dosya = i.get("dosya") or {}
        kayitlar.append({
            "id": ck.kararli_id("icra", i.get("id") or i.get("kimlik") or json.dumps(i, sort_keys=True)[:200]),
            "kaynak": "dejure_icra", "otomatik": True,
            "mahkeme": dosya.get("icraDairesi") or dosya.get("birim") or i.get("icraDairesi") or "",
            "esas_no": dosya.get("dosyaNo") or i.get("dosyaNo") or "",
            "evrak_turu": i.get("tip") or i.get("tur") or i.get("baslik") or "icra süresi",
            "teblig_tarihi": i.get("baslangic") or i.get("tebligTarihi"),
            "kural": {"sonGunTuru": i.get("sonGunTuru"), "yasalSonGun": i.get("yasalSonGun"),
                      "motor": "De Jure sunucu süre motoru"},
            "son_gun": (i.get("sonGun") or "")[:10] or None,
            "durum": "hesaplandi" if i.get("sonGun") else "tur_belirsiz",
            "kaynak_baglanti": "", "kaynak_ref": str(i.get("id") or i.get("kimlik") or ""),
            "kaynak_ozet": str(i.get("baslik") or i.get("is") or "")[:300],
            "notlar": [n for n in (i.get("yasalSonGunNotu"),) if n]})

    gorulen_d = set()
    for h in durusma:
        anahtar = (h.get("dosyaNo"), ck.norm_mahkeme(h.get("birim")), h.get("tarihSaat"))
        if anahtar in gorulen_d:
            continue
        gorulen_d.add(anahtar)
        ts = ck.iso_utc_to_tr(h.get("tarihSaat"))
        kayitlar.append({
            "id": ck.kararli_id("durusma", *map(str, anahtar)),
            "kaynak": "dejure_durusma", "otomatik": True,
            "mahkeme": h.get("birim") or "", "esas_no": h.get("dosyaNo") or "",
            "evrak_turu": h.get("islemTuru") or "Duruşma", "teblig_tarihi": None, "kural": None,
            "son_gun": None, "tarih": ts.date().isoformat() if ts else None,
            "saat": ts.strftime("%H:%M") if ts else None, "durum": "durusma",
            "kaynak_baglanti": "", "kaynak_ref": str(h.get("kayitId") or ""),
            "kaynak_ozet": f"{h.get('dosyaTuru') or ''} · {h.get('islemSonucu') or ''}",
            "notlar": []})

    try:
        sonuclar = motor_calistir(istekler)
    except Exception as e:
        hatalar.append(f"motor: {type(e).__name__}: {e}")
        sonuclar = [None] * len(istekler)
    for k, s in zip(istekler, sonuclar):
        if s and s.get("hata"):
            hatalar.append(f"motor {k['id']}: {s['hata']}")
            s = None
        ck.motor_sonucu_uygula(k, s)

    gorevler = is_listesi()
    for k in kayitlar:
        k.pop("motor_istegi", None)
        es = is_listesi_esle(k, gorevler)
        if es:
            k["is_listesi_gorevleri"] = es

    kayitlar = ck.tekillestir(kayitlar)
    haric = set(onbellek.get("haric") or [])
    once = len(kayitlar)
    kayitlar = [k for k in kayitlar if ck.kayit_kapsamda_mi(k, haric)]
    kapsam_disi = once - len(kayitlar)

    sayac = {}
    for k in kayitlar:
        sayac[k["kaynak"]] = sayac.get(k["kaynak"], 0) + 1
    durumlar = {}
    for k in kayitlar:
        durumlar[k["durum"]] = durumlar.get(k["durum"], 0) + 1
    return {
        "surum": SURUM,
        "uretim": baslangic.isoformat(timespec="seconds"),
        "ozet": {"kaynak": sayac, "durum": durumlar, "uets_mail": len(mail["uets"]),
                 "uets_mail_dejure_eslesen": len(kullanilan), "adalet_mail": len(mail["adalet"]),
                 "ayristirilamayan_mail": mail["ayristirilamayan"], "dejure_tebligat": len(tebl),
                 "taraf_dosya": len(onbellek.get("liste") or []), "taraf_kayit": len(taraflar),
                 "taraf_bos": sum(1 for t in taraflar if t.get("tarafDurumu") != "hazir"),
                 "kapsam_disi_kayit": kapsam_disi, "kapsam_disi_dosya": len(haric)},
        "hatalar": hatalar,
        "kayitlar": [ck.disa_aktar(k) for k in kayitlar],
        "taraflar": taraflar,
        # Uygulama bu dosyaların kendisinin dokunmadığı otomatik kayıtlarını kaldırır (kullanıcı işlemi olanlar kalır).
        "kapsamDisi": [{"mahkeme": m, "esasNo": e} for m, e in (onbellek.get("haric_dosyalar") or [])],
    }


def atomik_yaz(yol: Path, veri: dict):
    yol.parent.mkdir(parents=True, exist_ok=True)
    gecici = yol.with_name("." + yol.name + ".tmp")
    gecici.write_text(json.dumps(veri, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(gecici, yol)


BOT_ADI = "ajanda_botu"


def bot_durum_duraklatildi_mi(bot_adi: str, klasorler=()) -> bool:
    """`bot-durum.json` → `botlar.<ad>.duraklatildi` true ise True döndürür.

    Paket B madde 3: bot, herhangi bir kaynaktan çalıştırılsa da duraklatma
    bayrağını okur. Aday konumlar: veri klasörü, `AJANDA_VERI_KLASORU`, çıktının
    klasörü, çalışma dizini ve bot klasörü.
    """
    aday_yollar = []
    for klasor in klasorler or ():
        if klasor:
            aday_yollar.append(Path(klasor) / "bot-durum.json")
    env = os.environ.get("AJANDA_VERI_KLASORU")
    if env:
        aday_yollar.append(Path(env) / "bot-durum.json")
    aday_yollar.append(Path.cwd() / "bot-durum.json")
    aday_yollar.append(BOT / "bot-durum.json")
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cikti", default=str(VARSAYILAN_CIKTI))
    ap.add_argument("--gmail-yok", action="store_true", help="Gmail'i okuma (deneme)")
    ap.add_argument("--taraf-yok", action="store_true", help="De Jure taraf çekimini atla")
    ap.add_argument("--kuru", action="store_true", help="Taraf önbelleğini diske yazma (deneme)")
    a = ap.parse_args()
    # Paket B madde 3: duraklatılmış bot çalışmadan kod 0 ile çıkar.
    cikti_yolu = Path(a.cikti)
    if bot_durum_duraklatildi_mi(BOT_ADI, [cikti_yolu.parent]):
        print("duraklatıldı")
        return 0
    try:
        veri = uret(a)
    except Exception as e:
        print(json.dumps({"name": "AJANDA BOTU", "status": "error", "error": f"{type(e).__name__}: {e}"}, ensure_ascii=False))
        return 2
    # Dosya şeması: surum, uretim, kayitlar, taraflar (uygulamayla kararlaştırıldı); özet ve hatalar günlüğe gider.
    # surum 1 kalır: eski uygulama bilinmeyen "taraflar" anahtarını yok sayar.
    atomik_yaz(Path(a.cikti), {"surum": veri["surum"], "uretim": veri["uretim"], "kayitlar": veri["kayitlar"],
                               "taraflar": veri["taraflar"], "kapsamDisi": veri["kapsamDisi"]})
    print(json.dumps({"name": "AJANDA BOTU", "status": "ok" if not veri["hatalar"] else "partial",
                      "cikti": a.cikti, "ozet": veri["ozet"], "hatalar": veri["hatalar"]}, ensure_ascii=False))
    return 0 if not veri["hatalar"] else 1


if __name__ == "__main__":
    sys.exit(main())
