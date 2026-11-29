"""Paket B (AJAN-2 İş 1) — tek şema, gerçek komutlar, duraklatma, durum dosyası.

Kabul: telefon + MCP örnek istekleri (uydurma, `bot/tests/fixtures/`) kabul
edilir, doğru komut listesi kurulur (runner taklit edilir, gerçek bot çalışmaz),
bilinmeyen alanlı istek reddedilir, işlenen her dosya silinir.
"""

from __future__ import annotations

import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest import mock
from pathlib import Path

BOT_DIZINI = Path(__file__).resolve().parents[1]
if str(BOT_DIZINI) not in sys.path:
    sys.path.insert(0, str(BOT_DIZINI))

import ajanda_botu  # noqa: E402
import bot_gozetmeni as bg  # noqa: E402
import ses_notu_botu  # noqa: E402

FIXTURES = Path(__file__).resolve().parent / "fixtures"

FAKE_AD = "Örnek Müvekkil"
FAKE_TCKN = "10000000146"  # uydurma


def _sahte_runner_ok(komut_kaydi: list):
    def runner(bot_adi, eylem, komut):
        komut_kaydi.append((bot_adi, eylem, list(komut)))
        return bg.CalistirmaSonucu(ok=True, ozet="Tamamlandı.")

    return runner


class TekSemaTestleri(unittest.TestCase):
    def test_izinli_alanlar(self) -> None:
        self.assertEqual(
            bg.IZINLI_ISTEK_ALANLARI,
            frozenset({"surum", "id", "bot", "eylem", "kaynak", "olusturma", "botAdi", "ts"}),
        )
        self.assertEqual(set(bg.IZINLI_BOTLAR), {"ajanda_botu", "ses_notu_botu"})
        self.assertEqual(bg.IZINLI_EYLEMLER, frozenset({"simdi_calistir", "duraklat", "devam_et"}))

    def test_telefon_ornegi_kabul_edilir_dosya_silinir_komut_kurulur(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            veri = Path(tmp)
            hedef = veri / "bot-istek-20261129062300-istek_ornek_telefon_001.json"
            hedef.write_text((FIXTURES / "istek-telefon.json").read_text(encoding="utf-8"), encoding="utf-8")
            komut_kaydi: list = []
            gozetmen = bg.BotGozetmeni(veri, runner=_sahte_runner_ok(komut_kaydi))
            sonuclar = gozetmen.bir_tur_calistir()

            self.assertEqual(len(sonuclar), 1)
            self.assertTrue(sonuclar[0]["ok"], sonuclar[0])
            self.assertFalse(hedef.exists(), "işlenen istek dosyası silinmeli")
            self.assertEqual(len(komut_kaydi), 1)
            bot_adi, eylem, komut = komut_kaydi[0]
            self.assertEqual((bot_adi, eylem), ("ajanda_botu", "simdi_calistir"))
            self.assertIn("ajanda_botu.py", " ".join(komut))
            self.assertIn("-I", komut)
            self.assertNotIn("--once", komut)
            self.assertNotIn("--tam-tarama", komut)
            self.assertNotIn("taraf_gorevi.py", " ".join(komut))

    def test_mcp_ornegi_kabul_edilir(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            veri = Path(tmp)
            hedef = veri / "bot-istek-20261129062300-bi_20261129062300_ornekmcp.json"
            hedef.write_text((FIXTURES / "istek-mcp.json").read_text(encoding="utf-8"), encoding="utf-8")
            komut_kaydi: list = []
            gozetmen = bg.BotGozetmeni(veri, runner=_sahte_runner_ok(komut_kaydi))
            sonuclar = gozetmen.bir_tur_calistir()

            self.assertTrue(sonuclar[0]["ok"], sonuclar[0])
            self.assertFalse(hedef.exists())
            komut = komut_kaydi[0][2]
            self.assertIn("ses_notu_botu.py", " ".join(komut))
            self.assertIn("--veri-klasoru", komut)
            self.assertNotIn("--provider", komut)
            self.assertNotIn("--once", komut)

    def test_legacy_botadi_ts_kabul_edilir(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            veri = Path(tmp)
            hedef = veri / "bot-istek-20261129062300-eski-istek-1.json"
            hedef.write_text((FIXTURES / "istek-legacy.json").read_text(encoding="utf-8"), encoding="utf-8")
            komut_kaydi: list = []
            gozetmen = bg.BotGozetmeni(veri, runner=_sahte_runner_ok(komut_kaydi))
            sonuclar = gozetmen.bir_tur_calistir()
            self.assertTrue(sonuclar[0]["ok"], sonuclar[0])
            self.assertEqual(komut_kaydi[0][0], "ajanda_botu")
            self.assertFalse(hedef.exists())

    def test_bilinmeyen_alan_reddedilir(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            veri = Path(tmp)
            hedef = veri / "bot-istek-20261129062300-istek-kotu-1.json"
            hedef.write_text((FIXTURES / "istek-bilinmeyen-alan.json").read_text(encoding="utf-8"), encoding="utf-8")
            komut_kaydi: list = []
            gozetmen = bg.BotGozetmeni(veri, runner=_sahte_runner_ok(komut_kaydi))
            sonuclar = gozetmen.bir_tur_calistir()
            self.assertFalse(sonuclar[0]["ok"])
            self.assertEqual(komut_kaydi, [], "reddedilen istek bot çalıştırmamalı")
            self.assertFalse(hedef.exists(), "reddedilen dosya da silinmeli")

    def test_taraf_gorevi_ve_tam_tarama_kaldirildi(self) -> None:
        gozetmen = bg.BotGozetmeni.__new__(bg.BotGozetmeni)
        ok, _ = gozetmen.istek_dogrula(
            {"surum": 1, "id": "x", "bot": "taraf_gorevi", "eylem": "simdi_calistir"}
        )
        self.assertFalse(ok)
        ok, _ = gozetmen.istek_dogrula(
            {"surum": 1, "id": "x", "bot": "ajanda_botu", "eylem": "tam_tarama"}
        )
        self.assertFalse(ok)
        with self.assertRaises(ValueError):
            bg.sabit_komut_olustur("taraf_gorevi", "simdi_calistir", BOT_DIZINI, Path("."))
        with self.assertRaises(ValueError):
            bg.sabit_komut_olustur("ajanda_botu", "tam_tarama", BOT_DIZINI, Path("."))


class GercekKomutTestleri(unittest.TestCase):
    def test_ajanda_komutu_run_ajanda_botu_ps1_ile_ayni(self) -> None:
        komut = bg.sabit_komut_olustur("ajanda_botu", "simdi_calistir", Path("/opt/bot"), Path("/veri"))
        self.assertEqual(komut[0], sys.executable)
        self.assertEqual(komut[1], "-I")
        self.assertIn("ajanda_botu.py", komut[2])
        self.assertEqual(komut[3], "--cikti")
        self.assertEqual(Path(komut[4]).name, "otomatik-sureler.json")
        self.assertNotIn("--once", komut)
        self.assertNotIn("--tam-tarama", komut)
        self.assertNotIn("--provider", komut)
        self.assertNotIn("--kuru", komut)
        self.assertNotIn("--gmail-yok", komut)
        self.assertNotIn("--taraf-yok", komut)

    def test_ses_komutu_provider_vermez(self) -> None:
        komut = bg.sabit_komut_olustur("ses_notu_botu", "simdi_calistir", Path("/opt/bot"), Path("/veri"))
        self.assertIn("ses_notu_botu.py", komut[1])
        self.assertIn("--veri-klasoru", komut)
        self.assertNotIn("--provider", komut)
        self.assertNotIn("--once", komut)

    def test_run_ajanda_botu_ps1_kaynak_komutu_kurulur(self) -> None:
        """ps1 okunur: <python> -I ajanda_botu.py [--cikti X]; yalnız var olan bayraklar."""
        ps1 = (BOT_DIZINI / "run_ajanda_botu.ps1").read_text(encoding="utf-8")
        self.assertIn("-I", ps1)
        self.assertIn("ajanda_botu.py", ps1)
        self.assertIn("--cikti", ps1)
        self.assertNotIn("--once", ps1)
        self.assertNotIn("--tam-tarama", ps1)


class DuraklatmaTestleri(unittest.TestCase):
    def _durum_yaz(self, veri: Path, bot_adi: str) -> None:
        (veri / "bot-durum.json").write_text(
            json.dumps({"surum": 1, "botlar": {bot_adi: {"duraklatildi": True}}}, ensure_ascii=False),
            encoding="utf-8",
        )

    def test_ajanda_botu_duraklatildi_kod0_calismaz(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            veri = Path(tmp)
            self._durum_yaz(veri, "ajanda_botu")
            cikti = veri / "otomatik-sureler.json"
            tampon = io.StringIO()
            with mock.patch.object(sys, "argv", ["ajanda_botu.py", "--cikti", str(cikti), "--gmail-yok", "--taraf-yok", "--kuru"]):
                with redirect_stdout(tampon):
                    rc = ajanda_botu.main()
            self.assertEqual(rc, 0)
            self.assertIn("duraklatıldı", tampon.getvalue())
            self.assertFalse(cikti.exists(), "duraklatılmış bot çıktı üretmemeli")

    def test_ses_notu_botu_duraklatildi_kod0_calismaz(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            veri = Path(tmp)
            self._durum_yaz(veri, "ses_notu_botu")
            tampon = io.StringIO()
            with redirect_stdout(tampon):
                rc = ses_notu_botu.main(["--veri-klasoru", str(veri)])
            self.assertEqual(rc, 0)
            self.assertIn("duraklatıldı", tampon.getvalue())

    def test_supervisor_duraklatilmis_botu_calistirmaz(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            veri = Path(tmp)
            self._durum_yaz(veri, "ajanda_botu")
            komut_kaydi: list = []
            gozetmen = bg.BotGozetmeni(veri, runner=_sahte_runner_ok(komut_kaydi))
            (veri / "bot-istek-20261129062300-x.json").write_text(
                json.dumps({"surum": 1, "id": "x", "bot": "ajanda_botu", "eylem": "simdi_calistir"}),
                encoding="utf-8",
            )
            sonuclar = gozetmen.bir_tur_calistir()
            self.assertFalse(sonuclar[0]["ok"])
            self.assertEqual(komut_kaydi, [])


class DurumDosyasiTestleri(unittest.TestCase):
    def test_her_turda_yazilir_guncelleme_sonIstekSonuclari_20(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            veri = Path(tmp)
            gozetmen = bg.BotGozetmeni(veri, runner=_sahte_runner_ok([]))
            # isteksiz turda da yazılır
            gozetmen.bir_tur_calistir()
            durum = json.loads((veri / "bot-durum.json").read_text(encoding="utf-8"))
            self.assertIn("guncelleme", durum)
            self.assertNotIn("guncellemeZamani", durum)
            self.assertEqual(set(durum["botlar"]), {"ajanda_botu", "ses_notu_botu"})
            kayit = durum["botlar"]["ajanda_botu"]
            for alan in ("durum", "sonCalisma", "sonOzet", "sonHata", "duraklatildi"):
                self.assertIn(alan, kayit)

            # sonIstekSonuclari son 20
            for i in range(25):
                (veri / f"bot-istek-20261129062300-r{i:02d}.json").write_text(
                    json.dumps({"surum": 1, "id": f"r{i}", "bot": "ajanda_botu", "eylem": "simdi_calistir"}),
                    encoding="utf-8",
                )
            gozetmen.bir_tur_calistir()
            durum = json.loads((veri / "bot-durum.json").read_text(encoding="utf-8"))
            self.assertLessEqual(len(durum["sonIstekSonuclari"]), 20)
            self.assertEqual(durum["sonIstekSonuclari"][-1]["id"], "r24")

    def test_ajanda_son_calisma_otomatik_sureler_uretimden(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            veri = Path(tmp)
            (veri / "otomatik-sureler.json").write_text(
                json.dumps({"surum": 1, "uretim": "2026-11-29T05:00:00+03:00", "kayitlar": []}),
                encoding="utf-8",
            )
            gozetmen = bg.BotGozetmeni(veri, runner=_sahte_runner_ok([]))
            (veri / "bot-istek-20261129062300-a.json").write_text(
                json.dumps({"surum": 1, "id": "a", "bot": "ajanda_botu", "eylem": "simdi_calistir"}),
                encoding="utf-8",
            )
            gozetmen.bir_tur_calistir()
            durum = json.loads((veri / "bot-durum.json").read_text(encoding="utf-8"))
            self.assertEqual(durum["botlar"]["ajanda_botu"]["sonCalisma"], "2026-11-29T05:00:00+03:00")

    def test_ayni_bot_zaten_calisiyor(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            veri = Path(tmp)
            gozetmen = bg.BotGozetmeni(veri, runner=_sahte_runner_ok([]))
            gozetmen.durum["botlar"]["ajanda_botu"]["durum"] = "calisiyor"
            (veri / "bot-istek-20261129062300-z.json").write_text(
                json.dumps({"surum": 1, "id": "z", "bot": "ajanda_botu", "eylem": "simdi_calistir"}),
                encoding="utf-8",
            )
            sonuclar = gozetmen.bir_tur_calistir()
            self.assertFalse(sonuclar[0]["ok"])
            self.assertIn("zaten çalışıyor", sonuclar[0]["mesaj"].lower())

    def test_openai_secenegi_kaldirildi(self) -> None:
        # Kullanıcı kararı 29 Kasım: ses kaydı buluta gitmez; yalnız yerel sağlayıcı.
        kaynak = (BOT_DIZINI / "ses_notu_botu.py").read_text(encoding="utf-8").lower()
        self.assertNotIn("openai", kaynak)
        self.assertNotIn("api.openai.com", kaynak)


class GercekVeriYasakTestleri(unittest.TestCase):
    def test_fixturelar_uydurma(self) -> None:
        for f in FIXTURES.glob("*.json"):
            metin = f.read_text(encoding="utf-8")
            self.assertNotIn(FAKE_TCKN, metin)


if __name__ == "__main__":
    unittest.main()
