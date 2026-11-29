"""bot/ses_notu_botu.py için birim testleri (tamamen sentetik veriler)."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ses_notu_botu as snb  # noqa: E402


class TestSesNotuBotu(unittest.TestCase):
    def test_mock_transkripsiyon_md_komut_ve_tasima(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            audio = d / "ses-20260510-ornek1.m4a"
            audio.write_bytes(b"FAKE-M4A-DATA")
            meta = d / "ses-20260510-ornek1.meta.json"
            meta.write_text(
                json.dumps(
                    {
                        "noteId": "not_ornek_ses1",
                        "baslik": "Duruşma çıkışı sesli not",
                        "tarih": "2026-05-10",
                        "muvekkil": "Örnek Müvekkil A",
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )

            res = snb.process_voice_notes(
                d,
                provider="mock",
                config={
                    "mock_text": "2025/142 dosyasında ara karar verildi. Yapılacak: Bilirkişi itiraz dilekçesi hazırlanacak. Müvekkil aranacak."
                },
            )
            self.assertEqual(res["ok"], True)
            self.assertEqual(res["islenen"], ["ses-20260510-ornek1.m4a"])

            # Ses ve meta islenen-sesler/ altına taşındı
            self.assertFalse(audio.exists())
            self.assertTrue((d / "islenen-sesler" / audio.name).exists())
            self.assertTrue((d / "islenen-sesler" / meta.name).exists())

            # not-*.md oluşturuldu, frontmatter + görevler + <details> içeriyor
            md_path = d / "not-ornek_ses1.md"
            self.assertTrue(md_path.exists())
            md_text = md_path.read_text(encoding="utf-8")
            self.assertIn("id: not_ornek_ses1", md_text)
            self.assertIn("esasNo: 2025/142", md_text)
            self.assertIn("- [ ] Bilirkişi itiraz dilekçesi hazırlanacak.", md_text)
            self.assertIn("<details><summary>Ham transkript</summary>", md_text)

            # komut-*.json üretildi
            cmd_path = d / "komut-ses-ses-20260510-ornek1.json"
            self.assertTrue(cmd_path.exists())
            cmd_data = json.loads(cmd_path.read_text(encoding="utf-8"))
            self.assertEqual(cmd_data["komutlar"][0]["islem"], "not_guncelle")
            self.assertEqual(cmd_data["komutlar"][0]["veri"]["durum"], "hazir")

    def test_hata_durumunda_ses_dosyasi_asla_silinmez(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            audio = d / "ses-20260510-hata.m4a"
            audio.write_bytes(b"FAKE-M4A")

            def failing_transcriber(*_args, **_kwargs):
                raise RuntimeError("Ağ/model hatası")

            res = snb.process_voice_notes(d, provider="mock", transcriber=failing_transcriber)
            self.assertEqual(res["ok"], False)
            self.assertEqual(len(res["hatalar"]), 1)
            self.assertTrue(audio.exists(), "Hata durumunda ses dosyası korunmalı")


if __name__ == "__main__":
    unittest.main()
