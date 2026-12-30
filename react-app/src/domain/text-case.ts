/**
 * Tidy supplier descriptions (M7.5, decision 73): "BOTTOM FRAME" and "Finger left" -> "Bottom Frame", "Finger Left".
 * Codes stay as written: words with digits (M8, 24V, DIN912, A3x8), known abbreviations (RFID, PCB, SUS ...),
 * and words with a capital inside (iPad, McMaster). Pieces joined by - / + . are handled one by one.
 */
export const KEEP_UPPER = new Set([
  "AC",
  "DC",
  "ID",
  "OD",
  "IR",
  "UV",
  "NC",
  "PE",
  "PP",
  "PU",
  "PA",
  "PC",
  "PVC",
  "PTFE",
  "PEEK",
  "POM",
  "PET",
  "EPDM",
  "NBR",
  "FKM",
  "SUS",
  "SS",
  "PCB",
  "PCBA",
  "LED",
  "LCD",
  "PLC",
  "CPU",
  "USB",
  "RFID",
  "HMI",
  "IO",
  "I/O",
  "SMD",
  "SMT",
  "CNC",
  "ESD",
  "UPS",
  "VFD",
  "AT&S",
  "ECL",
  "OEM",
  "ISO",
  "DIN",
  "JIS",
  "NPT",
  "BSP",
  "PNP",
  "NPN",
  "IP65",
  "VDC",
  "VAC",
]);

/** Letters only, all capitals (with & allowed, e.g. AT&S). */
const ALL_CAPS = /^[A-Z&]+$/;

function tidyPiece(p: string): string {
  if (!/[A-Za-z]/.test(p)) return p;
  if (/\d/.test(p)) return p; // codes: M8, 24V, DIN912
  const up = p.toUpperCase();
  if (KEEP_UPPER.has(up)) return up;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p.slice(1))) return p; // iPad, McMaster
  if (ALL_CAPS.test(p) || /^[a-z]/.test(p) || /^[A-Z][a-z]/.test(p))
    return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
  return p;
}

export function tidyCase(text: string | null | undefined): string {
  if (!text) return text ?? "";
  return text
    .split(/(\s+)/)
    .map((w) =>
      /^\s+$/.test(w)
        ? w
        : KEEP_UPPER.has(w.toUpperCase())
          ? w.toUpperCase()
          : w
              .split(/([-/+.,()])/)
              .map(tidyPiece)
              .join(""),
    )
    .join("");
}
