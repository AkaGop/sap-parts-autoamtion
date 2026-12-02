"""Writes react-app/tests/fixtures/python/translate.json: the Python de_translator (glossary part, no local AI)
results on the real Glossary_EN_DE.xlsx for a fixed list of English descriptions, plus is_code cases and the
effective glossary (built-in starter terms + Excel). Run from the repo root:
    python -I tools/python-parity/gen_translate.py <path to SAP_Projects>
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, sys.argv[1])
import de_translator as dt  # noqa: E402

t = dt.Translator(ROOT / "samples/reference/Glossary_EN_DE.xlsx")
INPUTS = [
    "", "   ", "M12 Inductive Sensor", "Pneumatic cylinder DSBC-32-100", "Pressure regulator AW20",
    "Energy chain link E2.15", "Safety relay PNOZ s4", "Deep groove ball bearing 6205-2RS", "Diaphragm pump PD-25",
    "Shaft seal ring 40x62x7", "Photoelectric sensor E3Z-D61", "Ball valve DN15 PVC", "Timing belt HTD 5M-450",
    "Filter cartridge 10 inch 5 µm", "Gear motor 0.37 kW", "Fuse terminal block UK 5-HESI",
    "Robot gripper finger set", "LEFT GRIPPER", "gripper left", "upper cover plate right",
    "TEMP.PROBE/MAZ/SS/2xPt100/L=200", "Temp.probe/MAZ/SS", "PAD COVER", "pad cover", "Pad Cover",
    "bearings", "Screws M6x20", "chain wheel", "chain", "CHAIN WHEEL Z=17", "stainless steel cover plate",
    "PVC-DG ball valve", "SUS-304 bolt", "o-ring 20x2 EPDM", "Hose (PU) 8mm", "Cover, protective",
    "aluminium-steel bracket", "steel-xyz bracket", "unknown widget", "Widget holder XYZ-12",
    "Stainless steel complete temperature sensor and controller unit", "very long stainless steel temperature probe with cable and plug",
    "Magazine guide roller", "magazine   guide roller", "Spring holder A", "Ball screw", "CAM FOLLOWER CF10",
    "2 phase stepping motor", "spur gears", "cover plates", "glass", "class", "Screen printing cylin. 300 mesh",
    "screw/nut/washer", "cpl.", "Kit cpl.", "ID 20 OD 30", "DC 24V relay", "LED lamp", "rfid reader",
    "Ventil 1/2\"", "black rubber pad", "1x2x3", "ÄÖÜ cover", "set screw M4", "Handle, black",
]
for r in list(t.learned)[:7]:
    INPUTS.append(r.title())
cases = []
for en in dict.fromkeys(INPUTS):
    tr = t.translate(en)
    cases.append({"en": en, "text": tr.text, "source": tr.source, "note": tr.note, "unknown": tr.unknown})
codes = ["2xPt100", "L=200", "SS", "MAZ", "EPDM", "PVC-DG", "SUS-304", "-", "/", "Cover", "cover", "ABCD", "AbC",
         "pvc", "(PTFE)", "M6x20", "", "ÄÖ", "ß", "Ab-12", "abc-def", "LED,", "x"]
out = {"source": "de_translator.Translator (Python tool, glossary part, no AI)",
       "glossary": t.glossary, "learned": t.learned,
       "starter_only": {k: v for k, v in dt.SEED_GLOSSARY.items()},
       "is_code": [{"tok": c, "code": dt.is_code(c)} for c in codes], "cases": cases}
target = ROOT / "react-app/tests/fixtures/python/translate.json"
target.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(t.glossary), "terms,", len(t.learned), "learned,", len(cases), "cases ->", target)
