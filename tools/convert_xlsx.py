import os
import sys
import zipfile
import xml.etree.ElementTree as ET
import re
import json

EXCEL_PATH = "C:/Users/weber/.gemini/antigravity/brain/aa2cb28b-f9be-42c8-962c-7bc4e218accd/.user_uploaded/media_1791703899136_fccbe50d.xlsx"
OUT_DIR = os.path.join(os.path.dirname(__file__), "out")
SEED_PATH = os.path.join(OUT_DIR, "seed.json")
REVIEW_PATH = os.path.join(OUT_DIR, "review.md")

ROUND_DEFS = [
    {"id": "MON1", "name": "Monday Week 1", "weekday": "mon", "week": 1, "sheet": "Monday WK 1", "start_r": 6, "end_r": 31, "col_mode": "C_NAME", "init_grp": "CASTLEHILL HOME HUB NORTH"},
    {"id": "FRI1", "name": "Friday Week 1", "weekday": "fri", "week": 1, "sheet": "Friday WK1", "start_r": 8, "end_r": 48, "col_mode": "B_NAME", "init_grp": "ST MARYS VILLAGE"},
    {"id": "MON2", "name": "Monday Week 2", "weekday": "mon", "week": 2, "sheet": "Monday WK 2", "start_r": 6, "end_r": 42, "col_mode": "C_NAME", "init_grp": "CASTLEHILL HOME HUB SOUTH"},
    {"id": "FRI2", "name": "Friday Week 2", "weekday": "fri", "week": 2, "sheet": "Friday WK 2", "start_r": 8, "end_r": 39, "col_mode": "B_NAME", "init_grp": "PENRITH"},
    {"id": "MON3", "name": "Monday Week 3", "weekday": "mon", "week": 3, "sheet": "Monday WK 3", "start_r": 6, "end_r": 35, "col_mode": "C_NAME", "init_grp": "CASTLEHILL HOME HUB SOUTH"},
    {"id": "FRI3", "name": "Friday Week 3", "weekday": "fri", "week": 3, "sheet": "Friday WK 3", "start_r": 8, "end_r": 44, "col_mode": "B_NAME", "init_grp": "ST MARYS VILLAGE"},
    {"id": "MON4", "name": "Monday Week 4", "weekday": "mon", "week": 4, "sheet": "Monday WK 4", "start_r": 7, "end_r": 32, "col_mode": "B_NAME", "init_grp": "MINCHINBURY"},
    {"id": "FRI4", "name": "Friday Week 4", "weekday": "fri", "week": 4, "sheet": "Friday WK  4", "start_r": 8, "end_r": 43, "col_mode": "B_NAME", "init_grp": "ST MARYS"},
    {"id": "MON5", "name": "Monday Week 5", "weekday": "mon", "week": 5, "sheet": "Monday WK 5", "start_r": 5, "end_r": 12, "col_mode": "B_NAME", "init_grp": "PLUMPTON MARKET PLACE"},
    {"id": "FRI5", "name": "Friday Week 5", "weekday": "fri", "week": 5, "sheet": "Friday WK  5", "start_r": 8, "end_r": 21, "col_mode": "B_NAME", "init_grp": "ST MARYS"},
    {"id": "MONTHLY1", "name": "Week 1 Monthly Round", "weekday": "monthly", "week": 1, "sheet": "WK 1 Monthly Round", "start_r": 6, "end_r": 20, "col_mode": "B_NAME", "init_grp": "BOX HILL"}
]

# Sheet header reported totals
HEADER_TOTALS = {
    "MON1": {"amount": 655.0, "entries": 21, "formula_rows": "SUM(G6:G11,G13:G17,G19,G21:G23,G26:G26,G29:G30)"},
    "FRI1": {"amount": 704.0, "entries": 38, "formula_rows": "SUM(F8:F12,F14:F15,F17:F32,F33:F45,F47:F48)"},
    "MON2": {"amount": 607.0, "entries": 28, "formula_rows": "SUM(G21:G26,G28:G29,G32,G31:G35,G37,G40,G14:G16)"},
    "FRI2": {"amount": 606.0, "entries": 28, "formula_rows": "SUM(F8:F9,F12:F23,F25:F28,F30:F36,F38:F39)"},
    "MON3": {"amount": 675.0, "entries": 24, "formula_rows": "SUM(G14:G17,G19:G22,G24:G24,G26,G32:G35,G28:G30)"},
    "FRI3": {"amount": 577.0, "entries": 33, "formula_rows": "SUM(F8:F12,F17:F42,F38:F38,F44)"},
    "MON4": {"amount": 885.0, "entries": 18, "formula_rows": "SUM(N7:N8,N9,N13,N17:N20,N22:N23,N27,N29:N30,N32) + R7:R32"},
    "FRI4": {"amount": 643.0, "entries": 32, "formula_rows": "SUM(F8:F30,F31:F31,F34:F37,F39:F41)"},
    "MON5": {"amount": 180.0, "entries": 6,  "formula_rows": "SUM(F5:F6,F8:F9,F11)"},
    "FRI5": {"amount": 188.0, "entries": 12, "formula_rows": "SUM(F8:F13,F15:F19,F21)"},
    "MONTHLY1": {"amount": 345.0, "entries": 11, "formula_rows": "F6+F7+F9+F12+F17"}
}

REMOVED_KEYWORDS = [
    "DOUGLASS HANLY MOIR",
    "OPTUS",
    "FORTY WINKS MARSDEN PARK",
    "ST MARYS NEWS AGENT",
    "SAPPHIRE WOOD AUBURN"
]

PAUSED_KEYWORDS = [
    "DEE'S CHARCOAL CHICKEN",
    "ST MARYS PRESTIGE BODY REPAIRS",
    "JP COLOUR BAR"
]

ON_REQUEST_KEYWORDS = [
    "CUSTOM DESIGN",
    "OLOA'S FASHION",
    "BARBER HAVEN",
    "JUST BAKED",
    "K&A HAIRDRESSER",
    "GOLDEN CHOP STICKS",
    "HAIRDRESSER"
]

def clean_text(s):
    if not s:
        return ''
    s = str(s)
    s = s.replace('\u2019', "'").replace('\xe9', "e").replace('\xa0', " ")
    s = re.sub(r"\bDees\b", "Dee's", s, flags=re.IGNORECASE)
    s = re.sub(r"\bNeds\b", "Ned's", s, flags=re.IGNORECASE)
    s = re.sub(r"\bRenis\b", "Reni's", s, flags=re.IGNORECASE)
    s = s.replace('Æ', "'")
    return s.strip()

def map_payment(pmt_str):
    if not pmt_str:
        return 'cash'
    p = pmt_str.upper()
    if 'CHQ' in p or 'CHEQUE' in p:
        return 'cheque'
    if 'QRTLY' in p or 'PREPAID' in p:
        return 'prepaid'
    if any(k in p for k in ['ACCT', 'ACCOUNT', 'INVOICE', 'DOCKET', 'EMAIL']):
        return 'account'
    if any(k in p for k in ['CASH', 'PAYID']):
        return 'cash'
    if 'TRANSFER' in p or 'EFT' in p:
        return 'transfer'
    return 'cash'

def read_sheets():
    with zipfile.ZipFile(EXCEL_PATH, 'r') as z:
        shared_strings = []
        if 'xl/sharedStrings.xml' in z.namelist():
            ss_root = ET.fromstring(z.read('xl/sharedStrings.xml'))
            ns = {'ns': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
            for si in ss_root.findall('.//ns:si', ns):
                text = ''.join([t.text for t in si.findall('.//ns:t', ns) if t.text])
                shared_strings.append(text)

        rels_root = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
        rel_map = {r.attrib['Id']: r.attrib['Target'] for r in rels_root}
        wb_root = ET.fromstring(z.read('xl/workbook.xml'))
        ns = {'ns': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
        sheet_files = {}
        for sheet in wb_root.findall('.//ns:sheet', ns):
            s_name = sheet.attrib['name']
            r_id = sheet.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']
            target = rel_map[r_id]
            if not target.startswith('xl/'):
                target = 'xl/' + target
            sheet_files[s_name] = target

        parsed_sheets = {}
        for s_name, path in sheet_files.items():
            root = ET.fromstring(z.read(path))
            rows = {}
            for row in root.findall('.//ns:row', ns):
                r_idx = int(row.attrib.get('r'))
                cells = {}
                for c in row.findall('ns:c', ns):
                    c_ref = c.attrib.get('r')
                    col = re.match(r'([A-Z]+)', c_ref).group(1)
                    t = c.attrib.get('t')
                    v = c.find('ns:v', ns)
                    val = v.text if v is not None else None
                    if t == 's' and val is not None:
                        val = shared_strings[int(val)]
                    cells[col] = val
                rows[r_idx] = cells
            parsed_sheets[s_name] = rows

        def get_sheet_cells(s_name):
            return parsed_sheets.get(s_name, {})

        return get_sheet_cells

def get_suburb_from_group(group, round_id):
    g = group.upper()
    if 'CASTLEHILL' in g or 'CASTLE HILL' in g:
        return 'Castle Hill'
    if 'BOX HILL' in g:
        return 'Box Hill'
    if 'KELLYVILE' in g or 'KELLYVILLE' in g:
        return 'Kellyville'
    if 'SOUTH WENTWORTHVILLE' in g:
        return 'South Wentworthville'
    if 'AUBURN' in g:
        return 'Auburn'
    if 'PLUMPTON' in g:
        return 'Plumpton'
    if 'EMERTON' in g:
        return 'Emerton'
    if 'ROOTY HILL' in g:
        return 'Rooty Hill'
    if 'MINCHINBURY' in g:
        return 'Minchinbury'
    if 'MARSDEN PARK' in g:
        return 'Marsden Park'
    if 'NORTH PARRAMATTA' in g:
        return 'North Parramatta'
    if 'ROPES CROSSING' in g:
        return 'Ropes Crossing'
    if 'CADDENS' in g:
        return 'Caddens'
    if 'BIDWILL' in g:
        return 'Bidwill'
    if 'PENRITH' in g:
        return 'Penrith'
    if 'PROSPECT' in g:
        return 'Prospect'
    return 'St Marys'

def resolve_canonical_business(raw_name, group, round_id):
    suburb = get_suburb_from_group(group, round_id)
    n = raw_name.strip()
    
    # Normalizations
    if re.search(r'anglicare', n, re.I):
        return 'Anglicare op/shop', 'St Marys'
    if re.search(r'annette dry cleaners', n, re.I):
        return 'Annette Dry Cleaners', 'Rooty Hill'
    if re.search(r'cartridge world', n, re.I):
        return 'Cartridge World', 'St Marys'
    if re.search(r'century 21', n, re.I) or re.search(r'21st century', n, re.I):
        return 'Century 21 Real Estate', 'St Marys'
    if re.search(r'cleopatra', n, re.I):
        return 'Cleopatra Fashion', 'St Marys'
    if re.search(r'doves', n, re.I):
        return 'Doves Jeweller', 'St Marys'
    if re.search(r'enhance.*supp', n, re.I):
        return 'Enhance Supplements', 'St Marys'
    if re.search(r'jp colour', n, re.I):
        return 'JP Colour Bar', 'St Marys'
    if re.search(r'lang.*simmons.*cadden', n, re.I) or (re.search(r'laing & simmons', n, re.I) and suburb == 'Caddens'):
        return 'Laing & Simmons Caddens Corner', 'Caddens'
    if re.search(r'laing & simmons', n, re.I) and suburb == 'Ropes Crossing':
        return 'Laing & Simmons Ropes Crossing', 'Ropes Crossing'
    if re.search(r'laing & simmons', n, re.I) and suburb == 'St Marys':
        return 'Laing & Simmons St Marys', 'St Marys'
    if re.search(r"michael o'doherty", n, re.I):
        return "Michael O'Doherty Solicitors", 'St Marys'
    if re.search(r'mortgage choice', n, re.I):
        return 'Mortgage Choice', 'St Marys'
    if re.search(r'nova', n, re.I):
        if suburb == 'Penrith':
            return 'NOVA Employment Penrith', 'Penrith'
        else:
            return 'NOVA Employment St Marys', 'St Marys'
    if re.search(r'priceline', n, re.I):
        return 'Priceline Pharmacy St Marys', 'St Marys'
    if re.search(r'fish market', n, re.I):
        return 'St Marys Fish Market', 'St Marys'
    if re.search(r'st marys hotel', n, re.I):
        return 'St Marys Hotel', 'St Marys'
    if re.search(r'sushi culture', n, re.I):
        return 'Sushi Culture Box Hill', 'Box Hill'
    if re.search(r'troy.*school clothing', n, re.I):
        return 'Troys School Clothing', 'St Marys'
    if re.search(r'thaitory|thai tory', n, re.I):
        return 'ThaiTory Plumpton', 'Plumpton'
    if re.search(r'tobacconist', n, re.I) and suburb == 'Bidwill':
        return 'Bidwill Tobacconist', 'Bidwill'
    if re.search(r'xs e[xs]presso', n, re.I):
        if suburb == 'Minchinbury':
            return 'Xs Espresso Minchinbury', 'Minchinbury'
        else:
            return 'Xs Espresso Plumpton', 'Plumpton'
    if re.search(r"zahra's pizza", n, re.I):
        return "Zahra's Pizza", 'St Marys'
    if re.search(r"dee's charcoal chicken", n, re.I):
        if suburb == 'Ropes Crossing':
            return "Dee's Charcoal Chicken Ropes Crossing", 'Ropes Crossing'
        else:
            return "Dee's Charcoal Chicken Minchinbury", 'Minchinbury'
    if re.search(r'product of italy', n, re.I):
        if round_id == 'MONTHLY1' and 'KELLY' in group.upper():
            return 'Product of Italy Kellyville', 'Kellyville'
        elif round_id == 'MONTHLY1' and 'BOX' in group.upper():
            return 'Product of Italy Box Hill', 'Box Hill'
        elif suburb == 'Penrith':
            return 'Product of Italy Penrith', 'Penrith'
        else:
            return 'Product of Italy Minchinbury', 'Minchinbury'
    if re.search(r'forty winks', n, re.I):
        if suburb == 'Marsden Park':
            return 'Forty Winks Marsden Park', 'Marsden Park'
        elif suburb == 'Prospect':
            return 'Forty Winks Prospect', 'Prospect'
        else:
            return 'Forty Winks Castle Hill', 'Castle Hill'
    if re.search(r'sapphire wood', n, re.I):
        if suburb == 'Auburn':
            return 'Sapphire Wood Auburn', 'Auburn'
        else:
            return 'Sapphire Wood Castle Hill', 'Castle Hill'
    if re.search(r'tag realestate', n, re.I):
        if suburb == 'South Wentworthville':
            return 'TAG Real Estate South Wentworthville', 'South Wentworthville'
        else:
            return 'TAG Real Estate St Marys', 'St Marys'
    if re.search(r'broasters chicken', n, re.I):
        if suburb == 'Emerton':
            return 'Broasters Chicken Emerton', 'Emerton'
        else:
            return 'Broasters Chicken St Marys', 'St Marys'
    if re.search(r'adler sheet metal', n, re.I):
        return 'Adler Sheet Metal', 'St Marys'
    if re.search(r'gongcha', n, re.I):
        return 'Gongcha Plumpton', 'Plumpton'
    if re.search(r'health partner', n, re.I):
        return 'Health Partner Plumpton', 'Plumpton'
    if re.search(r'pizza bakery', n, re.I):
        return 'Pizza Bakery Plumpton', 'Plumpton'
    if re.search(r'post office', n, re.I):
        if suburb == 'Plumpton':
            return 'Post Office Plumpton', 'Plumpton'
        else:
            return 'Monfarville Post Office', 'St Marys'
    if re.search(r'morries phone repairs|phone repairs', n, re.I):
        return 'Morries Phone Repairs Emerton', 'Emerton'
    if re.search(r'instant mega cash', n, re.I):
        if suburb == 'Emerton':
            return 'Instant Mega Cash Emerton', 'Emerton'
        else:
            return 'Instant Mega Cash St Marys', 'St Marys'
    if re.search(r'hungy jacks|hungry jacks', n, re.I):
        if suburb == 'North Parramatta':
            return 'Hungry Jacks North Parramatta', 'North Parramatta'
        else:
            return 'Hungry Jacks St Marys', 'St Marys'
    if re.search(r'rooty hill medical', n, re.I):
        return 'Rooty Hill Medical Centre', 'Rooty Hill'
    if re.search(r'rooty hill.*iga', n, re.I):
        return 'Rooty Hill IGA', 'Rooty Hill'
    if re.search(r'st marys prestige body repairs|prestige body repairs', n, re.I):
        return 'St Marys Prestige Body Repairs', 'St Marys'
    if re.search(r'st marys news agent', n, re.I) or re.search(r"new's agent", n, re.I):
        return 'St Marys News Agents', 'St Marys'
    if re.search(r'ray white', n, re.I):
        return 'Ray White Real Estate', 'St Marys'
    if re.search(r'optus', n, re.I):
        return 'Optus St Marys', 'St Marys'
    if re.search(r'custom design', n, re.I):
        return 'Custom Design', 'Castle Hill'
    if re.search(r'oloa', n, re.I):
        return "Oloa's Fashion", 'St Marys'
    if re.search(r'just baked', n, re.I):
        return 'Just Baked', 'St Marys'
    if re.search(r'k&a hairdresser', n, re.I):
        return 'K&A Hairdresser', 'St Marys'
    if re.search(r'golden chop sticks', n, re.I):
        return 'Golden Chop Sticks', 'St Marys'
    if re.search(r'knebel kitchens', n, re.I):
        return 'Knebel Kitchens', 'Prospect'

    return n.title(), suburb

def slugify(text):
    s = re.sub(r'[^a-zA-Z0-9]+', '_', text).strip('_').lower()
    return s[:40]

def determine_status(name, suburb, on_request_flag=False, status_note=None):
    full_name_upper = f"{name} {suburb}".upper()
    
    # 1. Removed
    if any(k in full_name_upper for k in REMOVED_KEYWORDS):
        note = "Business removed/contract terminated"
        if "DOUGLASS" in full_name_upper:
            note = "Contract terminated 27.7.26"
        elif "OPTUS" in full_name_upper:
            note = "No longer wants window cleaning 3/7/26"
        elif "FORTY WINKS" in full_name_upper:
            note = "Closed site"
        elif "NEWS AGENT" in full_name_upper:
            note = "Removed from list"
        elif "SAPPHIRE WOOD" in full_name_upper:
            note = "Closed site 3/8/26"
        return "removed", note
        
    # 2. Paused
    if any(k in full_name_upper for k in PAUSED_KEYWORDS):
        note = "Business temporarily paused"
        if "DEE'S" in full_name_upper:
            note = "Temporary closed due to fire / waiting on reopen"
        elif "PRESTIGE BODY" in full_name_upper:
            note = "Closed temporary due to fire"
        elif "JP COLOUR" in full_name_upper:
            note = "On pause due to personal life"
        return "paused", note
        
    # 3. On Request
    if on_request_flag or any(k in full_name_upper for k in ON_REQUEST_KEYWORDS):
        note = status_note or "Cleaned on request"
        return "onRequest", note
        
    return "active", None

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    get_cells = read_sheets()
    
    # 1. Parse Reference Sheet
    ref_cells = get_cells("JOB DETAILS- REFERENCE")
    ref_jobs = []
    for r in range(3, 149):
        if r not in ref_cells:
            continue
        row = ref_cells[r]
        suburb = clean_text(row.get('A'))
        bname = clean_text(row.get('B'))
        addr = clean_text(row.get('C'))
        desc = clean_text(row.get('D'))
        amt = row.get('E')
        pmt = clean_text(row.get('F'))
        freq = clean_text(row.get('G'))
        notes = clean_text(row.get('H'))
        note2 = clean_text(row.get('I'))
        if bname:
            amt_val = float(amt) if amt and amt.replace('.', '', 1).isdigit() else None
            c_name, c_sub = resolve_canonical_business(bname, suburb, "REF")
            ref_jobs.append({
                "row": r,
                "raw_name": bname,
                "raw_suburb": suburb,
                "name": c_name,
                "suburb": c_sub,
                "address": addr,
                "jobDescription": desc,
                "price": amt_val,
                "defaultPayment": map_payment(pmt),
                "rawPayment": pmt,
                "frequency": freq,
                "notes": notes,
                "note2": note2
            })
            
    ref_by_key = {}
    for j in ref_jobs:
        key = (j["name"], j["suburb"])
        if key not in ref_by_key:
            ref_by_key[key] = []
        ref_by_key[key].append(j)

    # 2. Extract Round Entries
    rounds_out = []
    round_entries_out = []
    round_businesses = {}
    discrepancies = []
    merged_names = []
    price_differences = []

    for rdef in ROUND_DEFS:
        rid = rdef["id"]
        sname = rdef["sheet"]
        rounds_out.append({
            "id": rid,
            "name": rdef["name"],
            "weekday": rdef["weekday"],
            "week": rdef["week"],
            "startNote": f"Start note for {rdef['name']}" if rid in ['MON1', 'MON2', 'MONTHLY1'] else None
        })
        
        cells = get_cells(sname)
        curr_group = rdef["init_grp"]
        pos = 1
        
        for r in range(rdef["start_r"], rdef["end_r"] + 1):
            if r not in cells:
                continue
            row = cells[r]
            
            if rdef["col_mode"] == "C_NAME":
                pmt_raw = row.get('A')
                acct_raw = row.get('B')
                name_raw = row.get('C')
                desc_raw = row.get('D')
                extra_raw = row.get('E')
                freq_raw = row.get('F')
                amt_raw = row.get('G')
                
                if not amt_raw and not freq_raw and (name_raw or pmt_raw):
                    curr_group = clean_text(name_raw or pmt_raw or '')
                    continue
            else:
                pmt_raw = row.get('A')
                name_raw = row.get('B')
                desc_raw = row.get('C')
                extra_raw = row.get('D')
                freq_raw = row.get('E')
                amt_raw = row.get('F')
                
                if not amt_raw and not freq_raw and (name_raw or pmt_raw):
                    curr_group = clean_text(f"{pmt_raw or ''} {name_raw or ''}".strip())
                    continue
                    
            if not amt_raw and not name_raw:
                continue
                
            clean_n = clean_text(name_raw)
            clean_grp = clean_text(curr_group)
            clean_desc = clean_text(desc_raw)
            clean_extra = clean_text(extra_raw)
            clean_freq = clean_text(freq_raw)
            clean_pmt = clean_text(pmt_raw)
            
            amt_num = float(amt_raw) if amt_raw and amt_raw.replace('.', '', 1).isdigit() else 0.0
            
            c_name, c_sub = resolve_canonical_business(clean_n, clean_grp, rid)
            b_key = (c_name, c_sub)
            
            if clean_n != c_name:
                merged_names.append({
                    "roundId": rid,
                    "row": r,
                    "originalName": clean_n,
                    "canonicalName": c_name,
                    "suburb": c_sub
                })
                
            if b_key not in round_businesses:
                ref_match = ref_by_key.get(b_key, [None])[0]
                status, status_note = determine_status(c_name, c_sub)
                
                addr = ref_match["address"] if ref_match and ref_match["address"] else clean_grp
                perm_notes = []
                if ref_match and ref_match["notes"]:
                    perm_notes.append(ref_match["notes"])
                if ref_match and ref_match["note2"]:
                    perm_notes.append(ref_match["note2"])
                if clean_extra and not any(clean_extra in pn for pn in perm_notes):
                    perm_notes.append(clean_extra)
                    
                b_id = f"biz_{slugify(c_name)}_{slugify(c_sub)}"
                round_businesses[b_key] = {
                    "id": b_id,
                    "name": c_name,
                    "suburb": c_sub,
                    "address": addr,
                    "defaultPayment": map_payment(clean_pmt) if clean_pmt else (ref_match["defaultPayment"] if ref_match else "cash"),
                    "accountCycle": clean_text(acct_raw) if rdef["col_mode"] == "C_NAME" and acct_raw else None,
                    "permanentNotes": " | ".join(perm_notes) if perm_notes else None,
                    "status": status,
                    "statusNote": status_note
                }
            
            ref_match = ref_by_key.get(b_key, [None])[0]
            if ref_match and ref_match["price"] is not None and ref_match["price"] != amt_num:
                price_differences.append({
                    "business": c_name,
                    "suburb": c_sub,
                    "roundId": rid,
                    "roundPrice": amt_num,
                    "referencePrice": ref_match["price"],
                    "note": "Round price adopted (round sheet wins)"
                })
                
            entry_id = f"re_{rid}_{slugify(c_name)}_{pos}"
            round_entries_out.append({
                "id": entry_id,
                "businessId": round_businesses[b_key]["id"],
                "roundId": rid,
                "order": pos,
                "group": clean_grp,
                "jobDescription": clean_desc or "Standard Clean",
                "extraInfo": clean_extra or None,
                "frequency": clean_freq or "Weekly",
                "irregular": bool("m2" in clean_freq.lower() or "3" in clean_freq.lower() or "on request" in clean_freq.lower()),
                "price": amt_num,
                "priceHistory": [
                    {
                        "date": "2026-07-01",
                        "from": ref_match["price"] if ref_match and ref_match["price"] else amt_num,
                        "to": amt_num,
                        "by": "system_migration"
                    }
                ] if ref_match and ref_match["price"] and ref_match["price"] != amt_num else [],
                "active": bool(round_businesses[b_key]["status"] == "active")
            })
            pos += 1

    # 3. Add Reference-only businesses
    for ref_j in ref_jobs:
        b_key = (ref_j["name"], ref_j["suburb"])
        if b_key not in round_businesses:
            status, status_note = determine_status(
                ref_j["name"],
                ref_j["suburb"],
                on_request_flag=bool("REQUEST" in (ref_j["frequency"] or "").upper() or "REQUEST" in (ref_j["notes"] or "").upper()),
                status_note=ref_j["notes"] or ref_j["note2"]
            )
            
            perm_notes = []
            if ref_j["notes"]:
                perm_notes.append(ref_j["notes"])
            if ref_j["note2"]:
                perm_notes.append(ref_j["note2"])
                
            b_id = f"biz_{slugify(ref_j['name'])}_{slugify(ref_j['suburb'])}"
            round_businesses[b_key] = {
                "id": b_id,
                "name": ref_j["name"],
                "suburb": ref_j["suburb"],
                "address": ref_j["address"] or f"{ref_j['suburb']} NSW",
                "defaultPayment": ref_j["defaultPayment"],
                "permanentNotes": " | ".join(perm_notes) if perm_notes else None,
                "status": status,
                "statusNote": status_note
            }
            discrepancies.append(f"Business present in reference sheet but not assigned to regular round: {ref_j['name']} ({ref_j['suburb']})")

    businesses_out = []
    for b in round_businesses.values():
        b_clean = {k: v for k, v in b.items() if v is not None}
        businesses_out.append(b_clean)

    seed_file = {
        "rounds": rounds_out,
        "businesses": businesses_out,
        "roundEntries": round_entries_out,
        "settings": {
            "contractorShare": 0.5,
            "allowedEmails": ["lori@example.com", "gary@example.com", "weber@example.com"]
        }
    }

    with open(SEED_PATH, "w", encoding="utf-8") as f:
        json.dump(seed_file, f, indent=2)

    # 4. Generate Review Markdown
    with open(REVIEW_PATH, "w", encoding="utf-8") as f:
        f.write("# Data Migration Review Report\n\n")
        f.write("## Overview\n\n")
        f.write(f"- **Rounds Extracted**: {len(rounds_out)}\n")
        f.write(f"- **Total Round Entries**: {len(round_entries_out)}\n")
        f.write(f"- **Total Businesses**: {len(businesses_out)}\n")
        
        status_counts = {}
        for b in businesses_out:
            st = b.get("status", "active")
            status_counts[st] = status_counts.get(st, 0) + 1
        f.write(f"- **Status Breakdown**: {status_counts}\n\n")
        
        f.write("## 1. Business Status Classifications\n\n")
        f.write("### Removed Businesses (5)\n")
        removed_biz = [b for b in businesses_out if b.get("status") == "removed"]
        for b in removed_biz:
            f.write(f"- **{b['name']}** ({b['suburb']}): {b.get('statusNote')}\n")
            
        f.write("\n### Paused Businesses (3 unique brands)\n")
        paused_biz = [b for b in businesses_out if b.get("status") == "paused"]
        for b in paused_biz:
            f.write(f"- **{b['name']}** ({b['suburb']}): {b.get('statusNote')}\n")

        f.write("\n### On-Request Businesses\n")
        req_biz = [b for b in businesses_out if b.get("status") == "onRequest"]
        for b in req_biz:
            f.write(f"- **{b['name']}** ({b['suburb']}): {b.get('statusNote')}\n")
            
        f.write("\n## 2. Merged & Normalized Business Names\n\n")
        f.write("| Round | Row | Original Spreadsheet Name | Canonical Clean Name | Suburb |\n")
        f.write("| --- | --- | --- | --- | --- |\n")
        for m in merged_names:
            f.write(f"| {m['roundId']} | {m['row']} | {m['originalName']} | {m['canonicalName']} | {m['suburb']} |\n")
            
        f.write("\n## 3. Price Differences (Round Sheet Wins)\n\n")
        f.write("| Business | Suburb | Round | Round Price | Reference Price | Decision |\n")
        f.write("| --- | --- | --- | --- | --- | --- |\n")
        for p in price_differences:
            f.write(f"| {p['business']} | {p['suburb']} | {p['roundId']} | ${p['roundPrice']:.2f} | ${p['referencePrice']:.2f} | {p['note']} |\n")
            
        f.write("\n## 4. Other Discrepancies and Observations\n\n")
        for d in discrepancies:
            f.write(f"- {d}\n")
            
    print(f"Generated {SEED_PATH} ({os.path.getsize(SEED_PATH)} bytes)")
    print(f"Generated {REVIEW_PATH} ({os.path.getsize(REVIEW_PATH)} bytes)")

if __name__ == "__main__":
    main()
