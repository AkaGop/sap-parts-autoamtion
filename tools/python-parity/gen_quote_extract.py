"""Writes react-app/tests/fixtures/python/quote_extract.json: Python quote_extractor results with 'today' frozen at
2026-12-02 - the Stepan PDF (full extract) and synthetic texts / words for the SCHMID, Hirata and general readers.
Run from the repo root:  python -I tools/python-parity/gen_quote_extract.py <path to SAP_Projects>
"""
import dataclasses
import datetime as real_dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, sys.argv[1])
import quote_extractor as qe  # noqa: E402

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


def as_json(doc):
    d = dataclasses.asdict(doc)
    d.pop("text", None)
    return d


cases = []
stepan = qe.extract(ROOT / "samples/quotes/Stepan offer 16621-1.pdf")
cases.append({"name": "stepan-pdf", "kind": "pdf", "file": "Stepan offer 16621-1.pdf", "result": as_json(stepan)})
for f in sorted((ROOT / "samples/quotes/synthetic").glob("*.pdf")):
    cases.append({"name": f.stem, "kind": "pdf", "file": f"synthetic/{f.name}", "result": as_json(qe.extract(f))})
for f in sorted((ROOT / "samples/quotes/synthetic").glob("*.xlsx")):
    cases.append({"name": f.stem, "kind": "spl", "file": f"synthetic/{f.name}",
                  "result": [as_json(d) for d in qe.parse_spare_part_list(f)]})

extra = Path(__file__).with_name("quote_cases.json")
if extra.exists():
    for c in json.loads(extra.read_text("utf-8")):
        doc = qe.Document(file=c["file"])
        words = c.get("words") or [[]]
        text = c.get("text") or "\n".join(" ".join(w["text"] for w in r) for r in [words[0]])
        doc.text = text
        if len(text.strip()) < 50:  # same as qe.extract
            doc.notes.append("no text in PDF (scanned image?) - needs OCR, not extracted")
            cases.append({"name": c["name"], "kind": "text", "file": c["file"], "text": text, "words": words,
                          "result": as_json(doc)})
            continue
        for test, parser in qe.PARSERS:
            if test(text):
                parser(doc, text, words)
                break
        else:
            qe.parse_generic(doc, text, words)
            if not doc.lines:
                doc.layout = "UNKNOWN layout"
                doc.notes.append("no quote table found - please send this PDF so the reader can learn the layout")
        if doc.delivery_text and doc.delivery_days is None:
            doc.delivery_days = qe.delivery_to_days(doc.delivery_text)
        qe.check(doc)
        cases.append({"name": c["name"], "kind": "text", "file": c["file"], "text": text, "words": words,
                      "result": as_json(doc)})
dest = ROOT / "react-app/tests/fixtures/python/quote_extract.json"
dest.write_text(json.dumps({"today": TODAY.isoformat(), "cases": cases}, ensure_ascii=False, indent=1), "utf-8")
print(dest, len(cases), "cases")
