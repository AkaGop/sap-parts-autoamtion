"""Writes react-app/tests/fixtures/python/stepan_pdfplumber.json: pdfplumber text lines and words of the Stepan
sample (the Python quote reader's input), golden data for the TypeScript extract layer. Run from the repo root:
    python -I tools/python-parity/gen_pdf_words.py
"""
import json
from pathlib import Path

import pdfplumber

ROOT = Path(__file__).resolve().parents[2]
src = ROOT / "samples/quotes/Stepan offer 16621-1.pdf"
pages = []
with pdfplumber.open(src) as pdf:
    for p in pdf.pages:
        words = [{k: (round(w[k], 2) if isinstance(w[k], float) else w[k]) for k in ("text", "x0", "x1", "top", "bottom")}
                 for w in p.extract_words(keep_blank_chars=False)]
        pages.append({"width": float(p.width), "height": float(p.height),
                      "lines": (p.extract_text() or "").split("\n"), "words": words})
dest = ROOT / "react-app/tests/fixtures/python/stepan_pdfplumber.json"
dest.write_text(json.dumps({"source": f"pdfplumber {pdfplumber.__version__}", "pages": pages},
                           ensure_ascii=False, indent=1), encoding="utf-8")
print(dest)
