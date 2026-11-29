#!/usr/bin/env python3
"""Dava Ajandası — PC tarafı güvenli Bot Gözetmeni (Adım Y5).

Ajanda verisi klasöründeki ``bot-istek-*.json`` dosyalarını yalnızca sıkı
beyaz listedeki bot adları ve eylemlerle işler, ``bot-durum.json`` dosyasını
atomik olarak güncel tutar.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import time
from typing import Any, Callable, Mapping, Optional, Sequence


SURUM = 1

# Paket B tek şema: {surum:1,id,bot,eylem,kaynak,olusturma}. `taraf_gorevi`
# gerçek karşılığı olmadığı için kaldırıldı. `tam_tarama` eylemi kaldırıldı.
IZINLI_BOTLAR: dict[str, str] = {
    "ajanda_botu": "Ajanda Botu",
    "ses_notu_botu": "Ses Notu Botu",
}

IZINLI_EYLEMLER: frozenset[str] = frozenset(
    {
        "simdi_calistir",
        "duraklat",
        "devam_et",
    }
)

# İstek JSON dosyasında izin verilen üst düzey alanlar (tek şema).
# `botAdi` ve `ts` eski (legacy) alan adları olarak kabul edilir; tek şema
# alanları `bot` ve `olusturma`. Bunun dışındaki her alan (örn. args, cmd,
# shell, parametre) enjeksiyon riski nedeniyle reddedilir.
IZINLI_ISTEK_ALANLARI: frozenset[str] = frozenset(
    {
        "surum",
        "id",
        "bot",
        "eylem",
        "kaynak",
        "olusturma",
        # eski alan adları (legacy): kabul edilir, bilinmeyen sayılmaz
        "botAdi",
        "ts",
    }
)

# `surum` alanı verilmişse kabul edilen tek değer.
DESTEKLENEN_SURUM = 1

IZINLI_DEJURE_DURUMLARI: frozenset[str] = frozenset(
    {"acik", "kapali", "bilinmiyor"}
)

BOT_DURUM_DOSYASI = "bot-durum.json"
BOT_ISTEK_DESENI = "bot-istek-*.json"

# Paket B madde 8: gözetmen ilk kurulduğunda klasörde biriken istekler art
# arda çalıştırılmaz. İstek damgası (`olusturma` / legacy `ts`) ve dosyanın
# klasöre düşüş zamanı birlikte 2 saatten eskiyse istek atlanır; gecikmeli
# senkron nedeniyle eski damgalı ama yeni düşen dosyalar normal işlenir.
ISTEK_YAS_SINIRI = timedelta(hours=2)
ESKI_ISTEK_MESAJI = "İstek 2 saatten eski olduğu için atlandı"


def _simdi_iso() -> str:
    """UTC ISO-8601 zaman damgası üretir."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _zaman_damgasi_oku(deger: Any) -> Optional[datetime]:
    """ISO-8601 zaman damgasını UTC ``datetime`` olarak okur; geçersizse None döndürür."""
    if not isinstance(deger, str) or not deger.strip():
        return None
    metin = deger.strip()
    if metin.endswith("Z"):
        metin = metin[:-1] + "+00:00"
    try:
        zaman = datetime.fromisoformat(metin)
    except ValueError:
        return None
    if zaman.tzinfo is None:
        zaman = zaman.replace(tzinfo=timezone.utc)
    return zaman.astimezone(timezone.utc)


def _istek_olusturma_zamani(istek: Mapping[str, Any]) -> Optional[datetime]:
    """Tek şema ``olusturma`` alanını, yoksa legacy ``ts`` alanını okur."""
    ham = istek.get("olusturma")
    if ham is None:
        ham = istek.get("ts")
    return _zaman_damgasi_oku(ham)


@dataclass(frozen=True)
class CalistirmaSonucu:
    """Bir bot çalıştırma girişiminin yapılandırılmış sonucu."""

    ok: bool
    ozet: str = ""
    hata: str = ""
    cikis_kodu: int = 0
    dejure_oturum: Optional[str] = None


RunnerTipi = Callable[[str, str, list[str]], CalistirmaSonucu | Mapping[str, Any]]


def _varsayilan_bot_kaydi(bot_adi: str) -> dict[str, Any]:
    return {
        "ad": IZINLI_BOTLAR[bot_adi],
        "durum": "beklemede",
        "duraklatildi": False,
        "sonCalisma": None,
        "sonBasarili": None,
        "basariSayisi": 0,
        "hataSayisi": 0,
        "sonOzet": "",
        "sonHata": "",
    }


def varsayilan_durum_olustur() -> dict[str, Any]:
    """Şemaya uygun başlangıç ``bot-durum.json`` sözlüğünü döndürür."""
    return {
        "surum": SURUM,
        "guncelleme": _simdi_iso(),
        "gozetmenDurum": "calisiyor",
        "mutexDurum": "serbest",
        "dejureOturum": "bilinmiyor",
        "botlar": {
            bot_adi: _varsayilan_bot_kaydi(bot_adi) for bot_adi in IZINLI_BOTLAR
        },
        "sonIstekSonuclari": [],
    }


def atomik_json_yaz(hedef_yol: Path, veri: Mapping[str, Any]) -> None:
    """JSON verisini ``.tmp`` -> ``os.replace`` ile atomik olarak yazar."""
    hedef_yol.parent.mkdir(parents=True, exist_ok=True)
    gecici_yol = hedef_yol.with_name(f"{hedef_yol.name}.tmp")
    icerik = json.dumps(veri, ensure_ascii=False, indent=2) + "\n"
    with open(gecici_yol, "w", encoding="utf-8") as dosya:
        dosya.write(icerik)
        dosya.flush()
        os.fsync(dosya.fileno())
    os.replace(gecici_yol, hedef_yol)


def sabit_komut_olustur(
    bot_adi: str,
    eylem: str,
    bot_dizini: Path,
    veri_klasoru: Path,
) -> list[str]:
    """Yalnızca beyaz listedeki bot ve eylem için sabit argüman listesi üretir.

    Kullanıcı veya istek dosyasından gelen hiçbir metin komut argümanı olarak
    eklenmez.
    """
    if bot_adi not in IZINLI_BOTLAR:
        raise ValueError(f"İzin verilmeyen bot adı: {bot_adi!r}")
    if eylem not in {"simdi_calistir"}:
        raise ValueError(f"Çalıştırılabilir olmayan eylem: {eylem!r}")

    py = sys.executable
    if bot_adi == "ajanda_botu":
        # Paket B madde 2: `ajanda_botu` "Şimdi çalıştır" =
        # `bot/run_ajanda_botu.ps1`'in kurduğu aynı komut:
        #   <python> -I ajanda_botu.py [--cikti <hedef>]
        # ps1 yalnızca --cikti geçirir (Gmail/taraf çekme atlanmaz; `--kuru`
        # kullanılmaz). Çıktı `otomatik-sureler.json` için veri klasörüne yazılır.
        betik = str(bot_dizini / "ajanda_botu.py")
        cikti = str(Path(veri_klasoru) / "otomatik-sureler.json")
        return [py, "-I", betik, "--cikti", cikti]

    if bot_adi == "ses_notu_botu":
        # Yalnızca var olan bayraklar; `--provider` verilmez (varsayılan
        # `faster-whisper` kalır; `openai` seçeneğine dokunulmaz).
        betik = str(bot_dizini / "ses_notu_botu.py")
        return [py, betik, "--veri-klasoru", str(veri_klasoru)]

    raise ValueError(f"Desteklenmeyen bot adı: {bot_adi!r}")


def _dejure_durum_cikar(metin: str) -> Optional[str]:
    kucuk = metin.lower()
    if "dejure_kapali" in kucuk or "de jure oturum kapalı" in kucuk or "dejure kapali" in kucuk:
        return "kapali"
    if "dejure_acik" in kucuk or "de jure oturum açık" in kucuk or "dejure acik" in kucuk:
        return "acik"
    return None


def varsayilan_runner(
    bot_adi: str,
    eylem: str,
    komut: list[str],
    zaman_asimi: int = 300,
) -> CalistirmaSonucu:
    """Alt süreci kesinlikle ``shell=False`` ve sabit argümanlarla çalıştırır."""
    if bot_adi not in IZINLI_BOTLAR or eylem not in {"simdi_calistir"}:
        return CalistirmaSonucu(
            ok=False,
            hata="Beyaz liste doğrulaması başarısız.",
            cikis_kodu=126,
        )
    try:
        sonuc = subprocess.run(
            komut,
            shell=False,
            capture_output=True,
            text=True,
            timeout=zaman_asimi,
            check=False,
        )
    except FileNotFoundError as exc:
        return CalistirmaSonucu(
            ok=False,
            hata=f"Bot betiği bulunamadı: {exc}",
            cikis_kodu=127,
        )
    except subprocess.TimeoutExpired:
        return CalistirmaSonucu(
            ok=False,
            hata=f"Bot zaman aşımına uğradı ({zaman_asimi} sn).",
            cikis_kodu=124,
        )
    except OSError as exc:
        return CalistirmaSonucu(
            ok=False,
            hata=f"İşletim sistemi hatası: {exc}",
            cikis_kodu=1,
        )

    stdout = (sonuc.stdout or "").strip()
    stderr = (sonuc.stderr or "").strip()
    birlesik = f"{stdout}\n{stderr}".strip()
    dejure = _dejure_durum_cikar(birlesik)

    if sonuc.returncode == 0:
        ozet = stdout.splitlines()[-1] if stdout else f"{IZINLI_BOTLAR[bot_adi]} tamamlandı."
        return CalistirmaSonucu(
            ok=True,
            ozet=ozet[:300],
            hata="",
            cikis_kodu=0,
            dejure_oturum=dejure,
        )

    hata_mesaji = stderr.splitlines()[-1] if stderr else (stdout.splitlines()[-1] if stdout else f"Çıkış kodu: {sonuc.returncode}")
    return CalistirmaSonucu(
        ok=False,
        ozet="",
        hata=hata_mesaji[:300],
        cikis_kodu=sonuc.returncode,
        dejure_oturum=dejure,
    )


def _sonucu_normallestir(ham: CalistirmaSonucu | Mapping[str, Any]) -> CalistirmaSonucu:
    if isinstance(ham, CalistirmaSonucu):
        return ham
    if isinstance(ham, Mapping):
        return CalistirmaSonucu(
            ok=bool(ham.get("ok", False)),
            ozet=str(ham.get("ozet", "") or ""),
            hata=str(ham.get("hata", "") or ""),
            cikis_kodu=int(ham.get("cikis_kodu", 0 if ham.get("ok") else 1)),
            dejure_oturum=ham.get("dejure_oturum"),
        )
    return CalistirmaSonucu(ok=False, hata="Runner geçersiz sonuç döndürdü.", cikis_kodu=1)


class BotGozetmeni:
    """Bot kontrol isteklerini güvenli biçimde işleyen ve durum dosyasını yöneten gözetmen."""

    def __init__(
        self,
        veri_klasoru: Path | str,
        runner: Optional[RunnerTipi] = None,
        bot_dizini: Optional[Path | str] = None,
        komut_zaman_asimi: int = 300,
        max_sonuc_sayisi: int = 20,
    ) -> None:
        self.veri_klasoru = Path(veri_klasoru)
        self.veri_klasoru.mkdir(parents=True, exist_ok=True)
        self.bot_dizini = (
            Path(bot_dizini)
            if bot_dizini is not None
            else Path(__file__).resolve().parent
        )
        self.durum_dosyasi = self.veri_klasoru / BOT_DURUM_DOSYASI
        self.komut_zaman_asimi = max(1, int(komut_zaman_asimi))
        self.max_sonuc_sayisi = max(1, int(max_sonuc_sayisi))
        self._runner: RunnerTipi = (
            runner
            if runner is not None
            else (
                lambda b, e, k: varsayilan_runner(
                    b, e, k, zaman_asimi=self.komut_zaman_asimi
                )
            )
        )
        self._kilit = threading.Lock()
        self._calisan_botlar: set[str] = set()
        self.durum = self._durumu_yukle()

    def _durumu_yukle(self) -> dict[str, Any]:
        temel = varsayilan_durum_olustur()
        if not self.durum_dosyasi.exists():
            return temel

        try:
            with open(self.durum_dosyasi, "r", encoding="utf-8") as dosya:
                okunan = json.load(dosya)
        except (OSError, json.JSONDecodeError):
            return temel

        if not isinstance(okunan, dict):
            return temel

        dejure = okunan.get("dejureOturum")
        if dejure in IZINLI_DEJURE_DURUMLARI:
            temel["dejureOturum"] = dejure

        okunan_botlar = okunan.get("botlar")
        if isinstance(okunan_botlar, dict):
            for bot_adi in IZINLI_BOTLAR:
                kayit = okunan_botlar.get(bot_adi)
                if not isinstance(kayit, dict):
                    continue
                hedef = temel["botlar"][bot_adi]
                duraklatildi = bool(kayit.get("duraklatildi", False))
                hedef["duraklatildi"] = duraklatildi
                if duraklatildi:
                    hedef["durum"] = "duraklatildi"
                elif kayit.get("durum") in {
                    "beklemede",
                    "calisiyor",
                    "duraklatildi",
                    "hata",
                    "dejure_kapali",
                }:
                    hedef["durum"] = (
                        "beklemede"
                        if kayit.get("durum") == "calisiyor"
                        else kayit["durum"]
                    )
                hedef["sonCalisma"] = kayit.get("sonCalisma")
                hedef["sonBasarili"] = kayit.get("sonBasarili")
                hedef["basariSayisi"] = max(0, int(kayit.get("basariSayisi", 0) or 0))
                hedef["hataSayisi"] = max(0, int(kayit.get("hataSayisi", 0) or 0))
                hedef["sonOzet"] = str(kayit.get("sonOzet", "") or "")
                hedef["sonHata"] = str(kayit.get("sonHata", "") or "")

        sonuclar = okunan.get("sonIstekSonuclari")
        if isinstance(sonuclar, list):
            gecerli = [s for s in sonuclar if isinstance(s, dict)]
            temel["sonIstekSonuclari"] = gecerli[-self.max_sonuc_sayisi :]

        return temel

    def durumu_kaydet(self) -> None:
        self.durum["surum"] = SURUM
        # Paket B madde 5: `guncelleme` (ISO) — uygulama bu alanı okur.
        self.durum["guncelleme"] = _simdi_iso()
        atomik_json_yaz(self.durum_dosyasi, self.durum)

    def _ajanda_gercek_son_calisma(self) -> Optional[str]:
        """`otomatik-sureler.json` `uretim` alanından ajanda botunun gerçek son çalışmasını okur."""
        yol = self.veri_klasoru / "otomatik-sureler.json"
        try:
            with open(yol, "r", encoding="utf-8") as dosya:
                veri = json.load(dosya)
        except (OSError, json.JSONDecodeError, UnicodeDecodeError):
            return None
        if not isinstance(veri, dict):
            return None
        uretim = veri.get("uretim")
        if isinstance(uretim, str) and uretim.strip():
            return uretim.strip()
        return None

    def _istek_sonucu_ekle(
        self,
        istek_id: str,
        bot_adi: str,
        eylem: str,
        ok: bool,
        mesaj: str,
    ) -> dict[str, Any]:
        kayit = {
            "id": str(istek_id),
            "bot": str(bot_adi),
            "eylem": str(eylem),
            "ok": bool(ok),
            "mesaj": str(mesaj),
            "zaman": _simdi_iso(),
        }
        sonuclar: list[dict[str, Any]] = self.durum.setdefault("sonIstekSonuclari", [])
        sonuclar.append(kayit)
        if len(sonuclar) > self.max_sonuc_sayisi:
            del sonuclar[: len(sonuclar) - self.max_sonuc_sayisi]
        return kayit

    def istek_dogrula(self, istek: Any) -> tuple[bool, str]:
        """İstek nesnesini beyaz listeler ve ek parametre yasağı açısından doğrular."""
        if not isinstance(istek, dict):
            return False, "İstek JSON bir nesne olmalıdır."

        ekstra_alanlar = sorted(set(istek.keys()) - IZINLI_ISTEK_ALANLARI)
        if ekstra_alanlar:
            return (
                False,
                f"Reddedildi: izin verilmeyen ek alan/parametre tespit edildi ({', '.join(ekstra_alanlar)}).",
            )

        # `surum` verilmişse yalnız desteklenen sürüm kabul edilir.
        if "surum" in istek and istek.get("surum") != DESTEKLENEN_SURUM:
            return False, f"Reddedildi: desteklenmeyen surum ({istek.get('surum')!r})."

        # Tek şema `bot`; eski `botAdi` alanı da kabul edilir.
        bot_adi = istek.get("bot")
        if bot_adi is None:
            bot_adi = istek.get("botAdi")
        if not isinstance(bot_adi, str) or bot_adi not in IZINLI_BOTLAR:
            return False, f"Reddedildi: izin verilmeyen bot adı ({bot_adi!r})."

        eylem = istek.get("eylem")
        if not isinstance(eylem, str) or eylem not in IZINLI_EYLEMLER:
            return False, f"Reddedildi: izin verilmeyen eylem ({eylem!r})."

        return True, ""

    @staticmethod
    def _istek_bot_adi(istek: Mapping[str, Any]) -> str:
        """İstekten bot adını okur (tek şema `bot`; eski `botAdi` kabul)."""
        ham = istek.get("bot")
        if ham is None:
            ham = istek.get("botAdi")
        return str(ham or "")

    def istegi_uygula(self, istek: Any, varsayilan_id: str = "") -> dict[str, Any]:
        """Doğrulanmış tek bir bot kontrol isteğini uygular ve durumu kaydeder."""
        with self._kilit:
            istek_id = (
                str(istek.get("id"))
                if isinstance(istek, dict) and istek.get("id")
                else (varsayilan_id or f"istek-{int(time.time() * 1000)}")
            )
            ham_bot = self._istek_bot_adi(istek) if isinstance(istek, Mapping) else ""
            ham_eylem = (
                str(istek.get("eylem", ""))
                if isinstance(istek, dict) and istek.get("eylem") is not None
                else ""
            )

            gecerli, hata_mesaji = self.istek_dogrula(istek)
            if not gecerli:
                sonuc = self._istek_sonucu_ekle(
                    istek_id, ham_bot, ham_eylem, False, hata_mesaji
                )
                self.durumu_kaydet()
                return sonuc

            bot_adi = self._istek_bot_adi(istek)
            eylem = istek["eylem"]
            bot_kaydi = self.durum["botlar"][bot_adi]

            if eylem == "duraklat":
                bot_kaydi["duraklatildi"] = True
                bot_kaydi["durum"] = "duraklatildi"
                bot_kaydi["sonOzet"] = "Kullanıcı emriyle duraklatıldı."
                sonuc = self._istek_sonucu_ekle(
                    istek_id,
                    bot_adi,
                    eylem,
                    True,
                    f"{bot_kaydi['ad']} duraklatıldı.",
                )
                self.durumu_kaydet()
                return sonuc

            if eylem == "devam_et":
                bot_kaydi["duraklatildi"] = False
                bot_kaydi["durum"] = "beklemede"
                bot_kaydi["sonOzet"] = "Yeniden etkinleştirildi."
                sonuc = self._istek_sonucu_ekle(
                    istek_id,
                    bot_adi,
                    eylem,
                    True,
                    f"{bot_kaydi['ad']} yeniden etkinleştirildi.",
                )
                self.durumu_kaydet()
                return sonuc

            # simdi_calistir
            if bot_kaydi.get("duraklatildi"):
                bot_kaydi["durum"] = "duraklatildi"
                sonuc = self._istek_sonucu_ekle(
                    istek_id,
                    bot_adi,
                    eylem,
                    False,
                    f"{bot_kaydi['ad']} duraklatılmış durumda; çalıştırmak için önce 'devam_et' gönderin.",
                )
                self.durumu_kaydet()
                return sonuc

            # Paket B madde 4: Aynı bot zaten çalışıyorsa ikinci kez başlatma;
            # isteği "zaten çalışıyor" sonucuyla kapat. Gözetmen mevcut ortak
            # kilidi (Global\ADA-HUKUK-DEJURE-PIPELINE-LOCK) aşmaz ve ikinci
            # kilit almaz; kilit yalnızca bot tarafında alınır.
            if bot_adi in self._calisan_botlar or bot_kaydi.get("durum") == "calisiyor":
                sonuc = self._istek_sonucu_ekle(
                    istek_id,
                    bot_adi,
                    eylem,
                    False,
                    f"{bot_kaydi['ad']} zaten çalışıyor.",
                )
                self.durumu_kaydet()
                return sonuc

            komut = sabit_komut_olustur(
                bot_adi, eylem, self.bot_dizini, self.veri_klasoru
            )

            self._calisan_botlar.add(bot_adi)
            self.durum["mutexDurum"] = "mesgul"
            bot_kaydi["durum"] = "calisiyor"
            self.durumu_kaydet()

            calisma_zamani = _simdi_iso()
            try:
                ham_sonuc = self._runner(bot_adi, eylem, komut)
                calisma = _sonucu_normallestir(ham_sonuc)
            except Exception as exc:  # pragma: no cover - savunmacı yakalama
                calisma = CalistirmaSonucu(
                    ok=False,
                    hata=f"Çalıştırıcı hatası: {exc}",
                    cikis_kodu=1,
                )
            finally:
                self.durum["mutexDurum"] = "serbest"
                self._calisan_botlar.discard(bot_adi)

            bot_kaydi["sonCalisma"] = calisma_zamani
            if bot_adi == "ajanda_botu":
                # Paket B madde 5: Ajanda botunun gerçek son çalışması
                # `otomatik-sureler.json` `uretim` alanından okunur; gözetmen
                # dışında çalışan zamanlanmış görev de görünsün.
                gercek = self._ajanda_gercek_son_calisma()
                if gercek:
                    bot_kaydi["sonCalisma"] = gercek
            if calisma.dejure_oturum in IZINLI_DEJURE_DURUMLARI:
                self.durum["dejureOturum"] = calisma.dejure_oturum

            if calisma.ok:
                bot_kaydi["basariSayisi"] += 1
                bot_kaydi["sonBasarili"] = calisma_zamani
                bot_kaydi["sonOzet"] = calisma.ozet or f"{bot_kaydi['ad']} başarıyla çalıştı."
                bot_kaydi["sonHata"] = ""
                bot_kaydi["durum"] = (
                    "dejure_kapali"
                    if calisma.dejure_oturum == "kapali"
                    else "beklemede"
                )
                sonuc = self._istek_sonucu_ekle(
                    istek_id,
                    bot_adi,
                    eylem,
                    True,
                    bot_kaydi["sonOzet"],
                )
            else:
                bot_kaydi["hataSayisi"] += 1
                bot_kaydi["sonHata"] = calisma.hata or "Bilinmeyen çalıştırma hatası."
                bot_kaydi["durum"] = (
                    "dejure_kapali"
                    if calisma.dejure_oturum == "kapali"
                    else "hata"
                )
                sonuc = self._istek_sonucu_ekle(
                    istek_id,
                    bot_adi,
                    eylem,
                    False,
                    bot_kaydi["sonHata"],
                )

            self.durumu_kaydet()
            return sonuc

    @staticmethod
    def _biriken_eski_istek_mi(
        istek: Mapping[str, Any], dosya_yolu: Path, simdi: Optional[datetime] = None
    ) -> bool:
        """Madde 8: klasörde 2 saatten fazla bekleyen çalıştırma isteklerini bulur.

        ``duraklat`` / ``devam_et`` yalnızca durum değiştirdiği için eski
        olsa da normal uygulanır. Zaman damgası okunamayan istekler de eski
        sayılmaz; mevcut doğrulama akışı bunlara uygulanır.
        """
        if istek.get("eylem") not in {"simdi_calistir"}:
            return False

        olusturma = _istek_olusturma_zamani(istek)
        if olusturma is None:
            return False

        an = simdi if simdi is not None else datetime.now(timezone.utc)
        try:
            dosya_zamani = datetime.fromtimestamp(
                dosya_yolu.stat().st_mtime, tz=timezone.utc
            )
        except OSError:
            dosya_zamani = olusturma

        return (
            an - olusturma > ISTEK_YAS_SINIRI
            and an - dosya_zamani > ISTEK_YAS_SINIRI
        )

    def istek_dosyasini_isle(self, dosya_yolu: Path) -> dict[str, Any]:
        """Tek bir ``bot-istek-*.json`` dosyasını okur, işler ve güvenli biçimde siler."""
        varsayilan_id = dosya_yolu.stem
        try:
            icerik = dosya_yolu.read_text(encoding="utf-8")
            istek = json.loads(icerik)
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            with self._kilit:
                sonuc = self._istek_sonucu_ekle(
                    varsayilan_id,
                    "",
                    "",
                    False,
                    f"Bozuk istek dosyası ({dosya_yolu.name}): {exc}",
                )
                self.durumu_kaydet()
            try:
                dosya_yolu.unlink(missing_ok=True)
            except OSError:
                pass
            return sonuc

        if isinstance(istek, Mapping) and self._biriken_eski_istek_mi(
            istek, dosya_yolu
        ):
            istek_id = (
                str(istek.get("id"))
                if istek.get("id")
                else (varsayilan_id or f"istek-{int(time.time() * 1000)}")
            )
            with self._kilit:
                sonuc = self._istek_sonucu_ekle(
                    istek_id,
                    self._istek_bot_adi(istek),
                    str(istek.get("eylem", "") or ""),
                    False,
                    ESKI_ISTEK_MESAJI,
                )
                self.durumu_kaydet()
            try:
                dosya_yolu.unlink(missing_ok=True)
            except OSError:
                pass
            return sonuc

        try:
            return self.istegi_uygula(istek, varsayilan_id=varsayilan_id)
        finally:
            try:
                dosya_yolu.unlink(missing_ok=True)
            except OSError:
                pass

    def bir_tur_calistir(self) -> list[dict[str, Any]]:
        """Bekleyen tüm ``bot-istek-*.json`` dosyalarını işler ve ``bot-durum.json`` dosyasını günceller."""
        istek_dosyalari = sorted(self.veri_klasoru.glob(BOT_ISTEK_DESENI))
        sonuclar: list[dict[str, Any]] = []
        for dosya_yolu in istek_dosyalari:
            if not dosya_yolu.is_file():
                continue
            sonuclar.append(self.istek_dosyasini_isle(dosya_yolu))

        # Paket B madde 5: gözetmen her turda `bot-durum.json`'u yazar.
        with self._kilit:
            self.durumu_kaydet()

        return sonuclar

    def izle(
        self,
        aralik: float = 3.0,
        max_tur: Optional[int] = None,
        dur_olayi: Optional[threading.Event] = None,
    ) -> int:
        """Klasörü belirli aralıklarla izler (``--watch`` kipi)."""
        bekleme = max(0.05, float(aralik))
        tur = 0
        try:
            while True:
                self.bir_tur_calistir()
                tur += 1
                if max_tur is not None and tur >= max_tur:
                    break
                if dur_olayi is not None:
                    if dur_olayi.wait(bekleme):
                        break
                else:
                    time.sleep(bekleme)
        except KeyboardInterrupt:
            pass
        return tur


def arguman_ayristir(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Dava Ajandası PC tarafı güvenli Bot Gözetmeni"
    )
    parser.add_argument(
        "--veri-klasoru",
        default=os.environ.get("AJANDA_VERI_KLASORU", "."),
        help="Ajanda verisi klasörünün yolu (bot-durum.json ve bot-istek-*.json).",
    )
    kip = parser.add_mutually_exclusive_group()
    kip.add_argument(
        "--once",
        action="store_true",
        help="Bekleyen istekleri bir kez işleyip çıkar.",
    )
    kip.add_argument(
        "--watch",
        action="store_true",
        help="Klasörü sürekli izler.",
    )
    parser.add_argument(
        "--interval",
        type=float,
        default=3.0,
        help="--watch kipinde tarama aralığı (saniye, varsayılan: 3).",
    )
    parser.add_argument(
        "--timeout",
        type=int,
        default=300,
        help="Alt süreç zaman aşımı (saniye, varsayılan: 300).",
    )
    return parser.parse_args(argv)


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = arguman_ayristir(argv)
    gozetmen = BotGozetmeni(
        veri_klasoru=args.veri_klasoru,
        komut_zaman_asimi=args.timeout,
    )
    if args.watch:
        gozetmen.izle(aralik=args.interval)
    else:
        gozetmen.bir_tur_calistir()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
