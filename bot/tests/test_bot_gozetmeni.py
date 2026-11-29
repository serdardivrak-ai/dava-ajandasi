"""bot_gozetmeni.py için birim testleri (Adım Y5)."""

from __future__ import annotations

import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest import mock

BOT_DIZINI = Path(__file__).resolve().parents[1]
if str(BOT_DIZINI) not in sys.path:
    sys.path.insert(0, str(BOT_DIZINI))

import bot_gozetmeni as bg


class BotGozetmeniTestleri(unittest.TestCase):
    def setUp(self) -> None:
        self._gecici = tempfile.TemporaryDirectory()
        self.veri_klasoru = Path(self._gecici.name)

    def tearDown(self) -> None:
        self._gecici.cleanup()

    def _istek_yaz(self, dosya_adi: str, icerik: object) -> Path:
        yol = self.veri_klasoru / dosya_adi
        if isinstance(icerik, bytes):
            yol.write_bytes(icerik)
        elif isinstance(icerik, str):
            yol.write_text(icerik, encoding="utf-8")
        else:
            yol.write_text(json.dumps(icerik, ensure_ascii=False), encoding="utf-8")
        return yol

    def _durum_oku(self) -> dict:
        return json.loads((self.veri_klasoru / bg.BOT_DURUM_DOSYASI).read_text(encoding="utf-8"))

    def test_beyaz_liste_disi_bot_adi_reddedilir(self) -> None:
        cagrilar: list[tuple[str, str, list[str]]] = []

        def sahte_runner(bot_adi: str, eylem: str, komut: list[str]) -> bg.CalistirmaSonucu:
            cagrilar.append((bot_adi, eylem, komut))
            return bg.CalistirmaSonucu(ok=True)

        gozetmen = bg.BotGozetmeni(self.veri_klasoru, runner=sahte_runner)

        for indeks, kotu_bot in enumerate(
            ["rm -rf /", "bilinmeyen_bot", "ajanda_botu; whoami", "../gizli", 123]
        ):
            istek_yolu = self._istek_yaz(
                f"bot-istek-100{indeks}-kotu{indeks}.json",
                {"id": f"kotu-{indeks}", "botAdi": kotu_bot, "eylem": "simdi_calistir"},
            )
            sonuclar = gozetmen.bir_tur_calistir()
            self.assertEqual(len(sonuclar), 1)
            self.assertFalse(sonuclar[0]["ok"])
            self.assertIn("izin verilmeyen bot adı", sonuclar[0]["mesaj"].lower())
            self.assertFalse(istek_yolu.exists())

        self.assertEqual(cagrilar, [])
        durum = self._durum_oku()
        self.assertEqual(len(durum["sonIstekSonuclari"]), 5)
        self.assertTrue(all(not s["ok"] for s in durum["sonIstekSonuclari"]))

    def test_beyaz_liste_disi_eylem_reddedilir(self) -> None:
        cagrilar: list[tuple[str, str, list[str]]] = []

        def sahte_runner(bot_adi: str, eylem: str, komut: list[str]) -> bg.CalistirmaSonucu:
            cagrilar.append((bot_adi, eylem, komut))
            return bg.CalistirmaSonucu(ok=True)

        gozetmen = bg.BotGozetmeni(self.veri_klasoru, runner=sahte_runner)

        for indeks, kotu_eylem in enumerate(
            ["shell_calistir", "sil", "simdi_calistir && id", ""]
        ):
            istek_yolu = self._istek_yaz(
                f"bot-istek-200{indeks}-eylem{indeks}.json",
                {"id": f"eylem-{indeks}", "botAdi": "ajanda_botu", "eylem": kotu_eylem},
            )
            sonuclar = gozetmen.bir_tur_calistir()
            self.assertEqual(len(sonuclar), 1)
            self.assertFalse(sonuclar[0]["ok"])
            self.assertIn("izin verilmeyen eylem", sonuclar[0]["mesaj"].lower())
            self.assertFalse(istek_yolu.exists())

        self.assertEqual(cagrilar, [])

    def test_ek_kabuk_parametresi_ve_enjeksiyon_alani_reddedilir(self) -> None:
        cagrilar: list[tuple[str, str, list[str]]] = []

        def sahte_runner(bot_adi: str, eylem: str, komut: list[str]) -> bg.CalistirmaSonucu:
            cagrilar.append((bot_adi, eylem, komut))
            return bg.CalistirmaSonucu(ok=True)

        gozetmen = bg.BotGozetmeni(self.veri_klasoru, runner=sahte_runner)
        istek_yolu = self._istek_yaz(
            "bot-istek-3001-enj.json",
            {
                "id": "enj-1",
                "botAdi": "ajanda_botu",
                "eylem": "simdi_calistir",
                "args": ["--exec", "rm -rf /"],
                "shell": True,
            },
        )

        sonuclar = gozetmen.bir_tur_calistir()
        self.assertEqual(len(sonuclar), 1)
        self.assertFalse(sonuclar[0]["ok"])
        self.assertIn("ek alan/parametre", sonuclar[0]["mesaj"].lower())
        self.assertEqual(cagrilar, [])
        self.assertFalse(istek_yolu.exists())

    def test_varsayilan_runner_shell_false_ve_sabit_arguman_kullanir(self) -> None:
        sahte_proc = mock.MagicMock()
        sahte_proc.returncode = 0
        sahte_proc.stdout = "Tarama tamamlandı: 3 kayıt güncellendi\n"
        sahte_proc.stderr = ""

        with mock.patch("bot_gozetmeni.subprocess.run", return_value=sahte_proc) as mock_run:
            komut = bg.sabit_komut_olustur(
                "ajanda_botu", "tam_tarama", Path("/opt/botlar"), self.veri_klasoru
            )
            sonuc = bg.varsayilan_runner("ajanda_botu", "tam_tarama", komut, zaman_asimi=45)

        self.assertTrue(sonuc.ok)
        self.assertIn("3 kayıt güncellendi", sonuc.ozet)
        mock_run.assert_called_once()
        _, kwargs = mock_run.call_args
        self.assertIs(kwargs["shell"], False)
        self.assertEqual(kwargs["timeout"], 45)
        self.assertEqual(
            mock_run.call_args.args[0],
            [sys.executable, "/opt/botlar/ajanda_botu.py", "--once", "--tam-tarama"],
        )

    def test_simdi_calistir_tam_tarama_sayaclar_mutex_ve_atomik_yazim(self) -> None:
        gozlenen_mutexler: list[str] = []
        calisan_komutlar: list[tuple[str, str, list[str]]] = []

        def sahte_runner(bot_adi: str, eylem: str, komut: list[str]) -> bg.CalistirmaSonucu:
            # Çalışma anında bot-durum.json içinde mutexDurum == "mesgul" olmalı
            anlik_durum = self._durum_oku()
            gozlenen_mutexler.append(anlik_durum["mutexDurum"])
            self.assertEqual(anlik_durum["botlar"][bot_adi]["durum"], "calisiyor")
            calisan_komutlar.append((bot_adi, eylem, komut))

            if bot_adi == "ajanda_botu" and eylem == "simdi_calistir":
                return bg.CalistirmaSonucu(
                    ok=True, ozet="2 yeni tebligat işlendi.", dejure_oturum="acik"
                )
            if bot_adi == "taraf_gorevi" and eylem == "tam_tarama":
                return bg.CalistirmaSonucu(
                    ok=False, hata="De Jure oturumu kapalı.", dejure_oturum="kapali"
                )
            return bg.CalistirmaSonucu(ok=True, ozet="Ses notu işlendi.")

        gozetmen = bg.BotGozetmeni(self.veri_klasoru, runner=sahte_runner)

        f1 = self._istek_yaz(
            "bot-istek-1001-a.json",
            {"id": "req-1", "botAdi": "ajanda_botu", "eylem": "simdi_calistir"},
        )
        f2 = self._istek_yaz(
            "bot-istek-1002-b.json",
            {"id": "req-2", "botAdi": "taraf_gorevi", "eylem": "tam_tarama"},
        )
        f3 = self._istek_yaz(
            "bot-istek-1003-c.json",
            {"id": "req-3", "botAdi": "ses_notu_botu", "eylem": "simdi_calistir"},
        )

        sonuclar = gozetmen.bir_tur_calistir()
        self.assertEqual(len(sonuclar), 3)
        self.assertEqual(gozlenen_mutexler, ["mesgul", "mesgul", "mesgul"])
        self.assertFalse(f1.exists())
        self.assertFalse(f2.exists())
        self.assertFalse(f3.exists())
        # Atomik yazım sonrası artık .tmp dosyası kalmamalı
        self.assertFalse((self.veri_klasoru / f"{bg.BOT_DURUM_DOSYASI}.tmp").exists())

        durum = self._durum_oku()
        self.assertEqual(durum["surum"], 1)
        self.assertEqual(durum["gozetmenDurum"], "calisiyor")
        self.assertEqual(durum["mutexDurum"], "serbest")
        self.assertEqual(durum["dejureOturum"], "kapali")

        ajanda = durum["botlar"]["ajanda_botu"]
        self.assertEqual(ajanda["ad"], "Ajanda Botu")
        self.assertEqual(ajanda["durum"], "beklemede")
        self.assertEqual(ajanda["basariSayisi"], 1)
        self.assertEqual(ajanda["hataSayisi"], 0)
        self.assertIsNotNone(ajanda["sonCalisma"])
        self.assertIsNotNone(ajanda["sonBasarili"])
        self.assertEqual(ajanda["sonOzet"], "2 yeni tebligat işlendi.")
        self.assertEqual(ajanda["sonHata"], "")

        taraf = durum["botlar"]["taraf_gorevi"]
        self.assertEqual(taraf["durum"], "dejure_kapali")
        self.assertEqual(taraf["basariSayisi"], 0)
        self.assertEqual(taraf["hataSayisi"], 1)
        self.assertIsNotNone(taraf["sonCalisma"])
        self.assertIsNone(taraf["sonBasarili"])
        self.assertEqual(taraf["sonHata"], "De Jure oturumu kapalı.")

        ses = durum["botlar"]["ses_notu_botu"]
        self.assertEqual(ses["durum"], "beklemede")
        self.assertEqual(ses["basariSayisi"], 1)
        self.assertIn("--veri-klasoru", calisan_komutlar[2][2])

    def test_duraklat_devam_et_ve_kalicilik(self) -> None:
        cagrilar: list[tuple[str, str]] = []

        def sahte_runner(bot_adi: str, eylem: str, komut: list[str]) -> bg.CalistirmaSonucu:
            cagrilar.append((bot_adi, eylem))
            return bg.CalistirmaSonucu(ok=True, ozet="Çalıştı")

        gozetmen1 = bg.BotGozetmeni(self.veri_klasoru, runner=sahte_runner)
        self._istek_yaz(
            "bot-istek-4001-dur.json",
            {"id": "d-1", "botAdi": "ajanda_botu", "eylem": "duraklat"},
        )
        sonuc_dur = gozetmen1.bir_tur_calistir()
        self.assertTrue(sonuc_dur[0]["ok"])

        # Yeni gözetmen örneği diskteki bot-durum.json'dan duraklatildi bilgisini korumalı
        gozetmen2 = bg.BotGozetmeni(self.veri_klasoru, runner=sahte_runner)
        self.assertTrue(gozetmen2.durum["botlar"]["ajanda_botu"]["duraklatildi"])
        self.assertEqual(gozetmen2.durum["botlar"]["ajanda_botu"]["durum"], "duraklatildi")

        # Duraklatılmış bot için simdi_calistir gelirse çalıştırılmamalı
        self._istek_yaz(
            "bot-istek-4002-calis.json",
            {"id": "d-2", "botAdi": "ajanda_botu", "eylem": "simdi_calistir"},
        )
        sonuc_engelli = gozetmen2.bir_tur_calistir()
        self.assertFalse(sonuc_engelli[0]["ok"])
        self.assertIn("duraklatılmış", sonuc_engelli[0]["mesaj"].lower())
        self.assertEqual(cagrilar, [])

        # devam_et sonrası tekrar çalışabilmeli
        self._istek_yaz(
            "bot-istek-4003-devam.json",
            {"id": "d-3", "botAdi": "ajanda_botu", "eylem": "devam_et"},
        )
        self._istek_yaz(
            "bot-istek-4004-calis2.json",
            {"id": "d-4", "botAdi": "ajanda_botu", "eylem": "simdi_calistir"},
        )
        sonuclar = gozetmen2.bir_tur_calistir()
        self.assertEqual([s["ok"] for s in sonuclar], [True, True])
        self.assertEqual(cagrilar, [("ajanda_botu", "simdi_calistir")])
        durum = self._durum_oku()
        self.assertFalse(durum["botlar"]["ajanda_botu"]["duraklatildi"])
        self.assertEqual(durum["botlar"]["ajanda_botu"]["durum"], "beklemede")
        self.assertEqual(durum["botlar"]["ajanda_botu"]["basariSayisi"], 1)

    def test_bozuk_istek_dosyasinda_cokmez_hata_kaydeder_ve_siler(self) -> None:
        gozetmen = bg.BotGozetmeni(
            self.veri_klasoru,
            runner=lambda b, e, k: bg.CalistirmaSonucu(ok=True),
        )
        bozuk_json = self._istek_yaz("bot-istek-5001-bozuk.json", "{gecersiz_json")
        liste_json = self._istek_yaz("bot-istek-5002-liste.json", ["yanlis", "tip"])
        bozuk_utf8 = self._istek_yaz("bot-istek-5003-byte.json", b"\xff\xfe\x00")

        sonuclar = gozetmen.bir_tur_calistir()
        self.assertEqual(len(sonuclar), 3)
        self.assertTrue(all(not s["ok"] for s in sonuclar))

        # Sonsuz döngü olmaması için tüm bozuk dosyalar temizlenmiş olmalı
        self.assertFalse(bozuk_json.exists())
        self.assertFalse(liste_json.exists())
        self.assertFalse(bozuk_utf8.exists())

        # İkinci turda hiçbir artık işlenmemeli
        self.assertEqual(gozetmen.bir_tur_calistir(), [])

        durum = self._durum_oku()
        self.assertEqual(len(durum["sonIstekSonuclari"]), 3)
        self.assertIn("bozuk istek dosyası", durum["sonIstekSonuclari"][0]["mesaj"].lower())

    def test_once_ve_watch_kipleri(self) -> None:
        args_once = bg.arguman_ayristir(["--veri-klasoru", str(self.veri_klasoru), "--once"])
        self.assertTrue(args_once.once)
        self.assertFalse(args_once.watch)

        args_watch = bg.arguman_ayristir(
            ["--veri-klasoru", str(self.veri_klasoru), "--watch", "--interval", "3"]
        )
        self.assertTrue(args_watch.watch)
        self.assertEqual(args_watch.interval, 3.0)

        gozetmen = bg.BotGozetmeni(
            self.veri_klasoru,
            runner=lambda b, e, k: bg.CalistirmaSonucu(ok=True, ozet="OK"),
        )
        dur = threading.Event()
        tur_sayisi = gozetmen.izle(aralik=0.05, max_tur=2, dur_olayi=dur)
        self.assertEqual(tur_sayisi, 2)
        self.assertTrue((self.veri_klasoru / bg.BOT_DURUM_DOSYASI).exists())


if __name__ == "__main__":
    unittest.main()
