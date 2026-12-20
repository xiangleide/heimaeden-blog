import csv
import datetime as dt
import io
import json
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

REPORT = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/studio-report.py"))
DAY = dt.date(2026, 12, 19)


def run(*args):
    with patch("sys.argv", ["studio-report.py", *args]), patch("sys.stdout", new_callable=io.StringIO) as out:
        REPORT["main"]()
        return out.getvalue()


class PromotionTest(unittest.TestCase):
    def test_links(self):
        rows = list(csv.DictReader(io.StringIO(run("--links"))))
        self.assertEqual(len({r["url"] for r in rows}), 28)
        newsletters = [r for r in rows if r["utm_medium"] == "newsletter"]
        self.assertEqual(len(newsletters), 6)
        for product in REPORT["PRODUCTS"]:
            self.assertEqual({(r["channel"], r["utm_source"], r["utm_campaign"])
                              for r in newsletters if r["product"] == product},
                             {(s, s, "tool_tip") for s in
                              ("tailwindweekly", "frontendfocus", "consoledev")})
        for row in rows:
            url = urlparse(row["url"])
            self.assertEqual(url.path, f'/{row["product"]}/')
            self.assertEqual([parse_qs(url.query)[k][0] for k in REPORT["UTM"]],
                             REPORT["CHANNELS"][row["channel"]])

    def test_queries(self):
        raw = json.loads(run(str(DAY), "--dry-run"))
        self.assertIn("/signals/games.txt", raw["query"])
        batches = json.loads(run(str(DAY), "--funnel", "--dry-run"))
        self.assertGreater(len(batches), 1)
        for batch in batches:
            self.assertNotIn("zone", batch["variables"])
            self.assertLessEqual(batch["query"].count("/signals/"), 100)
        for path in REPORT["paths_for"](True):
            self.assertEqual(sum(b["query"].count(path) for b in batches), 1)

    def test_missing_and_duplicate_data(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "input.csv"
            template = run(str(DAY), "--template")
            path.write_text(template + template.splitlines()[1])
            with self.assertRaises(ValueError):
                REPORT["read_outcomes"](path)
            path.write_text(template.replace("tabdock,", "tabdock,-1"))
            with self.assertRaises(ValueError):
                REPORT["read_outcomes"](path)

    def test_offline_end_to_end(self):
        def response(payload):
            data = {"/signals/classsnip/devto/view.txt": 8,
                    "/signals/classsnip/devto/store.txt": 2,
                    "/signals/classsnip/other/view.txt": 2,
                    "/signals/tabdock/other/pro.txt": 1}
            return {k: v for k, v in data.items() if k in payload["query"]}

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "counts.csv"
            path.write_text(run(str(DAY), "--template", "--through", "2026-12-20")
                            .replace("classsnip,,,,,,", "classsnip,9,7,1,3,,0")
                            .replace("2026-12-19,tabdock,,,,,,", "2026-12-19,tabdock,1,1,0,1,0,1"))
            with patch.dict(REPORT["main"].__globals__, fetch_counts=response):
                data = run(str(DAY), "--funnel", "--through", "2026-12-20", "--outcomes", str(path))
        rows = {(r["product"], r["channel"]): r for r in csv.DictReader(io.StringIO(data))}
        self.assertEqual(rows["classsnip", "devto"]["store_per_view_pct"], "25.0")
        self.assertEqual(rows["classsnip", "devto"]["installs"], "")
        total = rows["classsnip", "total"]
        self.assertEqual((total["view"], total["store_per_view_pct"]), ("20", "20.0"))
        self.assertEqual((total["installs"], total["paid_orders"], total["repeat_48h"]), ("14", "0", ""))
        self.assertEqual(rows["tabdock", "total"]["paid_orders"], "")
        self.assertEqual(rows["tabdock", "other"]["pro_per_view_pct"], "")


if __name__ == "__main__":
    unittest.main()
