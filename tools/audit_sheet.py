import zipfile
import re
import xml.etree.ElementTree as ET

EXCEL_PATH = "C:/Users/weber/.gemini/antigravity/brain/aa2cb28b-f9be-42c8-962c-7bc4e218accd/.user_uploaded/media_1791703899136_fccbe50d.xlsx"

with zipfile.ZipFile(EXCEL_PATH, 'r') as z:
    ss_root = ET.fromstring(z.read('xl/sharedStrings.xml'))
    ns = {'ns': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    shared_strings = [''.join([t.text for t in si.findall('.//ns:t', ns) if t.text]) for si in ss_root.findall('.//ns:si', ns)]
    rels_root = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
    rel_map = {r.attrib['Id']: r.attrib['Target'] for r in rels_root}
    wb_root = ET.fromstring(z.read('xl/workbook.xml'))
    sheet_files = {sheet.attrib['name']: rel_map[sheet.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']] for sheet in wb_root.findall('.//ns:sheet', ns)}

    ROUND_INFO = [
        ('MON1', 'Monday WK 1', 6, 31, 'C', 'G', 'D', 'E'),
        ('FRI1', 'Friday WK1', 8, 48, 'B', 'F', 'C', 'D'),
        ('MON2', 'Monday WK 2', 13, 42, 'C', 'G', 'D', 'E'),
        ('FRI2', 'Friday WK 2', 8, 39, 'B', 'F', 'C', 'D'),
        ('MON3', 'Monday WK 3', 6, 35, 'C', 'G', 'D', 'E'),
        ('FRI3', 'Friday WK 3', 8, 44, 'B', 'F', 'C', 'D'),
        ('MON4', 'Monday WK 4', 7, 32, 'B', 'F', 'C', 'D'),
        ('FRI4', 'Friday WK  4', 8, 43, 'B', 'F', 'C', 'D'),
        ('MON5', 'Monday WK 5', 5, 12, 'B', 'F', 'C', 'D'),
        ('FRI5', 'Friday WK  5', 8, 21, 'B', 'F', 'C', 'D'),
        ('MONTHLY1', 'WK 1 Monthly Round', 6, 20, 'B', 'F', 'C', 'D'),
    ]

    print("================ CANDIDATE AUDIT TABLE ================")
    for rid, s_name, start_r, end_r, name_col, amt_col, desc_col, extra_col in ROUND_INFO:
        path = 'xl/' + sheet_files[s_name] if not sheet_files[s_name].startswith('xl/') else sheet_files[s_name]
        root = ET.fromstring(z.read(path))
        rows = {}
        for row in root.findall('.//ns:row', ns):
            r_idx = int(row.attrib.get('r'))
            cells = {}
            for c in row.findall('ns:c', ns):
                col = re.match(r'([A-Z]+)', c.attrib.get('r')).group(1)
                t = c.attrib.get('t')
                v = c.find('ns:v', ns)
                val = v.text if v is not None else None
                if t == 's' and val is not None:
                    val = shared_strings[int(val)]
                cells[col] = val
            rows[r_idx] = cells
        
        for r in range(start_r, end_r + 1):
            if r not in rows:
                continue
            row = rows[r]
            name = row.get(name_col)
            amt = row.get(amt_col)
            desc = row.get(desc_col)
            extra = row.get(extra_col)
            if not name or not amt:
                continue
            
            y_count = 0
            n_count = 0
            other_marks = []
            for col, val in row.items():
                if (len(col) == 1 and col > amt_col and col <= 'Z') or (len(col) == 2):
                    if val is not None:
                        s = str(val).strip()
                        if re.match(r'^[yY]\b', s):
                            y_count += 1
                        elif re.match(r'^[nN]\b', s):
                            n_count += 1
                        elif s:
                            other_marks.append(f"{col}:{s}")
            
            combined = f"{name} {desc} {extra}".lower()
            reasons = []
            if y_count == 0:
                reasons.append(f"0 completions (N={n_count})")
            for w in ['terminat', 'closed', 'fire', 'finish', 'tbc', 'gary', 'dad', 'no longer', 'ask first']:
                if w in combined and w != 'fire':  # skip Nash BBQ & Fire
                    reasons.append(f"note '{w}'")
                elif w == 'fire' and 'nash' not in combined:
                    reasons.append(f"note 'fire'")
            
            if reasons:
                o_str = " ".join(other_marks[:3])
                print(f"{rid:<8} | R{r:02d} | {name:<32} | ${amt:<4} | Y={y_count} N={n_count} | Reasons: {'; '.join(reasons)} | Extra: {extra or ''} | Other: {o_str}")
