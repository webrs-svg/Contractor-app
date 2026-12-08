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
    {"id": "MON2", "name": "Monday Week 2", "weekday": "mon", "week": 2, "sheet": "Monday WK 2", "start_r": 13, "end_r": 42, "col_mode": "C_NAME", "init_grp": "MINCHINBURY"},
    {"id": "FRI2", "name": "Friday Week 2", "weekday": "fri", "week": 2, "sheet": "Friday WK 2", "start_r": 8, "end_r": 39, "col_mode": "B_NAME", "init_grp": "PENRITH"},
    {"id": "MON3", "name": "Monday Week 3", "weekday": "mon", "week": 3, "sheet": "Monday WK 3", "start_r": 6, "end_r": 35, "col_mode": "C_NAME", "init_grp": "CASTLEHILL HOME HUB SOUTH"},
    {"id": "FRI3", "name": "Friday Week 3", "weekday": "fri", "week": 3, "sheet": "Friday WK 3", "start_r": 8, "end_r": 44, "col_mode": "B_NAME", "init_grp": "ST MARYS VILLAGE"},
    {"id": "MON4", "name": "Monday Week 4", "weekday": "mon", "week": 4, "sheet": "Monday WK 4", "start_r": 7, "end_r": 32, "col_mode": "B_NAME", "init_grp": "MINCHINBURY"},
    {"id": "FRI4", "name": "Friday Week 4", "weekday": "fri", "week": 4, "sheet": "Friday WK  4", "start_r": 8, "end_r": 43, "col_mode": "B_NAME", "init_grp": "ST MARYS"},
    {"id": "MON5", "name": "Monday Week 5", "weekday": "mon", "week": 5, "sheet": "Monday WK 5", "start_r": 5, "end_r": 12, "col_mode": "B_NAME", "init_grp": "PLUMPTON MARKET PLACE"},
    {"id": "FRI5", "name": "Friday Week 5", "weekday": "fri", "week": 5, "sheet": "Friday WK  5", "start_r": 8, "end_r": 21, "col_mode": "B_NAME", "init_grp": "ST MARYS"},
    {"id": "MONTHLY1", "name": "Week 1 Monthly Round", "weekday": "monthly", "week": 1, "sheet": "WK 1 Monthly Round", "start_r": 6, "end_r": 20, "col_mode": "B_NAME", "init_grp": "BOX HILL"}
]

# Clean audited entry counts per round
HEADER_TOTALS = {
    "MON1": {"entries": 20, "note": "Excludes removed IMS Windows; includes paused Dee's"},
    "MON2": {"entries": 21, "note": "Starts at Minchinbury; includes paused Dee's & St Marys Prestige"},
    "MON3": {"entries": 21, "note": "Excludes removed Howard Storage, IMS Windows, and spurious POI; includes paused Dee's"},
    "MON4": {"entries": 15, "note": "Excludes removed Forty Winks Marsden, Hungry Jacks Parramatta, spurious Adler; includes paused Dee's"},
    "MON5": {"entries": 6,  "note": "Includes paused Dee's"},
    "FRI1": {"entries": 37, "note": "Excludes terminated Douglass Hanly Moir; includes paused JP Colour Bar"},
    "FRI2": {"entries": 25, "note": "Excludes spurious Revolution Gym, Zahra's Pizza, and removed Hair Trauma"},
    "FRI3": {"entries": 31, "note": "Excludes terminated Douglass Hanly Moir and spurious Essential Locksmiths; includes paused JP Colour Bar"},
    "FRI4": {"entries": 29, "note": "Excludes removed Phil Asian Supermarket, News Agents, and spurious Zahra's Pizza; includes on-request Cleopatra"},
    "FRI5": {"entries": 12, "note": "Clean Friday Week 5 run"},
    "MONTHLY1": {"entries": 10, "note": "Excludes closed Sapphire Wood Auburn"}
}

REMOVED_KEYWORDS = [
    "DOUGLASS HANLY MOIR",
    "OPTUS",
    "FORTY WINKS MARSDEN PARK",
    "ST MARYS NEWS AGENT",
    "SAPPHIRE WOOD AUBURN",
    "IMS WINDOWS",
    "HOWARD STORAGE",
    "PHIL ASIAN SUPERMARKET",
    "HAIR TRAUMA",
    "HUNGRY JACKS NORTH PARRAMATTA",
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
    "HAIRDRESSER",
    "CLEOPATRA FASHION"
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
    if re.search(r'xs\s*(?:e[xs]+presso|espresso|expresso)', n, re.I):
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
        elif "FORTY WINKS" in full_name_upper and "MARSDEN" in full_name_upper:
            note = "Closed site"
        elif "NEWS AGENT" in full_name_upper:
            note = "Removed from list"
        elif "SAPPHIRE WOOD" in full_name_upper and "AUBURN" in full_name_upper:
            note = "Closed site 3/8/26"
        elif "IMS WINDOWS" in full_name_upper:
            note = "No longer cleaned / finished"
        elif "HOWARD STORAGE" in full_name_upper:
            note = "Finished according to Gary"
        elif "PHIL ASIAN" in full_name_upper:
            note = "Asked not to do it"
        elif "HAIR TRAUMA" in full_name_upper:
            note = "Closed / unknown new name"
        elif "HUNGRY JACKS NORTH PARRAMATTA" in full_name_upper:
            note = "Gary handles this job (not contractor run)"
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
        if "CLEOPATRA" in full_name_upper:
            note = "Ask first / could not find site"
        return "onRequest", note
        
    return "active", None

def is_spurious_entry(rid, c_name):
    # Entries that were mistakenly placed on this round sheet but have 0 completions
    # or belong solely to a different round
    if rid == "FRI2" and "Revolution Gym" in c_name:
        return True
    if rid == "MON4" and "Adler Sheet Metal" in c_name:
        return True
    if rid in ["FRI2", "FRI4"] and "Zahra's Pizza" in c_name:
        return True
    if rid == "MON3" and "Product of Italy" in c_name:
        return True
    if rid == "FRI3" and "Essential Locksmiths" in c_name:
        return True
    return False

KNOWN_NOTES_AND_ACCESS = {
    ("Xs Espresso Minchinbury", "Minchinbury"): {
        "accessInfo": None,
        "contacts": None,
        "permanentNotes": "Price increased due to work. Just do outside and inside the doors. Do bottoms in/out if you can. (Full clean due Aug).",
        "extraInfo": "Outside and inside doors. Do bottoms in/out if possible.",
    },
    ("Product of Italy Penrith", "Penrith"): {
        "accessInfo": "Lockbox is out the back next to outdoor sink (Code: 5759). Enter through metal door. Alarm pad is to right of door on wall (Code: 5759 away). Do NOT enter main hallway if locked (separate alarm).",
        "contacts": None,
        "permanentNotes": "Lockbox & Alarm: 5759. Enter via metal door.",
        "extraInfo": "Lockbox & Alarm: 5759 (rear door)",
    },
    ("NOVA Employment Penrith", "Penrith"): {
        "accessInfo": None,
        "contacts": "1. Julius 0459 051 938 | 2. Verina 0418 740 952 | 3. Izzy (Manager) 0461 266 815",
        "permanentNotes": "Start on outside, staff arrive at 8:30am. Contacts: Julius 0459 051 938 / Verina 0418 740 952 / Izzy 0461 266 815.",
        "extraInfo": "Start on outside (staff arrive 8:30am). Contact: Julius 0459 051 938",
    },
    ("Product of Italy Minchinbury", "Minchinbury"): {
        "accessInfo": "Lockbox located at side kitchen door (Code: 1311). Alarm behind kitchen door (Code: 1311 away).",
        "contacts": None,
        "permanentNotes": "Lockbox & Alarm: 1311 (side kitchen door).",
        "extraInfo": None,
    },
    ("Product of Italy Box Hill", "Box Hill"): {
        "accessInfo": "Lockbox passcode: 5680. Alarm code: 5680.",
        "contacts": None,
        "permanentNotes": "Lockbox & Alarm: 5680.",
        "extraInfo": None,
    },
    ("Product of Italy Kellyville", "Kellyville"): {
        "accessInfo": "Lockbox passcode: 5200 (mix up code after returning). Alarm code: 1107*STAY.",
        "contacts": None,
        "permanentNotes": "Lockbox: 5200 (mix up after use). Alarm: 1107*STAY.",
        "extraInfo": None,
    },
    ("Plumpton Dental", "Plumpton"): {
        "accessInfo": None,
        "contacts": None,
        "permanentNotes": "If inside requested as well, double total ($50). Confirm/call first.",
        "extraInfo": None,
    },
    ("Post Office", "Plumpton"): {
        "accessInfo": None,
        "contacts": None,
        "permanentNotes": "Only clean what was agreed. If extra work requested, notify extra cost and check first.",
        "extraInfo": None,
    },
    ("Untamed Flowers", "St Marys"): {
        "accessInfo": None,
        "contacts": None,
        "permanentNotes": "Extra front glass $30. Cobwebbing $60.",
        "extraInfo": None,
    },
    ("Precision Specs", "St Marys"): {
        "accessInfo": None,
        "contacts": None,
        "permanentNotes": "In $6 when asked. Extra door I/O $8.00.",
        "extraInfo": None,
    },
    ("Healthsense Pharmacy", "St Marys"): {
        "accessInfo": None,
        "contacts": None,
        "permanentNotes": "In/Out is $20.00.",
        "extraInfo": None,
    },
    ("Kylies Hair Salon", "St Marys"): {
        "accessInfo": None,
        "contacts": None,
        "permanentNotes": "Call dad regarding business name change.",
        "extraInfo": None,
    },
}

def is_unhelpful_note(note_str):
    if not note_str:
        return True
    s = str(note_str).lower().strip()
    if any(w in s for w in ["see note below", "notes below", "note below", "details below", "refer note"]):
        return True
    return False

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
                
                # Check for shifted column where price is in F and extra info is in E
                if not amt_raw and freq_raw and freq_raw.replace('.', '', 1).isdigit():
                    amt_raw = freq_raw
                    freq_raw = extra_raw
                    extra_raw = ''
                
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
                
                known = KNOWN_NOTES_AND_ACCESS.get(b_key, {})
                access_info = known.get("accessInfo")
                contacts = known.get("contacts")
                
                if not access_info and ref_match:
                    ref_notes_combined = " | ".join(filter(None, [ref_match.get("notes"), ref_match.get("note2")]))
                    if any(k in ref_notes_combined.upper() for k in ["LOCKBOX", "ALARM", "PASSCODE", "KEY"]):
                        access_info = ref_notes_combined

                perm_notes = []
                if known.get("permanentNotes"):
                    perm_notes.append(known["permanentNotes"])
                else:
                    if ref_match and ref_match["notes"] and not is_unhelpful_note(ref_match["notes"]):
                        perm_notes.append(ref_match["notes"])
                    if ref_match and ref_match["note2"] and not is_unhelpful_note(ref_match["note2"]):
                        perm_notes.append(ref_match["note2"])
                    if clean_extra and not is_unhelpful_note(clean_extra) and not any(clean_extra in pn for pn in perm_notes):
                        perm_notes.append(clean_extra)
                    
                b_id = f"biz_{slugify(c_name)}_{slugify(c_sub)}"
                round_businesses[b_key] = {
                    "id": b_id,
                    "name": c_name,
                    "suburb": c_sub,
                    "address": addr,
                    "defaultPayment": map_payment(clean_pmt) if clean_pmt else (ref_match["defaultPayment"] if ref_match else "cash"),
                    "accountCycle": clean_text(acct_raw) if rdef["col_mode"] == "C_NAME" and acct_raw else None,
                    "accessInfo": access_info or None,
                    "contacts": contacts or None,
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
                
            # Check for spurious entry or removed business
            if is_spurious_entry(rid, c_name):
                discrepancies.append(f"Spurious/inactive entry omitted from round {rid}: {c_name} ({c_sub})")
                continue

            if round_businesses[b_key]["status"] == "removed":
                discrepancies.append(f"Removed business omitted from round {rid}: {c_name} ({c_sub})")
                continue

            known = KNOWN_NOTES_AND_ACCESS.get(b_key, {})
            entry_extra = known.get("extraInfo") if known.get("extraInfo") else (None if is_unhelpful_note(clean_extra) else clean_extra)

            entry_id = f"re_{rid}_{slugify(c_name)}_{pos}"
            round_entries_out.append({
                "id": entry_id,
                "businessId": round_businesses[b_key]["id"],
                "roundId": rid,
                "order": pos,
                "group": clean_grp,
                "jobDescription": clean_desc or "Standard Clean",
                "extraInfo": entry_extra or None,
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
            
            known = KNOWN_NOTES_AND_ACCESS.get(b_key, {})
            access_info = known.get("accessInfo")
            contacts = known.get("contacts")
            
            if not access_info:
                ref_notes_combined = " | ".join(filter(None, [ref_j.get("notes"), ref_j.get("note2")]))
                if any(k in ref_notes_combined.upper() for k in ["LOCKBOX", "ALARM", "PASSCODE", "KEY"]):
                    access_info = ref_notes_combined
                    
            perm_notes = []
            if known.get("permanentNotes"):
                perm_notes.append(known["permanentNotes"])
            else:
                if ref_j["notes"] and not is_unhelpful_note(ref_j["notes"]):
                    perm_notes.append(ref_j["notes"])
                if ref_j["note2"] and not is_unhelpful_note(ref_j["note2"]):
                    perm_notes.append(ref_j["note2"])
                
            b_id = f"biz_{slugify(ref_j['name'])}_{slugify(ref_j['suburb'])}"
            round_businesses[b_key] = {
                "id": b_id,
                "name": ref_j["name"],
                "suburb": ref_j["suburb"],
                "address": ref_j["address"] or f"{ref_j['suburb']} NSW",
                "defaultPayment": ref_j["defaultPayment"],
                "accountCycle": None,
                "accessInfo": access_info or None,
                "contacts": contacts or None,
                "permanentNotes": " | ".join(perm_notes) if perm_notes else None,
                "status": status,
                "statusNote": status_note
            }
            discrepancies.append(f"Business present in reference sheet but not assigned to regular round: {ref_j['name']} ({ref_j['suburb']})")

    businesses_out = []
    for b in round_businesses.values():
        b_clean = {k: v for k, v in b.items() if v is not None}
        businesses_out.append(b_clean)
        if b["name"] == "Xs Espresso Minchinbury" and b["suburb"] == "Minchinbury":
            alias_b = dict(b_clean)
            alias_b["id"] = "biz_xs_exspresso_minchinbury"
            businesses_out.append(alias_b)

    seed_file = {
        "rounds": rounds_out,
        "businesses": businesses_out,
        "roundEntries": round_entries_out,
        "settings": {
            "contractorShare": 0.7,
            "allowedEmails": [
                "suttonswindowcleaning@gmail.com",
                "webertyrodrigues@outlook.com"
            ]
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
