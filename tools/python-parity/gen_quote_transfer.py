"""Writes react-app/tests/fixtures/python/quote_transfer.json: what Python quote_transfer.export_to_fill makes of
every line of the sample quotes (all ticked 'Take (Y)'), i.e. the prefilled To-fill rows and the skipped lines.
Run from the repo root:  python -I tools/python-parity/gen_quote_transfer.py <path to SAP_Projects> <empty temp dir>
"""
import datetime as real_dt
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1])
TMP = Path(sys.argv[2])
sys.path.insert(0, str(SRC))
import openpyxl  # noqa: E402
import quote_extractor as qe  # noqa: E402
import quote_transfer as qt  # noqa: E402

TODAY = real_dt.date(2026, 12, 2)


class FrozenDate(real_dt.date):
    @classmethod
    def today(cls):
        return TODAY


class FakeDt:
    date = FrozenDate
    datetime = real_dt.datetime
    timedelta = real_dt.timedelta


qe.dt = FakeDt
for f in SRC.iterdir():
    if f.suffix in (".xlsx", ".txt") and not f.name.startswith(("Quotes_extracted", "To_fill")):
        shutil.copy(f, TMP / f.name)

docs = [qe.extract(ROOT / "samples/quotes/Stepan offer 16621-1.pdf")]
docs += [qe.extract(f) for f in sorted((ROOT / "samples/quotes/synthetic").glob("*.pdf"))]
for f in sorted((ROOT / "samples/quotes/synthetic").glob("*.xlsx")):
    docs += qe.parse_spare_part_list(f)
quotes = TMP / "Quotes_extracted_test.xlsx"
qe.write_excel(docs, quotes, qe.load_rates(), qe.ClassHints(SRC / "Material_Code.xlsx"))
wb = openpyxl.load_workbook(quotes)
ws = wb["Lines"]
head = {c.value: i + 1 for i, c in enumerate(ws[1])}
lines = []
for r in range(2, ws.max_row + 1):
    ws.cell(r, 1).value = "Y"
    lines.append({"row": r, "file": ws.cell(r, head["Source file"]).value, "item": str(ws.cell(r, head["Item"]).value or ""),
                  "supplier_part_no": ws.cell(r, head["Supplier part no."]).value or "",
                  "class_suggestion": ws.cell(r, head["Class suggestion"]).value or "",
                  "class_alternatives": ws.cell(r, head["Class alternatives"]).value or ""})
wb.save(quotes)

out = TMP / "To_fill_test.xlsx"
qt.export_to_fill(quotes, TMP / "SP_input_template.xlsx", out, log=lambda *a: None)
skipped = {}
wb = openpyxl.load_workbook(quotes)
ws = wb["Lines"]
for ln in lines:
    v = ws.cell(ln["row"], head["Transferred to Parts"]).value or ""
    ln["transferred"] = v if not v.startswith("To fill") else "To fill"
rows = []
fw = openpyxl.load_workbook(out)["To fill"]
for r in range(2, fw.max_row + 1):
    d = {k: fw.cell(r, qt.FCOL[k]).value for k, *_x in qt.FILL_COLUMNS}
    if not d["id"]:
        continue
    d.pop("quote_file", None)
    rows.append(d)
dest = ROOT / "react-app/tests/fixtures/python/quote_transfer.json"
dest.write_text(json.dumps({"today": TODAY.isoformat(), "lines": lines, "rows": rows}, ensure_ascii=False, indent=1,
                           default=str), "utf-8")
print(dest, len(lines), "lines", len(rows), "rows")
