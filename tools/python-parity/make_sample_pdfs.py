"""Writes synthetic quote PDFs to samples/quotes/synthetic/ (made-up data in the layouts of the Python readers -
SCHMID, Hirata, a German table layout like SAT Electronic, an English block layout, an unknown layout and a page
without text). They feed the end-to-end parity test: pdfplumber + Python vs pdf.js + TypeScript.
Run from the repo root:  python -I tools/python-parity/make_sample_pdfs.py
"""
from pathlib import Path

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

OUT = Path(__file__).resolve().parents[2] / "samples/quotes/synthetic"
OUT.mkdir(parents=True, exist_ok=True)
W, H = A4


def pdf(name, pages, size=9):
    c = canvas.Canvas(str(OUT / name), pagesize=A4)
    c.setTitle(name)
    for rows in pages:
        y = H - 50
        for row in rows:
            if row == "":
                y -= 14
                continue
            for x, text, *align in row:
                c.setFont("Helvetica", size)
                if align and align[0] == "r":
                    c.drawRightString(x, y, text)
                else:
                    c.drawString(x, y, text)
            y -= 12
        c.showPage()
    c.save()


def line(text, x=40):
    return [(x, text)]


# ---- SCHMID SAP quotation (text-based reader)
schmid = [
    line("Gebr. SCHMID GmbH - Robert-Bosch-Str. 32-36 - 72250 Freudenstadt"),
    line("Quotation"),
    [(40, "Doc.No./Date"), (200, "Delivery"), (330, "Validity")],
    [(40, "20261234 / 15.09.2026"), (200, "8 weeks after order"), (330, "15.09.2026 to 15.12.2026")],
    "",
    line("Item Material Description Quantity Price Value in EUR"),
    line("000010 4711-0815 Transport roller D30x400"),
    line("4,00 PC 125,50 EUR ea. 1 PC 502,00"),
    line("Customer material no. 40001234"),
    line("000020 4711-0999 Drive belt HTD 5M-450"),
    line("10,00 PC 12,30 EUR ea. 1 PC 123,00"),
    line("000030 4712-0001 Sensor bracket complete with screws and nuts"),
    line("2,00 PC 1.250,00 EUR ea. 10 PC 250,00"),
    "",
    line("Items total 875,00"),
    line("Cust. discount 5,00- %"),
    line("Final amount 831,25"),
]
pdf("SCHMID quotation 20261234.pdf", [schmid])

# ---- Hirata parts price list (word positions)
hira_rows = [
    ("MagazineBody", "01", "BOTTOM FRAME", "320-A272-M04-101", "43,400", "1"),
    ("MagazineBody", "02", "TOP FRAME", "320-A272-M04-102", "42,800", "1"),
    ("MagazineBody", "08", "Pad Cover", "320-A247-M01-108", "1,800", "6"),
    ("MagazineBody", "12", "Center Guide", "320-A272-M04-112", "4,000", "25"),
    ("MagazineBody", "0B", "RFID", "V680S-D2KF67M", "11,800", "1"),
    ("MagazineBody", "0F", "SPRING", "BUY12-55", "6,100", "1"),
    ("MagazineBody", "0M", "Brass spacer", "CB-520E", "5,200", "50*"),
]
hira_rows2 = [
    ("Gripper", "0P", "PARALLEL PIN", "A3x8 SUS", "200", "50"),
    ("Gripper", "1A", "Finger left", "HR-GF-220L", "18,500", "2"),
]


def hrow(r):
    return [(40, r[0]), (120, r[1]), (150, r[2]), (320, r[3]), (500, r[4], "r"), (555, r[5], "r")]


hirata1 = [
    line("Quote for Magazine Parts List"),
    [(40, "TO: AT&S Austria Technologie & Systemtechnik Aktiengesellschaft"), (400, "Ref. No: HRE-62A-0070A")],
    line("Date: 2024/11/27"),
    "",
    [(40, "Category"), (120, "No."), (150, "Name"), (320, "Model Number"), (460, "Unit Price"), (540, "MOQ")],
] + [hrow(r) for r in hira_rows] + ["", line("All prices in Japanese Yen. The shipping term is FCA Japan.")]
hirata2 = [line("Quote for Magazine Parts List (continued)"), ""] + [hrow(r) for r in hira_rows2] + [
    [(552, "*")], line("* MOQ set by the manufacturer")]
pdf("Hirata Quote for Magazine Parts List.pdf", [hirata1, hirata2])

# ---- German table layout (general reader, table columns), like SAT Electronic
def item(pos, part, desc, ep, gp, rab, tot):
    return [(32, pos), (60, "1"), (70, "Stück"), (105, part), (165, desc), (392, ep, "r"), (442, gp, "r"),
            (492, rab, "r"), (552, tot, "r")]


head = [(32, "Pos."), (60, "Menge"), (105, "Art.-Nr."), (165, "Beschreibung"), (288, "Unverbindliches"),
        (357, "Einzelpreis"), (405, "Gesamtpreis"), (465, "Rabatt"), (530, "Total")]
sat1 = [
    line("SAT Muster GmbH"),
    line("Gewerbestrasse 4 83043 Bad Aibling Deutschland"),
    line("Angebot OF019810"),
    [(40, "Kunde: DEB0009"), (330, "Datum : 15.10.2026")],
    [(330, "Angebot ist gültig bis: 12.11.2026")],
    [(330, "Zahlungsbedingung : 30 Tage netto")],
    [(330, "Lieferbedingungen : FCA (Incoterms 2020)")],
    "",
    head,
    [(32, "Lieferdatum")],
    line("For PK-Line S/N: 553-23", 32),
    item("1", "2200825B1", "Power Lock Retainer Assy 3inch - right -", "1.002,00", "1.002,00", "280,56", "721,44"),
    line("Country of origin: Japan", 105),
    line("HS: 84799070", 105),
    item("2", "2200825B2", "Power Lock Retainer Assy 3inch - left -", "1.002,00", "1.002,00", "280,56", "721,44"),
    line("Country of origin: Japan", 105),
    line("HS: 84799070", 105),
    line("For MP-Line S/N: 600-4", 32),
    item("3", "2200825B1", "Power Lock Retainer Assy 3inch - right -", "1.002,00", "1.002,00", "280,56", "721,44"),
    line("Country of origin: Japan", 105),
    line("HS: 84799070", 105),
    "",
    line("Fortsetzung.....2.164,32", 32),
    line("tel +49 8061 35 06 0 Sparkasse Rosenheim", 32),
]
sat2 = [
    line("SAT Muster GmbH"),
    line("Angebot OF019810"),
    "",
    head,
    [(32, "Lieferdatum")],
    item("4", "2200825B2", "Power Lock Retainer Assy 3inch - left -", "1.002,00", "1.002,00", "280,56", "721,44"),
    line("Country of origin: Japan", 105),
    line("HS: 84799070", 105),
    line("Artikel lagernd - Zwischenverkauf vorbehalten", 32),
    "",
    line("Gesamtbetrag € ohne MwSt. 2.885,76", 32),
    line("MwSt.-Betrag 0,00", 32),
]
pdf("SAT Angebot OF019810.pdf", [sat1, sat2])

# ---- English block layout (general reader, item blocks): no recognisable header row
blocks = [
    line("Clean Air Instruments Ltd."),
    line("Unit 4, Science Park, Cambridge CB4 0WS"),
    line("Quotation No. Q-2026-0042"),
    line("Date: 05.11.2026"),
    line("Valid until 05.12.2026"),
    line("Delivery time: 4 weeks"),
    "",
    [(40, "1"), (70, "RM-2301P-1"), (150, "Particle counter calibration"), (380, "2"), (395, "pcs"), (480, "125.00", "r"), (555, "250.00", "r")],
    [(150, "incl. certificate")],
    [(40, "2"), (70, "UM-27100A"), (150, "Vacuum pump with exhaust filter"), (380, "1"), (395, "pcs"), (480, "780.00", "r"), (555, "780.00", "r")],
    [(150, "VP-27100-A")],
    [(40, "3"), (70, "AS-99086"), (150, "Terminal block plug"), (380, "10"), (395, "pcs"), (480, "4.50", "r"), (555, "45.00", "r")],
    "",
    line("Net total 1,075.00"),
    line("Payment terms: 30 days net"),
]
pdf("Clean Air quotation Q-2026-0042.pdf", [blocks])

# ---- unknown layout (no table) and a page without text
pdf("Letter without table.pdf", [[line("Mustermann Handels GmbH"), line("Dear customer,"),
                                   line("thank you for your interest. We will send our offer next week."),
                                   line("Kind regards, the sales team of Mustermann Handels GmbH")]])
c = canvas.Canvas(str(OUT / "Scanned page.pdf"), pagesize=A4)
c.rect(50, 50, 400, 600)
c.showPage()
c.save()
print(sorted(p.name for p in OUT.iterdir()))

# ---- AT&S spare part list (Excel template F.HTB_ICS.MT-05E), made-up rows
import datetime as _dt  # noqa: E402

import openpyxl  # noqa: E402

wb = openpyxl.Workbook()
rv = wb.active
rv.title = "Revision"
rv.append(["Spare part list"])
rv.append(["Document Number: F.HTB_ICS.MT-05E-0815"])
rv.append(["Version", "Date", "Change"])
rv.append([1, _dt.datetime(2026, 3, 2), "first issue"])
rv.append([2, _dt.datetime(2026, 9, 14), "prices updated"])
ws = wb.create_sheet("Spare Parts List")
ws.append(["#", "SAP Material Number", "Spare Part Description", "Spare Part Supplier", "Supplier Spare Part Number",
           "Manufacturer", "Manufacturer Spare Part Number", "Country of Origin", "Unit", "Price", "Currency",
           "Lead time (days)", "MOQ"])
rows = [
    [1, None, "Suction cup", "Hirata Corporation", "320-A272-M04-201", "Hirata", "320-A272-M04-201", "Japan", "pc", 4300,
     "¥", 60, 2],
    [2, "40001234", "Timing belt", "Hirata Corporation", "320-A272-M04-202", "Gates", "5M-450-15", "Japan", "pc", 2100,
     "JPY", "8 weeks", 1],
    [3, None, "Suction cup", "Hirata Corporation", "320-A272-M04-203", "Hirata", "320-A272-M04-203", "Japan", "pc", 4500,
     "¥", 60, 2],
    [4, None, "Gripper kit", "SAT Muster GmbH", "2200825B1\n2200825B2", "SAT", "2200825B1", "Germany", "set", "1,002.00",
     "€", "4 Wochen", 1],
    [5, None, "Sensor（M12）・PNP", "SAT Muster GmbH", "IFM-IGS-12", "ifm", "IGS-12", "Germany", "pc", 89.5, "EUR", 10,
     None],
    [None, None, None, None, None, None, None, None, None, None, None, None, None],
]
for r in rows:
    ws.append(r)
wb.save(OUT / "AT&S spare part list F.HTB_ICS.MT-05E-0815.xlsx")
print("spare part list written")
