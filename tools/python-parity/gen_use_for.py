"""Writes react-app/tests/fixtures/python/use_for.json: the Python tool's expand_lines results on the real
Tool_lines.xlsx for a fixed list of inputs. Run once from the repo root when the Python rules change:
    python tools/python-parity/gen_use_for.py <path to SAP_Projects>
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, sys.argv[1])
import Spare_Part_Creator as spc  # noqa: E402

lines, msg = spc.load_tool_lines({"tool_lines_file": str(ROOT / "samples/reference/Tool_lines.xlsx")}, ROOT)
INPUTS = [
    "", "dsm", "DSM; ECP", "ecp, dsm, DSM", "dsm ecp fet", "N/A", "n/a", "NA", "N.A.", "na; dsm",
    "HIRATA", "hirata mag", "HIRATA MAG; DSM", "DSM HIRATA MAG ECP", "Techsense", "TCM, MIRLE",
    "DSM/ECP", "dsm/ecp/fet", "unknown line", "XYZ123", "  dsm  ;  ;  ecp  ", "dsm\necp",
]
# every group name and its short alias, plus a mix
for alias, (name, codes) in sorted(lines.groups.items()):
    INPUTS += [name, alias, f"{name}; DSM", alias.upper()]
INPUTS += [f"{c.lower()}" for c in list(lines)[:40]]
out = {
    "source": "Spare_Part_Creator.expand_lines + load_tool_lines (Python tool)",
    "message": msg,
    "lines": dict(lines),
    "groups": {k: [v[0], v[1]] for k, v in lines.groups.items()},
    "cases": [{"input": i, "output": spc.expand_lines(i, lines)} for i in dict.fromkeys(INPUTS)],
}
target = ROOT / "react-app/tests/fixtures/python/use_for.json"
target.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print(msg, "-", len(out["cases"]), "cases ->", target)
