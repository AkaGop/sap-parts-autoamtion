"""Writes react-app/tests/fixtures/python/validate_row.json: the Python tool's validate_row errors (and the cleaned
values it writes back) for a fixed list of good and bad rows, with the real class list, tool lines and supplier
master. Also difflib.get_close_matches cases for the TypeScript port. Run from the repo root:
    python -I tools/python-parity/gen_validate_row.py <path to SAP_Projects>
"""
import difflib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REF = ROOT / "samples/reference"
sys.path.insert(0, sys.argv[1])
import Spare_Part_Creator as spc  # noqa: E402

classes = spc.ClassList.from_file(REF / "Material_Code.xlsx")
lines, _ = spc.load_tool_lines({"tool_lines_file": str(REF / "Tool_lines.xlsx")}, ROOT)
master, _ = spc.load_supplier_master({"supplier_master_file": str(REF / "Supplier_Master_List.xlsx")}, ROOT)
unreadable = sorted(master.extra_nos)[0]
known = master.rows[100]

GOOD = {
    "create": "Y", "desc_en": "M12 inductive sensor", "desc_de": "Induktiver Sensor M12", "base_uom": "PC",
    "material_group": "3606", "class_name": "ECL_B_27371214", "manufacturer_name": known["name"],
    "mfr_part_no": "IME12-04BPSZC0S", "manufacturer_no": known["no"], "comm_code": "85365019",
    "country_origin": "DE", "military": "N", "reorder_point": "2", "consignment": "", "planned_deliv_time": "10",
    "part_category": "New part", "price": "45,50", "moq": "", "lines": "DSM; ECP",
}
VARIANTS = [
    {},
    {"desc_en": ""}, {"desc_de": ""}, {"base_uom": ""}, {"material_group": ""}, {"class_name": ""},
    {"mfr_part_no": ""}, {"manufacturer_no": ""}, {"country_origin": ""}, {"reorder_point": ""},
    {"planned_deliv_time": ""}, {"part_category": ""}, {"price": ""},
    {"desc_en": "A" * 41}, {"desc_de": "Ä" * 40}, {"desc_de": "Ä" * 41}, {"desc_en": "x" * 40},
    {"mfr_part_no": "部品-123"}, {"mfr_part_no": "ABC 123"}, {"mfr_part_no": "abc-123/x_y"},
    {"class_name": "ECL_B_27371214 ECL_B_23050803"}, {"class_name": "ecl b 27371214"},
    {"class_name": "27371214"}, {"class_name": "ACOUSTIC ALARM UNIT / BUZZER"},
    {"class_name": "acoustic alarm unit / buzzer"}, {"class_name": "ACOUSTIC ALARM UNIT / BUZZER  |  ECL_B_27371214"},
    {"class_name": "3-PHASE AC MOTOR  |  ECL_B_27371214"}, {"class_name": "ECL_B_27371215"},
    {"class_name": "ECL_B_99999999"}, {"class_name": "BUZZER"}, {"class_name": "bearing"},
    {"class_name": "ECL_B_1234", "desc_en": "Ball bearing 6204"}, {"class_name": "motor thing"},
    {"class_name": "ECL-B-23050803"}, {"class_name": "xyz", "desc_en": "Angular contact ball bearing"},
    {"lines": ""}, {"lines": "N/A"}, {"lines": "n/a; DSM"}, {"lines": "DMS"}, {"lines": "dsm ecp fet"},
    {"lines": "HIRATA MAG"}, {"lines": "XYZ"}, {"lines": "DSM; ECP; FET; ELP; ENY; ETS; GTM"},
    {"lines": "ecp, dsm"}, {"lines": "QQQQ; DSM"},
    {"manufacturer_no": "1"}, {"manufacturer_no": "999999"}, {"manufacturer_no": unreadable},
    {"manufacturer_no": f"{known['no']} | {known['name']} | {known['country']}"},
    {"manufacturer_no": known["no"], "manufacturer_name": "Totally Different Name"},
    {"manufacturer_no": known["no"], "manufacturer_name": ""},
    {"manufacturer_no": "999999", "manufacturer_name": "Festo"}, {"manufacturer_no": "abc"},
    {"material_group": "3602 - Machine element"}, {"material_group": "3602.0"}, {"material_group": "3699"},
    {"material_group": "machine"},
    {"part_category": "Consumable"}, {"part_category": "neu"}, {"part_category": "verbrauch"},
    {"part_category": "spare"},
    {"country_origin": "jp"}, {"country_origin": "DEU"}, {"country_origin": "D1"},
    {"comm_code": "8536 5019"}, {"comm_code": "12345"}, {"comm_code": "123456789012"}, {"comm_code": "85A36"},
    {"reorder_point": "-1"}, {"reorder_point": "abc"}, {"reorder_point": "0"}, {"price": "0"},
    {"price": "0,00"}, {"price": "-5"}, {"price": "1.234,56"}, {"price": "1,234.56"}, {"price": "x"},
    {"planned_deliv_time": "-3"}, {"planned_deliv_time": "1e2"}, {"moq": "-1"}, {"moq": "five"}, {"moq": "10"},
    {"military": "Y"}, {"military": "ja"}, {"military": "maybe"}, {"consignment": "x"},
    {"consignment": "nope"},
    {"desc_en": "", "desc_de": "", "price": "abc", "lines": "XYZ", "country_origin": "germany"},
]
rows = []
for v in VARIANTS:
    r = dict(GOOD, **v)
    r.update({"_use_for_required": True, "_tool_lines": lines, "_use_for_max": 30,
              "_supplier_master": master, "_supplier_strict": True, "_material_groups": spc.MATERIAL_GROUPS})
    before = {k: r[k] for k in GOOD}
    errs = spc.validate_row(r, classes)
    clean = {k: r[k] for k in ("class_name", "lines", "material_group", "manufacturer_no") if r.get(k) != before[k]}
    rows.append({"row": before, "errors": errs, "clean": clean, "supplier_note": r.get("_supplier_note", "")})
# not strict: unknown supplier is only a warning note
r = dict(GOOD, manufacturer_no="999999", _supplier_master=master, _supplier_strict=False, _tool_lines=lines)
errs = spc.validate_row(r, classes)
rows.append({"row": {k: r[k] for k in GOOD}, "strict": False, "errors": errs, "clean": {},
             "supplier_note": r.get("_supplier_note", "")})

words = ["DSM", "ECP", "FET", "ELP", "ENY", "ETS", "GTM", "HIRATA", "HIRATA MAG", "N/A", "TCM", "MIRLE"]
close = []
for q in ["DMS", "DSN", "EPC", "HIRAT", "HIRATAMAG", "XYZ", "TMC", "MIRL", "E", "", "FTE", "DSMX", "NA"]:
    for cutoff in (0.5, 0.75):
        close.append({"word": q, "possibilities": words, "n": 3, "cutoff": cutoff,
                      "out": difflib.get_close_matches(q, words, n=3, cutoff=cutoff)})
digits = [c[6:] for c in classes.entries]
for q in ["27371215", "2737121", "23050830", "12345678", "270222"]:
    close.append({"word": q, "possibilities": digits, "n": 3, "cutoff": 0.75,
                  "out": difflib.get_close_matches(q, digits, n=3, cutoff=0.75)})
ratios = [{"a": a, "b": b, "ratio": difflib.SequenceMatcher(None, a, b).ratio()}
          for a, b in [("abcd", "bcde"), ("DSM", "DMS"), ("", ""), ("a", ""), ("HIRATA MAG", "HIRATAMAG"),
                       ("private Thread", "private volatile Thread"), ("qabxcd", "abycdf")]]

out = {"source": "Spare_Part_Creator.validate_row (Python tool), difflib", "unreadable": unreadable,
       "known": {"no": known["no"], "name": known["name"], "country": known["country"]},
       "rows": rows, "close": close, "ratios": ratios}
target = ROOT / "react-app/tests/fixtures/python/validate_row.json"
target.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(rows), "rows,", len(close), "close cases ->", target)
