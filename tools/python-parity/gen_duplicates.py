"""Writes react-app/tests/fixtures/python/duplicates.json: the Python DuplicateChecker.check results for a fixed
list of parts against a small material list. SAP's F4 search help is replaced by a fake that matches like F4
('*' = any characters, whole field, no case). Run from the repo root:
    python -I tools/python-parity/gen_duplicates.py <path to SAP_Projects>
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, sys.argv[1])
import Spare_Part_Creator as spc  # noqa: E402

DC = spc.DuplicateChecker
# matnr, manufacturer part number, supplier number, description
MATERIALS = [
    ["40001234", "6205-2RSH", "365006", "Deep groove ball bearing 6205-2RS"],
    ["40001235", "6205-2RSH/C3", "365006", "Deep groove ball bearing 6205-2RS C3"],
    ["40001236", "320-A247-M01-108", "360286", "Gripper finger left"],
    ["40001237", "320A272M04101", "360286", "Gripper finger right"],
    ["40001238", "6005ZZ-C3", "", "Ball bearing 6005ZZ C3"],
    ["40001239", "", "", "SPRING BUY12-55"],
    ["40001240", "", "", "BEARING 6201ZZ-C3"],
    ["40001241", "DSBC-32-100-PPVA-N3", "300100", "Pneumatic cylinder DSBC-32-100"],
    ["40001242", "162-674", "301234", "M12 Inductive Sensor"],
    ["40001243", "IGS-12", "301234", "M12 inductive sensor PNP"],
    ["40001244", "", "", "Inductive Sensor M18"],
    ["40001245", "XS612B1PAL2", "", "Inductive proximity sensor M12"],
    ["40001246", "TS-100", "", "Timing belt HTD 5M-450"],
    ["40001247", "TS-101", "", "Timing belt HTD 5M-500"],
    ["40001248", "TS-102", "", "Timing belt HTD 8M-800"],
    ["40001249", "TS-103", "", "Timing belt HTD 3M-201"],
    ["40001250", "TS-104", "", "Timing belt HTD 5M-1000"],
    ["40001251", "TS-105", "", "Timing belt HTD 5M-600"],
    ["40001252", "TS-106", "", "Timing belt HTD 5M-700"],
    ["40001253", "AW20-02BG", "302000", "Pressure regulator AW20"],
    ["40001254", "aw20-02bg", "", "pressure regulator aw20  "],
    ["40001255", "ABC", "", "Cover plate"],
]


def f4(pattern: str, value: str) -> bool:
    if not value:
        return False
    rx = "".join(".*" if ch == "*" else re.escape(ch) for ch in pattern)
    return re.fullmatch(rx, value, re.I | re.S) is not None


class Fake(DC):
    def __init__(self, defaults):
        self.d = defaults
        self.calls = []

    def search(self, tab_words, field_words, value):
        mfr = tab_words is DC.TAB_MFR
        self.calls.append(("mfr" if mfr else "desc", value))
        hits = []
        for matnr, part, sup, desc in MATERIALS:
            if f4(value, part if mfr else desc):
                cells = [matnr, part, sup, desc] if mfr else [matnr, desc]
                hits.append({"matnr": matnr, "cells": cells, "text": " | ".join(cells)})
        return hits


PARTS = [
    {"mfr_part_no": "6205-2RSH", "manufacturer_no": "365006", "desc_en": "Deep groove ball bearing 6205-2RS"},
    {"mfr_part_no": "6205-2RSH", "manufacturer_no": "0000365006", "desc_en": ""},
    {"mfr_part_no": "6205 2RSH", "manufacturer_no": "", "desc_en": ""},
    {"mfr_part_no": "320A247M01108", "manufacturer_no": "", "desc_en": ""},
    {"mfr_part_no": "320-A272-M04-101", "manufacturer_no": "", "desc_en": ""},
    {"mfr_part_no": "6005ZZ", "manufacturer_no": "", "desc_en": ""},
    {"mfr_part_no": "BUY12-55", "manufacturer_no": "", "desc_en": "Spring"},
    {"mfr_part_no": "6201ZZ", "manufacturer_no": "", "desc_en": ""},
    {"mfr_part_no": "", "manufacturer_no": "", "desc_en": "M12 Inductive Sensor"},
    {"mfr_part_no": "", "manufacturer_no": "", "desc_en": "m12  inductive sensor"},
    {"mfr_part_no": "", "manufacturer_no": "", "desc_en": "Inductive sensor"},
    {"mfr_part_no": "", "manufacturer_no": "", "desc_en": "Timing belt HTD 5M-450"},
    {"mfr_part_no": "", "manufacturer_no": "", "desc_en": "Timing belt"},
    {"mfr_part_no": "AW20-02BG", "manufacturer_no": "302000", "desc_en": "Pressure regulator AW20"},
    {"mfr_part_no": "DSBC-32-100", "manufacturer_no": "", "desc_en": "Pneumatic cylinder"},
    {"mfr_part_no": "XYZ-999", "manufacturer_no": "", "desc_en": "Unknown widget holder"},
    {"mfr_part_no": "AB", "manufacturer_no": "", "desc_en": "Cover"},
    {"mfr_part_no": "ABC", "manufacturer_no": "", "desc_en": "Cover plate"},
    {"mfr_part_no": "162-674", "manufacturer_no": "301234", "desc_en": "Sensor"},
    {"mfr_part_no": "", "manufacturer_no": "", "desc_en": ""},
]
MODES = [
    {"duplicate_check_part_no": "STOP", "duplicate_check_description": "STOP",
     "duplicate_check_similar_description": "WARN"},
    {"duplicate_check_part_no": "WARN", "duplicate_check_description": "WARN",
     "duplicate_check_similar_description": "WARN"},
    {"duplicate_check_part_no": "OFF", "duplicate_check_description": "WARN",
     "duplicate_check_similar_description": "OFF"},
    {"duplicate_check_part_no": "WARN", "duplicate_check_description": "OFF",
     "duplicate_check_similar_description": "OFF"},
]
cases = []
for modes in MODES:
    for p in PARTS:
        fake = Fake(modes)
        stop, warn = fake.check(dict(p))
        cases.append({"modes": modes, "part": p, "stop": stop, "warn": warn, "searches": fake.calls})
helpers = {
    "alnum": {s: DC.alnum(s) for s in ["6205-2rsh", "", "a b/c", "Äb1"]},
    "chunks": {s: DC.chunks(s) for s in ["320-A247-M01-108", "6005ZZ", "", "--"]},
    "part_patterns": {s: DC.part_patterns(s) for s in ["320-A247-M01-108", "6005ZZ", "ABC", "  x-1 ", ""]},
    "desc_pattern": {s: DC.desc_pattern(s) for s in ["M12 Inductive Sensor", "Ab cd", "Kühler groß x", "", "a1b2c3 x yz9"]},
}
out = {"source": "Spare_Part_Creator.DuplicateChecker.check with a fake F4 search", "materials": MATERIALS,
       "helpers": helpers, "cases": cases}
dest = ROOT / "react-app/tests/fixtures/python/duplicates.json"
dest.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"{len(cases)} cases -> {dest}")
