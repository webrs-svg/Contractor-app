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

    for s_name, path in sheet_files.items():
        if not path.startswith('xl/'): path = 'xl/' + path
        root = ET.fromstring(z.read(path))
        print(f"\n=================== {s_name} (Bottom Notes) ===================")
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
            text = ' | '.join([f"{k}:{v}" for k, v in cells.items() if v is not None])
            if any(w in text.lower() for w in ['lockbox', 'alarm', 'contact', 'poc', 'key', 'code', 'note:', 'access', 'door', 'call']):
                print(f"R{r_idx:02d}: {text}")
