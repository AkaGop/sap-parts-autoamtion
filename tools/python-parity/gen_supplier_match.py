"""Writes react-app/tests/fixtures/python/supplier_match.json: the Python tool's SupplierMaster.find / best
results on the real Supplier_Master_List.xlsx for a fixed list of names. Run from the repo root:
    python -I tools/python-parity/gen_supplier_match.py <path to SAP_Projects>
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, sys.argv[1])
import Spare_Part_Creator as spc  # noqa: E402

sm, msg = spc.load_supplier_master(
    {"supplier_master_file": str(ROOT / "samples/reference/Supplier_Master_List.xlsx")}, ROOT)
rows = sm.rows
names = ["", "GmbH", "omron", "OMRON", "Hirata", "Hirata Corporation", "HIRATA CORP.", "SAT Electronic GmbH",
         "Festo", "festo ag & co. kg", "SMC", "Siemens", "Schmid", "Gebr. Schmid", "Bürkert", "BUERKERT",
         "Keyence", "Pilz", "Phoenix Contact", "Rittal", "XYZ unknown supplier", "Müller", "DIALOG UR",
         "1A Rohrpost", "Igus", "SICK", "Balluff", "Murrelektronik", "Wago", "Lapp"]
for r in rows[::40]:
    words = r["name"].split()
    names += [r["name"], r["name"].lower(), words[0] if words else "", " ".join(r["_tok"]), r["search"]]
names = list(dict.fromkeys(names))
countries = ["", "AT", "JP", "DE"]
cases = []
for n in names:
    for c in (countries if names.index(n) < 30 else [""]):
        found = sm.find(n, c)
        match, cands = sm.best(n, country=c)
        cases.append({"name": n, "country": c, "find": [x["no"] for x in found],
                      "best": match["no"] if match else None, "candidates": [x["no"] for x in cands]})
pairs = [["Hirata", "Hirata Corporation"], ["OMRON", "Omron Electronics"], ["Festo", "XYZ"]]
for p in pairs:
    match, cands = sm.best(*p)
    cases.append({"names": p, "country": "", "best": match["no"] if match else None,
                  "candidates": [x["no"] for x in cands]})
out = {"source": "Spare_Part_Creator.SupplierMaster.find / best (Python tool)", "message": msg, "cases": cases}
target = ROOT / "react-app/tests/fixtures/python/supplier_match.json"
target.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print(msg, "-", len(cases), "cases ->", target)
