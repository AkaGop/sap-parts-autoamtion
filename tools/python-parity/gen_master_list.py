"""Writes react-app/tests/fixtures/python/master_list.json: the Python master_list.build_entry for parts (the seed
parts and a few edge cases), _num and manufacturer_from_use_for, with the real supplier master list; and whether
master_list.append_to_excel can keep adding rows to the file the app's "Export to Excel" writes
(react-app/tests/fixtures/export/master_list_sample.xlsx, made by UPDATE_FIXTURES=1 npx vitest run tests/data/m5-4.test.ts).
Run from the repo root:  python -I tools/python-parity/gen_master_list.py <path to SAP_Projects> <temp dir>
"""
import datetime as dt
import json
import shutil
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1])
TMP = Path(sys.argv[2])
sys.path.insert(0, str(SRC))
import Spare_Part_Creator as core  # noqa: E402
import master_list as ml  # noqa: E402

REF = ROOT / "samples/reference"
smaster, _ = core.load_supplier_master({"supplier_master_file": str(REF / "Supplier_Master_List.xlsx")},
                                       REF / "SP_input_template.xlsx")
seed = json.loads((ROOT / "react-app/public/seed/seed.json").read_text("utf-8"))["entities"]


def to_row(p):
    """partToRow (react-app/src/domain/sap-values.ts) + the quote fields the master list reads."""
    s = lambda v: "" if v is None else v  # noqa: E731
    return {
        "desc_en": s(p.get("desc_en")), "desc_de": s(p.get("desc_de")), "base_uom": s(p.get("base_uom")),
        "material_group": s(p.get("material_group")), "class_name": s(p.get("class_name")),
        "manufacturer_name": s(p.get("manufacturer_name")), "mfr_part_no": s(p.get("mfr_part_no")),
        "manufacturer_no": s(p.get("manufacturer_no")), "country_origin": s(p.get("country_origin")),
        "reorder_point": s(p.get("reorder_point")), "planned_deliv_time": s(p.get("planned_deliv_time")),
        "part_category": s(p.get("part_category")), "price": s(p.get("price")), "moq": s(p.get("moq")),
        "lines": s(p.get("use_for")), "machine": s(p.get("machine")),
        "src_desc": s(p.get("src_desc")), "src_mfr_part": s(p.get("src_mfr_part")), "src_qty": s(p.get("src_qty")),
        "mnt_engineer": s(p.get("mnt_engineer")), "src_ref": s(p.get("src_ref")),
    }


extra = [
    {"desc_en": "Hose 6 mm", "mfr_part_no": "TU0604-BU", "src_mfr_part": "tu 0604 bu", "src_desc": "Polyurethane tube",
     "src_qty": "2,5", "price": "1.234,56", "moq": "20", "planned_deliv_time": "14", "reorder_point": "",
     "part_category": "consumable", "manufacturer_no": "360264", "country_origin": "jp", "use_for": "HIRATA MAG; DSM",
     "mnt_engineer": "Kelly Thomas", "src_ref": "Q-2026-00003 pos. 10", "base_uom": "M"},
    {"desc_en": "Gripper", "mfr_part_no": "HR-1", "src_mfr_part": "HR-9", "price": 410, "moq": None,
     "part_category": "New part", "manufacturer_no": "999999", "use_for": "TECHSENSE / TCM 1,MIRLE", "machine": "HIRATA",
     "planned_deliv_time": 60.0, "reorder_point": 0.5},
    {"desc_en": "Seal", "mfr_part_no": "S-1", "price": "12.5", "planned_deliv_time": "abc", "use_for": "N/A",
     "manufacturer_no": " 360286 "},
]
parts = seed["parts"] + extra
ctxs = {
    "default": {"defaults": {}, "smaster": smaster, "sap_user": "SAPUSER1", "system": "P50", "use_for": "DSM",
                "version": "app", "windows_user": "winuser", "today": dt.date(2026, 12, 2)},
    "names": {"defaults": {"machine_manufacturer_names": "TCM=TCM Corp;HIRATA=Hirata;MIRLE=Mirle"},
              "smaster": smaster, "sap_user": "", "system": "C48", "use_for": "", "version": "",
              "windows_user": "", "today": dt.date(2026, 1, 5)},
}
cases = []
for cname, ctx in ctxs.items():
    for i, p in enumerate(parts):
        e = ml.build_entry(to_row(p), f"60230{i:02d}", ctx)
        e["date"] = e["date"].strftime("%Y-%m-%d")
        cases.append({"ctx": cname, "part": i, "entry": e})
nums = ["", " ", "2", "2.0", "2,5", "1.234,56", "1,234.56", "12.34567", "abc", "1e3", "-3", "0", "  7 ", None, 3, 2.5]
num_cases = [[n, ml._num(n)] for n in nums]
use_for = [["", "HIRATA MAG; DSM", ""], ["HIRATA", "TCM 1, MIRLE/ECP", ""], ["", "hirata mag\nTECHSENSE", ""],
           ["", "DSM; TCM", "TCM=TCM Corp;TC=Short"], ["", "HIRATAX", ""], ["", "MIRLE; MIRLE", ""]]
uf_cases = [[m, l, s, ml.manufacturer_from_use_for(m, l, s or ml_default)] for m, l, s in use_for
            for ml_default in ["HIRATA MAG=Hirata;HIRATA=Hirata;TECHSENSE=Techsense;TCM=TCM;MIRLE=Mirle"]]

compat = None
sample = ROOT / "react-app/tests/fixtures/export/master_list_sample.xlsx"
if sample.exists():
    TMP.mkdir(parents=True, exist_ok=True)
    path = TMP / sample.name
    shutil.copy(sample, path)
    e = ml.build_entry(to_row(extra[0]), "6029999", ctxs["default"])
    first = ml.append_to_excel(path, "Spare Parts List", e)
    again = ml.append_to_excel(path, "Spare Parts List", e)
    ws = openpyxl.load_workbook(path)["Spare Parts List"]
    last = [c.value for c in ws[ws.max_row]]
    compat = {"first": first, "again": again, "rows": ws.max_row, "last_item": last[0], "last_sap": last[15],
              "layout": ml._layout(openpyxl.load_workbook(path)) == ml.DEFAULT_LAYOUT}
dest = ROOT / "react-app/tests/fixtures/python/master_list.json"
dest.write_text(json.dumps({"parts": parts, "cases": cases, "nums": num_cases, "use_for": uf_cases,
                            "compat": compat}, ensure_ascii=False, indent=1, default=str) + "\n", "utf-8")
print(dest, len(cases), "cases; compat:", compat)
