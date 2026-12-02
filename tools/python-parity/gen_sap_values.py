"""Writes react-app/tests/fixtures/python/sap_values.json: what the Python SAP step would enter in MM01 for parts -
SparePartCreator.main_values / valuation_values / po_text_en / po_text_de / char_values, with the Defaults and CharMap
of SP_input_template.xlsx and a few Defaults variants. 'today' frozen at 2026-12-02.
Run from the repo root:  python -I tools/python-parity/gen_sap_values.py <path to SAP_Projects>
"""
import copy
import datetime as real_dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1])
sys.path.insert(0, str(SRC))
import Spare_Part_Creator as core  # noqa: E402


class FrozenDate(real_dt.date):
    @classmethod
    def today(cls):
        return real_dt.date(2026, 12, 2)


class FakeDt:
    date = FrozenDate
    datetime = real_dt.datetime
    timedelta = real_dt.timedelta


core.dt = FakeDt
wb = core.Workbook(SRC / "SP_input_template.xlsx")
TOOL_LINES = core.load_tool_lines(wb.defaults, SRC / "SP_input_template.xlsx")[0]
seed = json.loads((ROOT / "react-app/public/seed/seed.json").read_text("utf-8"))["entities"]
parts = [p for p in seed["parts"]][:16]
parts += [
    {"desc_en": "Hose 6 mm", "desc_de": "", "base_uom": "m", "material_group": "3603 - Line element",
     "class_name": "ECL_B_23060101", "mfr_part_no": "TU0604", "manufacturer_no": "360264", "country_origin": "jp",
     "reorder_point": 2.5, "planned_deliv_time": 14, "part_category": "Consumable", "price": 0.85, "moq": 20,
     "use_for": "N/A", "military": True, "consignment": True, "mrp_controller": "M01", "purchasing_group": "V12",
     "comm_code": "39173200", "po_text_en": "TU0604 hose\nQuote 4711 / 01.01.2026\nblue", "manufacturer_name": "SMC",
     "extra_chars": {"Colour": "blue", "Material Group": "3603", "ECL_BAB1 Length": "100 m"}},
    {"desc_en": "Sensor M12", "desc_de": "Sensor M12", "base_uom": "PCS", "material_group": "3606",
     "class_name": "ECL_B_27279090", "mfr_part_no": "IGS-12", "manufacturer_no": "", "country_origin": "DE",
     "reorder_point": 1, "planned_deliv_time": 10, "part_category": "New part", "price": 1234.5, "moq": None,
     "use_for": "", "po_text_de": "Eigener Text", "manufacturer_name": ""},
]


def to_row(p):
    """Same as partToRow in react-app/src/domain/sap-values.ts."""
    s = lambda v: "" if v is None else v  # noqa: E731
    ec = p.get("extra_chars") or {}
    return {
        "desc_en": s(p.get("desc_en")), "desc_de": s(p.get("desc_de")), "base_uom": s(p.get("base_uom")),
        "material_group": s(p.get("material_group")), "class_name": s(p.get("class_name")),
        "manufacturer_name": s(p.get("manufacturer_name")), "mfr_part_no": s(p.get("mfr_part_no")),
        "manufacturer_no": s(p.get("manufacturer_no")), "comm_code": s(p.get("comm_code")),
        "country_origin": s(p.get("country_origin")), "military": "Y" if p.get("military") else "",
        "po_text_en": s(p.get("po_text_en")), "po_text_de": s(p.get("po_text_de")),
        "reorder_point": s(p.get("reorder_point")), "mrp_controller_row": s(p.get("mrp_controller")),
        "consignment": "Y" if p.get("consignment") else "", "planned_deliv_time": s(p.get("planned_deliv_time")),
        "part_category": s(p.get("part_category")), "price": s(p.get("price")),
        "purchasing_group_row": s(p.get("purchasing_group")),
        "extra_chars": "; ".join(f"{k}={v}" for k, v in ec.items()), "moq": s(p.get("moq")),
        "lines": s(p.get("use_for")),
    }


variants = {
    "template": {},
    "po_text_moq": {"moq_use": "PO_TEXT"},
    "min_lot_size": {"moq_use": "MIN_LOT_SIZE", "decimal_separator": "."},
    "class_material_group": {"class_material_group": "Y", "po_text_en_template": "{desc_en} / {mfr_part_no}",
                             "date_format": "YYYY-MM-DD"},
}
cases = []
for vname, extra in variants.items():
    d = dict(wb.defaults)
    d.update(extra)
    cr = core.SparePartCreator(None, d, list(wb.charmap))
    for i, p in enumerate(parts):
        r = to_row(p)
        r["_tool_lines"] = TOOL_LINES
        vals, extra_keys = cr.char_values(r)
        cases.append({
            "variant": vname, "part": i,
            "main": cr.main_values(r), "new": cr.valuation_values(r, "NEW"), "unv": cr.valuation_values(r, "UNV"),
            "po_en": cr.po_text_en(r), "po_de": cr.po_text_de(r),
            "chars": vals, "extra": sorted(extra_keys), "warnings": list(cr.warnings),
        })
        cr.warnings.clear()
dest = ROOT / "react-app/tests/fixtures/python/sap_values.json"
dest.write_text(json.dumps({"defaults": wb.defaults, "charmap": wb.charmap, "variants": variants,
                            "parts": parts, "cases": cases}, ensure_ascii=False, indent=1, default=str), "utf-8")
print(dest, len(cases), "cases")
