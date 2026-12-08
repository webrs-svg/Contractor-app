import os
import json
import unittest
import sys

sys.path.insert(0, os.path.dirname(__file__))
from convert_xlsx import ROUND_DEFS, HEADER_TOTALS, EXCEL_PATH, SEED_PATH, REVIEW_PATH

class TestConvertMigration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(SEED_PATH, "r", encoding="utf-8") as f:
            cls.seed_data = json.load(f)

    def test_output_files_exist(self):
        self.assertTrue(os.path.exists(SEED_PATH), "seed.json must exist")
        self.assertTrue(os.path.exists(REVIEW_PATH), "review.md must exist")
        self.assertGreater(os.path.getsize(SEED_PATH), 10000, "seed.json should not be empty")
        self.assertGreater(os.path.getsize(REVIEW_PATH), 1000, "review.md should not be empty")

    def test_rounds_count_and_ids(self):
        rounds = self.seed_data["rounds"]
        self.assertEqual(len(rounds), 11, "Must have exactly 11 rounds")
        round_ids = {r["id"] for r in rounds}
        expected_ids = {
            "MON1", "MON2", "MON3", "MON4", "MON5",
            "FRI1", "FRI2", "FRI3", "FRI4", "FRI5",
            "MONTHLY1"
        }
        self.assertEqual(round_ids, expected_ids)

    def test_round_entries_count_per_round(self):
        entries_by_round = {}
        amount_by_round = {}
        for entry in self.seed_data["roundEntries"]:
            rid = entry["roundId"]
            entries_by_round[rid] = entries_by_round.get(rid, 0) + 1
            amount_by_round[rid] = amount_by_round.get(rid, 0.0) + entry["price"]

        for rid, expected in HEADER_TOTALS.items():
            self.assertEqual(
                entries_by_round.get(rid, 0),
                expected["entries"],
                f"Entry count mismatch for round {rid}: expected {expected['entries']}, got {entries_by_round.get(rid, 0)}"
            )

    def test_removed_businesses_identified(self):
        businesses = self.seed_data["businesses"]
        removed = [b for b in businesses if b.get("status") == "removed"]
        removed_names = [f"{b['name']} ({b['suburb']})".upper() for b in removed]
        
        expected_removed = [
            "DOUGLASS HANLY MOIR",
            "OPTUS",
            "FORTY WINKS MARSDEN PARK",
            "ST MARYS NEWS AGENTS",
            "SAPPHIRE WOOD AUBURN",
            "IMS WINDOWS",
            "HOWARD STORAGE",
            "PHIL ASIAN SUPERMARKET",
            "HAIR TRAUMA",
            "HUNGRY JACKS NORTH PARRAMATTA"
        ]
        for exp in expected_removed:
            found = any(exp in name for name in removed_names)
            self.assertTrue(found, f"Expected removed business {exp} not found among removed: {removed_names}")

    def test_paused_businesses_identified(self):
        businesses = self.seed_data["businesses"]
        paused = [b for b in businesses if b.get("status") == "paused"]
        paused_names = [f"{b['name']} ({b['suburb']})".upper() for b in paused]
        
        expected_paused = [
            "DEE'S CHARCOAL CHICKEN",
            "ST MARYS PRESTIGE BODY REPAIRS",
            "JP COLOUR BAR"
        ]
        for exp in expected_paused:
            found = any(exp in name for name in paused_names)
            self.assertTrue(found, f"Expected paused business {exp} not found among paused: {paused_names}")

    def test_on_request_businesses_identified(self):
        businesses = self.seed_data["businesses"]
        on_request = [b for b in businesses if b.get("status") == "onRequest"]
        self.assertGreaterEqual(len(on_request), 4, "Expected on-request businesses to be flagged")

    def test_payment_types_valid(self):
        valid_payments = {"cash", "transfer", "account", "prepaid", "cheque"}
        for b in self.seed_data["businesses"]:
            self.assertIn(
                b["defaultPayment"],
                valid_payments,
                f"Invalid defaultPayment {b['defaultPayment']} for {b['name']}"
            )

    def test_business_and_round_entry_linkage(self):
        biz_ids = {b["id"] for b in self.seed_data["businesses"]}
        for re_entry in self.seed_data["roundEntries"]:
            self.assertIn(
                re_entry["businessId"],
                biz_ids,
                f"RoundEntry {re_entry['id']} points to nonexistent businessId {re_entry['businessId']}"
            )

if __name__ == "__main__":
    unittest.main()
