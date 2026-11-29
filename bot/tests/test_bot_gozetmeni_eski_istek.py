"""Bot gözetmeni madde 8: klasörde biriken eski istekler çalıştırılmaz.

Testlerde yalnızca uydurma (sentetik) istekler kullanılır.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest

BOT_DIZINI = Path(__file__).resolve().parents[1]
if str(BOT_DIZINI) not in sys.path:
    sys.path.insert(0, str(BOT_DIZINI))

import bot_gozetmeni as bg  # noqa: E402


class EskiIstekTestleri(unittest.TestCase):
    def setUp(self) -> None:
        self._gecici = tempfile.TemporaryDirectory()
        self.veri_klasoru = Path(self._gecici.name)
        self.cagrilar: list[tuple[str, str, list[str]]] = []

    def tearDown(self) -> None:
        self._gecici.cleanup()

    def _sahte_runner(self, bot_adi: str, eylem: str, komut: list[str]) -> bg.CalistirmaSonucu:
        self.cagrilar.append((bot_adi, eylem, list(komut)))
        return bg.CalistirmaSonucu(ok=True, ozet="Çalıştı")

    def _biriken_istek_yaz(self, dosya_adi: str, istek: dict, saat: int = 3) -> Path:
        """Eski damgalı ve klasörde 3 saattir bekleyen uydurma istek dosyası."""
        yol = self.veri_klasoru / dosya_adi
        yol.write_text(json.dumps(istek, ensure_ascii=False), encoding="utf-8")
        eski = time.time() - saat * 3600
        os.utime(yol, (eski, eski))
        return yol

    @staticmethod
    def _eski_zamani(saat: int = 3) -> str:
        eski = datetime.now(timezone.utc) - timedelta(hours=saat)
        return eski.isoformat(timespec="seconds").replace("+00:00", "Z")

    def _durum_oku(self) -> dict:
        return json.loads((self.veri_klasoru / bg.BOT_DURUM_DOSYASI).read_text(encoding="utf-8"))

    def test_eski_simdi_calistir_istegi_atlanir(self) -> None:
        gozetmen = bg.BotGozetmeni(self.veri_klasoru, runner=self._sahte_runner)
        istek_yolu = self._biriken_istek_yaz(
            "bot-istek-eski-simdi.json",
            {
                "surum": 1,
                "id": "eski-calis-1",
                "bot": "ajanda_botu",
                "eylem": "simdi_calistir",
                "kaynak": "mobil-uygulama",
                "olusturma": self._eski_zamani(),
            },
        )

        sonuclar = gozetmen.bir_tur_calistir()

        self.assertEqual(len(sonuclar), 1)
        self.assertFalse(sonuclar[0]["ok"])
        self.assertEqual(sonuclar[0]["mesaj"], "İstek 2 saatten eski olduğu için atlandı")
        self.assertEqual(sonuclar[0]["id"], "eski-calis-1")
        self.assertEqual(sonuclar[0]["bot"], "ajanda_botu")
        self.assertEqual(sonuclar[0]["eylem"], "simdi_calistir")
        self.assertEqual(self.cagrilar, [], "eski istek çalıştırıcıyı çağırmamalı")
        self.assertFalse(istek_yolu.exists(), "atlanan istek dosyası silinmeli")

        durum = self._durum_oku()
        self.assertEqual(len(durum["sonIstekSonuclari"]), 1)
        self.assertIn("2 saatten eski", durum["sonIstekSonuclari"][0]["mesaj"])

    def test_eski_duraklat_istegi_uygulanir(self) -> None:
        gozetmen = bg.BotGozetmeni(self.veri_klasoru, runner=self._sahte_runner)
        istek_yolu = self._biriken_istek_yaz(
            "bot-istek-eski-duraklat.json",
            {
                "surum": 1,
                "id": "eski-duraklat-1",
                "bot": "ajanda_botu",
                "eylem": "duraklat",
                "kaynak": "mcp",
                "ts": self._eski_zamani(),
            },
        )

        sonuclar = gozetmen.bir_tur_calistir()

        self.assertEqual(len(sonuclar), 1)
        self.assertTrue(sonuclar[0]["ok"])
        self.assertEqual(self.cagrilar, [], "duraklat çalıştırıcıyı çağırmamalı")
        self.assertFalse(istek_yolu.exists())

        durum = self._durum_oku()
        bot_kaydi = durum["botlar"]["ajanda_botu"]
        self.assertTrue(bot_kaydi["duraklatildi"])
        self.assertEqual(bot_kaydi["durum"], "duraklatildi")
        self.assertNotIn("2 saatten eski", durum["sonIstekSonuclari"][0]["mesaj"])


if __name__ == "__main__":
    unittest.main()
