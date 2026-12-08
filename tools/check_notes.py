import json
import zipfile
import re
import xml.etree.ElementTree as ET

with open('tools/out/seed.json', 'r', encoding='utf-8') as f:
    seed = json.load(f)

print("=== BUSINESSES WITH 'BELOW' OR 'NOTE' IN PERMANENT NOTES ===")
for b in seed['businesses']:
    pn = str(b.get('permanentNotes', ''))
    if any(w in pn.lower() for w in ['below', 'refer note', 'see note', 'note:']):
        print(f"{b['name']} ({b['suburb']}):")
        print(f"   Permanent Note: {pn}")

print("\n=== ROUND ENTRIES WITH 'BELOW' OR 'NOTE' IN EXTRA INFO ===")
for re_entry in seed['roundEntries']:
    ei = str(re_entry.get('extraInfo', ''))
    if any(w in ei.lower() for w in ['below', 'refer note', 'see note']):
        print(f"[{re_entry['roundId']}] (order {re_entry['order']}): {ei}")
