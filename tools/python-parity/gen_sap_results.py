"""Writes the files the Python Spare_Part_Creator gives back after an SAP run, from the app's export sample
(react-app/tests/fixtures/export/SP_input_sample.xlsx): the results are written with the real Workbook.write
(the same call process() makes after each SAP step) and saved with openpyxl, like the tool does.
  SP_input_results_mixed.xlsx   row 2 OK (6023001), row 3 ERROR
  SP_input_results_all.xlsx     row 2 OK (6023001), row 3 PARTIAL with number 6023002 (PO text missing)
  SP_input_results_dup.xlsx     row 2 DUPLICATE, row 3 not processed
Run from the repo root:  python -I tools/python-parity/gen_sap_results.py <path to SAP_Projects> <temp dir>
"""
import shutil
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1])
TMP = Path(sys.argv[2])
sys.path.insert(0, str(SRC))
import Spare_Part_Creator as core  # noqa: E402

OUT = ROOT / "react-app/tests/fixtures/export"
SAMPLE = OUT / "SP_input_sample.xlsx"
OK = core.OK
CASES = {
    "mixed": {2: dict(out_matnr="6023001", out_main=OK, out_new=OK, out_unv=OK, out_status=OK,
                      out_time="2026-12-03 09:15", out_message="Use for: AOI (3 characters)"),
              3: dict(out_status="ERROR", out_time="2026-12-03 09:17",
                      out_message="Basic data 1: material group 3602 not allowed for this material type")},
    "all": {2: dict(out_matnr="6023001", out_main=OK, out_new=OK, out_unv=OK, out_status=OK,
                    out_time="2026-12-03 09:15", out_message=""),
            3: dict(out_matnr="6023002", out_main=OK, out_new=OK, out_unv=OK, out_status="PARTIAL",
                    out_time="2026-12-03 09:18", out_message="PO TEXT MISSING IN SAP - add it in MM02")},
    "dup": {2: dict(out_status="DUPLICATE", out_time="2026-12-03 09:15",
                    out_message="Already in SAP: 6011111 E3Z-D61 | To create it anyway put Y in 'Create even if found in SAP'")},
}
TMP.mkdir(parents=True, exist_ok=True)
for name, rows in CASES.items():
    path = TMP / f"SP_input_results_{name}.xlsx"
    shutil.copy(SAMPLE, path)
    wb = core.Workbook(path)
    for rnum, vals in rows.items():
        wb.write(rnum, **vals)
    wb.wb.save(path)
    assert openpyxl.load_workbook(path).properties.subject == openpyxl.load_workbook(SAMPLE).properties.subject
    shutil.copy(path, OUT / path.name)
    print(f"Written {OUT / path.name}")
