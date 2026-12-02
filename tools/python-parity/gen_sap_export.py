"""Writes react-app/tests/fixtures/python/sap_export.json: the Python Spare_Part_Creator '--validate' run on the file
that the app's Export for SAP writes (react-app/tests/fixtures/export/SP_input_sample.xlsx, made by
UPDATE_FIXTURES=1 npx vitest run tests/data/m5-2.test.ts). Three runs: the file alone, the file next to the
reference files (Material_Code.xlsx, Tool_lines.xlsx, ...) as in the user's folder, and with no reference file
found at all (the Classes / Use for list sheets of the exported file only).
Run from the repo root:  python -I tools/python-parity/gen_sap_export.py <path to SAP_Projects> <temp dir>
"""
import argparse
import json
import logging
import shutil
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1])
TMP = Path(sys.argv[2])
sys.path.insert(0, str(SRC))
import Spare_Part_Creator as core  # noqa: E402

SAMPLE = ROOT / "react-app/tests/fixtures/export/SP_input_sample.xlsx"
REF = ROOT / "samples/reference"
logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")


def run(name: str, with_refs: bool, sheets_only: bool = False) -> dict:
    folder = TMP / name
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    path = folder / SAMPLE.name
    shutil.copy(SAMPLE, path)
    if with_refs:
        for f in REF.iterdir():
            if f.name != "SP_input_template.xlsx":
                shutil.copy(f, folder / f.name)
    if sheets_only:                                  # no file found anywhere: the sheets inside the Excel only
        wb = openpyxl.load_workbook(path)
        for row in wb["Defaults"].iter_rows(min_row=2):
            if row[0].value in ("class_list_file", "tool_lines_file", "supplier_master_file", "supplier_list_file"):
                row[1].value = "does_not_exist.xlsx"
        wb.save(path)
    args = argparse.Namespace(excel=str(path), validate=True, rows=None, dry_run=False, check_sap=False,
                              confirm=False, stop_on_error=False)
    summary = core.process(args)
    wb = core.Workbook(path)
    rows = [{"row": rnum, "status": r["out_status"] or None, "message": r["out_message"] or None,
             "desc_en": r["desc_en"]} for rnum, r in wb.rows()]
    summary.pop("file", None)
    return {"name": name, "summary": summary, "rows": rows}


tpl = openpyxl.load_workbook(REF / "SP_input_template.xlsx", read_only=True)
out = openpyxl.load_workbook(SAMPLE, read_only=True)
head = lambda wb: [c.value for c in next(wb["Parts"].iter_rows(min_row=1, max_row=1))]
result = {
    "header_ok": head(tpl) == head(out) and all(h in head(out) for _, h, _ in core.PART_COLUMNS),
    "sheets": out.sheetnames,
    "runs": [run("alone", False), run("with_reference_files", True),
             run("sheets_only", False, sheets_only=True)],
}
dest = ROOT / "react-app/tests/fixtures/python/sap_export.json"
dest.write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n", "utf-8")
print(f"Written {dest}")
