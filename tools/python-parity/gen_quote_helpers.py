"""Writes react-app/tests/fixtures/python/quote_helpers.json: results of the Python quote_extractor helpers (number,
date, unit and delivery parsing, table header detection and column assignment on the Stepan sample words).
Run from the repo root:  python -I tools/python-parity/gen_quote_helpers.py <path to SAP_Projects>
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, sys.argv[1])
import quote_extractor as qe  # noqa: E402

NUMS = ["1.930,00", "43,400", "0,13", "962,90", "1.155,48", "10,00", "96,29", "", "abc", "12-", "1.5*", " 7 ",
        "1,002.00", "721,44", "721.44", "1'002.00", "1.002", "1,002", "12,5", "EUR 12,50", "€5", "-3,20",
        "1.234.567", "0.5", "100", "1,234,567.89", "3.000,5", "$1,200", "1,23", "123,456", "1234,567"]
DELIV = ["4 weeks", "2-3 Wochen", "10 days", "15 working days", "3 months", "30 Days", "ab Lager", "", "1 Monat",
         "6 Arbeitstage", "approx. 8 wks", "5 Tage"]
UNITS = ["pcs.", "Stück", "stk", "ST", "pc", "piece", "ea", "set", "Satz", "m", "kg", "Paar", "l", "Rolle", "", "box",
         "PCE", " each "]
DATES = ["30.09.2026", "1/2/26", "2026-10-30", "2026/01/05", "31.02.2026", "5.6.2026"]
TOKENS = ["962,90", "10,00", "pcs.", "1.155,48", "12", "-5", "1 234", "Art.No.", "12a", "1,2345", "3-"]
gold = json.loads((ROOT / "react-app/tests/fixtures/python/stepan_pdfplumber.json").read_text("utf-8"))
words = gold["pages"][0]["words"]
rows = qe._rows(words)
headers = []
for r in rows:
    h = qe._header(r)
    if h:
        headers.append({"row": [w["text"] for w in r], "cols": [list(c) for c in h]})
cols = headers[0]["cols"] if headers else None
assigned = [{"row": [w["text"] for w in r], "a": qe._assign(r, [tuple(c) for c in cols])} for r in rows] if cols else []
SYN = [  # synthetic header rows (text, x0) to test the role rules
    [("Pos", 30), ("Menge", 60), ("Art.-Nr.", 110), ("Bezeichnung", 180), ("Einzelpreis", 400), ("Gesamtpreis", 480)],
    [("Item", 30), ("Part", 70), ("No.", 92), ("Description", 150), ("Qty", 330), ("Unit", 370), ("Price", 400),
     ("Total", 480)],
    [("Pos.", 30), ("Description", 80), ("Unit", 300), ("price", 330), ("Amount", 450)],
    [("Pos", 30), ("Text", 80), ("Menge", 300)],
    [("Nr.", 30), ("Material", 70), ("Text", 160), ("Preis", 380), ("Rabatt", 430), ("Netto", 480)],
]
syn = []
for row in SYN:
    ws = [{"text": t, "x0": x, "x1": x + 6 * len(t), "top": 100} for t, x in row]
    h = qe._header(ws)
    syn.append({"row": [list(r) for r in row], "cols": [list(c) for c in h] if h else None})
out = {
    "num_de": {s: qe.num(s) for s in NUMS}, "num_en": {s: qe.num(s, "en") for s in NUMS},
    "num_auto": {s: qe.num_auto(s) for s in NUMS}, "is_num": {s: qe._is_num(s) for s in TOKENS + NUMS},
    "delivery": {s: qe.delivery_to_days(s) for s in DELIV}, "unit": {s: qe._unit(s) for s in UNITS},
    "norm_date": {s: qe._norm_date(s) for s in DATES},
    "rows": [[w["text"] for w in r] for r in rows], "headers": headers, "assigned": assigned, "synthetic": syn,
}
dest = ROOT / "react-app/tests/fixtures/python/quote_helpers.json"
dest.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print(dest, len(headers), "headers")
