/**
 * M12.7: text checks of the SAP script. No test can run it, so these keep what the review of 2026-12-23 found from
 * getting worse: every place that swallows an error is on a list, nothing gets into P50 without the confirmation, and
 * no value of a part can add a line or a field to the text file.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { esc } from "../../src/domain/sap-request";

const script = readFileSync(
  resolve(import.meta.dirname, "../../public/sap-script/create_in_sap.vbs"),
  "utf8",
);
const lines = script.split("\r\n");

/** Name -> text of every Sub and Function, comments left out. */
const procs = new Map<string, string[]>();
{
  let name = "";
  for (const l of lines) {
    const start = /^(?:Sub|Function) (\w+)/.exec(l);
    if (start) procs.set((name = start[1]!), []);
    if (name && !/^\s*'/.test(l)) procs.get(name)!.push(l);
    if (/^End (Sub|Function)/.test(l)) name = "";
  }
}

describe("the SAP script, read as text", () => {
  it("declares every variable", () => {
    expect(lines.filter((l) => l.trim() && !l.startsWith("'"))[0]).toBe("Option Explicit");
  });

  it("swallows errors only in the known places", () => {
    const found = [...procs]
      .map(([name, body]) => [name, body.filter((l) => /On Error Resume Next/.test(l)).length] as const)
      .filter(([, n]) => n);
    // a new one: look at it first (can the script go on writing into SAP after the error?), then add it here
    expect(Object.fromEntries(found)).toEqual({
      ...{ Main: 1, ProcessPart: 1, BackToStart: 1, TakeRunLock: 1, TouchRunLock: 1, FreeRunLock: 1 },
      ...{ LogLine: 1, ReadDoneParts: 1, LogText: 1, DropLogFile: 1, Find: 1, Settle: 1, SafeOkCode: 1 },
      ...{ GetStatus: 1, TreeByJson: 1, TreeByWalk: 1, RecGet: 1, ElType: 1, ElName: 1, ElText: 1, ElId: 1 },
      ...{ LabelOf: 1, SetValue: 1, PickCombo: 1, TabId: 1, TableColumns: 1, ScrollTable: 1, ForEachRow: 1 },
      ...{ SelectRow: 1, DumpScreen: 1, ConnectSap: 2, SessionAlive: 1, Reconnect: 2, TuneSapGui: 1 },
      ...{ RestoreSapGui: 1, GetSapGui: 1, ViewRow: 1, MaintainDescriptions: 1, CharTabs: 1 },
      ...{ FillCharacteristics: 2, CharRow: 3, ClearRow: 1, LeaveEditor: 1, WriteEditor: 1 },
      ...{ CreateValuationType: 1, PoRowText: 1, DupSearch: 1, ReadHits: 1 },
    });
  });

  it("looks at the error, or switches back, within 14 lines", () => {
    const late: string[] = [];
    for (const [name, body] of procs)
      body.forEach((l, i) => {
        if (!/On Error Resume Next/.test(l)) return;
        const next = body.slice(i + 1).findIndex((x) => /Err\.Number|Err\.Clear|On Error GoTo 0/.test(x));
        if (next < 0 || next > 13) late.push(name);
      });
    // they only write the log, a screen copy, or read the hit list (S-05 in docs/HARDENING_REPORT.md)
    expect(late.sort()).toEqual(["DumpScreen", "LogLine", "ReadHits"]);
  });

  it("touches P50 only after the confirmation", () => {
    const run = procs.get("RunAll")!.join("\n");
    const guard = run.indexOf('If reqSystem = "P50" Then');
    const connect = run.indexOf("ConnectSap()");
    expect(guard).toBeGreaterThan(0);
    expect(connect).toBeGreaterThan(guard);
    expect(run.slice(guard, connect)).toMatch(
      /If quiet Then\s+If Not p50Confirmed Then[\s\S]*?Exit Sub[\s\S]*?ElseIf MsgBox\([\s\S]*?<> vbOK Then\s+Exit Sub/,
    );
    // nothing else opens SAP or works on a part
    const callers = (what: RegExp) =>
      [...procs].filter(([, b]) => b.slice(1).some((l) => what.test(l))).map(([n]) => n);
    expect(callers(/\bConnectSap\(\)/).sort()).toEqual(["Reconnect", "RunAll"]);
    expect(callers(/\bReconnect\(\)/)).toEqual(["RunAll"]);
    expect(callers(/\bProcessPart\(/)).toEqual(["RunAll"]);
    expect(callers(/\bCreateMain\(|\bCreateValuationType p/)).toEqual(["ProcessPart"]);
    // and it is really the system of the file
    expect(procs.get("ConnectSap")!.join("\n")).toMatch(/If sysName <> reqSystem Then[\s\S]*?Exit Function/);
  });

  it("no value can add a field or a line; the script reads it back as it was", () => {
    // Function Unesc of the script, line by line
    expect(procs.get("Unesc")!.join(" ").replace(/\s+/g, " ")).toContain(
      'If c = "\\" And i < Len(v) Then n = Mid(v, i + 1, 1) If n = "t" Then out = out & vbTab: i = i + 2 ElseIf n = "n" Then out = out & vbLf: i = i + 2 ElseIf n = "\\" Then out = out & "\\": i = i + 2 Else out = out & c: i = i + 1 End If',
    );
    const unescVbs = (v: string) => {
      let out = "";
      for (let i = 0; i < v.length;) {
        const n = v[i] === "\\" && i < v.length - 1 ? v[i + 1] : "";
        if (n === "t" || n === "n" || n === "\\") {
          out += n === "t" ? "\t" : n === "n" ? "\n" : "\\";
          i += 2;
        } else out += v[i++];
      }
      return out;
    };
    const nasty = [
      "a\tb",
      "end\r\npart\tSP-1\tx",
      "\\t",
      "\\",
      "\\\\n",
      "C:\\temp\\new",
      "a\\\tb\\\n",
      "x\\",
    ];
    for (const v of nasty) {
      expect(esc(v)).not.toMatch(/[\t\r\n]/);
      expect(unescVbs(esc(v))).toBe(v.replace(/\r\n/g, "\n"));
    }
  });
});
