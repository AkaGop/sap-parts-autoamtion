import { tidyCase } from "../../src/domain/text-case";

describe("tidyCase (M7.5)", () => {
  it.each([
    ["BOTTOM FRAME", "Bottom Frame"],
    ["TOP FRAME", "Top Frame"],
    ["Finger left", "Finger Left"],
    ["Pad Cover", "Pad Cover"],
    ["PARALLEL PIN", "Parallel Pin"],
    ["RFID", "RFID"],
    ["rfid reader", "RFID Reader"],
    ["A3x8 SUS", "A3x8 SUS"],
    ["M8 SCREW DIN912", "M8 Screw DIN912"],
    ["24V DC MOTOR", "24V DC Motor"],
    ["PCB-HOLDER", "PCB-Holder"],
    ["O-RING NBR 10x2", "O-Ring NBR 10x2"],
    ["iPad holder", "iPad Holder"],
    ["SENSOR (PNP)", "Sensor (PNP)"],
    ["  two  spaces ", "  Two  Spaces "],
    ["", ""],
  ])("%s -> %s", (input, out) => {
    expect(tidyCase(input)).toBe(out);
  });
});
