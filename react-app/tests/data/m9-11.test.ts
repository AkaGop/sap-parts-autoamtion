/** M9.11: the SAP script writes the PO text in English and German and leaves one file (decision 97). Reads the text. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { explain, isCheck } from "../../src/domain/sap-log";

const raw = readFileSync(resolve(import.meta.dirname, "../../public/sap-script/create_in_sap.vbs"), "latin1");
const script = raw.replace(/\r\n/g, "\n");
const body = (head: string) => {
  const from = script.indexOf(`\n${head}`);
  expect(from, head).toBeGreaterThan(0);
  return script.slice(from, script.indexOf(`\nEnd ${head.split(" ")[0]}`, from));
};

describe("PO text in English and German", () => {
  it("MM01 writes no PO text; both are written in MM02 after NEW and UNV, English first (recording 2026-12-22)", () => {
    expect(body("Function CreateMain(")).not.toContain("WriteEditor");
    const want = body("Sub EnsurePoTexts(");
    expect(want.indexOf('want("EN")')).toBeLessThan(want.indexOf('want("DE")'));
    const part = body("Function ProcessPart(");
    expect(part.indexOf("EnsurePoTexts p, matnr")).toBeGreaterThan(part.indexOf('matnr, "UNV"'));
    const all = body("Sub EnsurePoTexts(");
    expect(all.indexOf('"MM02"')).toBeLessThan(all.indexOf("SavePoTexts"));
    expect(all.indexOf("SavePoTexts")).toBeLessThan(all.indexOf('"MM03"'));
  });

  it("uses the fields of the user's recording", () => {
    expect(script).toContain("tblSAPLMGD1TC_LONGTEXT/btnSELE[0,");
    expect(body("Function AddPoLang(")).toContain("/btnTEAN");
    expect(body("Function AddPoLang(")).toContain("cmbDESC_LANGU_NEW_VORLAGE");
    expect(body("Sub SavePoTexts(")).toContain("wnd[0]/tbar[0]/btn[11]");
  });

  it("German is copied from English when SAP has it, and the log says whether the copy had the text", () => {
    const add = body("Function AddPoLang(");
    expect(add).toMatch(/If PoLangRow\(other\) >= 0 Then PickCombo copyFrom, PoLangNames\(other\)/);
    expect(add).toContain("the copy of");
  });

  it("writing a text does not switch to the other language and back (lost the text in C48, 2026-12-22)", () => {
    const write = body("Sub WritePoLang(");
    expect(write).toContain("WriteEditor ed, text, lab");
    expect(write).not.toContain("SelectPoLang");
  });

  it("SAP checks the screen right after a text is written, before any other button (C48, 2026-10-16)", () => {
    const write = body("Sub WritePoLang(");
    expect(write).toMatch(
      /WriteEditor ed, text, lab\n\s+how = ConfirmPoScreen\(\)\n\s+If SameText\(PoShown\(\), text\)/,
    );
    const confirm = body("Function ConfirmPoScreen(");
    expect(confirm).toContain("Check Screen Data");
    expect(confirm).toMatch(/PressEnter 0[\s\S]+CloseNote/);
  });

  it("each language is saved on its own, in a fresh MM02: German cannot take the place of English", () => {
    const all = body("Sub EnsurePoTexts(");
    const loop = all.slice(all.indexOf("For Each lab In want.Keys"));
    expect(loop.indexOf('OpenPoText(p, matnr, "MM02")')).toBeLessThan(loop.indexOf("SelectPoLang(lab)"));
    expect(all.match(/WritePoLang lab, want\(lab\)\n\s+SavePoTexts lab/g)).toHaveLength(2);
  });

  it("never writes into another language: only after the language is shown or was added", () => {
    const all = body("Sub EnsurePoTexts(");
    expect(all).toMatch(/If SelectPoLang\(lab\) Then[\s\S]+ElseIf AddPoLang\(lab\) Then[\s\S]+End If/);
    expect(all.match(/WritePoLang /g)).toHaveLength(2);
  });

  it.each(["MISSING", "WRONG", "NOT CHECKED"])("PO TEXT %s is PARTIAL and shown to check", (what) => {
    expect(body("Function ProcessPart(")).toContain(`HasWarning("PO TEXT ${what}")`);
    const found = explain(`PO TEXT ${what} IN SAP (EN) - look in MM02`);
    expect(found).toHaveLength(1);
    expect(isCheck(found[0]!)).toBe(true);
  });

  it("every function it calls exists, once", () => {
    const names = [...script.matchAll(/^(?:Function|Sub) (\w+)\(/gm)].map((m) => m[1]!.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const n of [
      "OpenPoText",
      "SelectPoLang",
      "PoShown",
      "SameText",
      "WritePoLang",
      "ConfirmPoScreen",
      "CheckPoLang",
      "CloseNote",
      "PoLangList",
      "DropLogFile",
    ])
      expect(names).toContain(n.toLowerCase());
    expect(script).not.toMatch(/\b(PoTexts p|VerifyPoText)\b/);
  });

  it("the log file goes only when the results file has the whole log", () => {
    expect(body("Sub DropLogFile(")).toMatch(/LOG_MAGIC[\s\S]+Speed summary[\s\S]+DeleteFile logFile/);
    expect(body("Sub RunAll(")).toMatch(/WriteResults[^\n]*\n\s+If lostAt = 0 Then DropLogFile/);
  });

  it("stays plain ASCII with Windows line ends", () => {
    expect([...raw].every((c) => c.charCodeAt(0) < 128)).toBe(true);
    expect(raw.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });
});
