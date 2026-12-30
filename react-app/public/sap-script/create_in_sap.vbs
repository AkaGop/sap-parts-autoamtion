' ============================================================================================================
' create_in_sap.vbs - creates the spare parts of one text file of the SAP Parts app in SAP (MM01).
'
' How to use:
'   1. In the app: Parts > drop the filled Excel > "Save and get text file".
'      The app downloads SAP_request_<date>_<time>_<system>.txt (C48 = test, P50 = real).
'   2. Drag that file onto this script (or double-click the script: it offers the newest request file in your
'      Downloads folder). SAP GUI must be installed; you do not need to open SAP first.
'   3. The script opens the SAP system of the file (single sign-on), and for every part
'        - checks in MM03 that the part is not in SAP yet (manufacturer part number, then description),
'        - creates it in MM01 (views, org. levels, all screens, descriptions, classification, PO text),
'        - creates the valuation types NEW and UNV,
'        - adds the second language of the PO text in MM02 and checks both languages in MM03.
'   4. It writes SAP_results_<date>_<time>_<system>.txt next to the request file: the result per part and the
'      whole log. Drop this one file in the app on SAP Monitor. (While it runs there is also SAP_log_....txt; it
'      is deleted at the end and stays only when a run stopped on the way.)
'      Started again with the same request file, it skips the parts that were finished (resume).
'
' For Power Automate Desktop (no message boxes):
'   cscript //nologo create_in_sap.vbs "<request file>" /quiet [/confirm-p50]
'   Exit code 0 = all parts OK, 1 = something failed. The output is the path of the results file.
'
' Speed: SAP GUI 7.70 patch level 3 or newer reads each screen in one call (GetObjectTree); older SAP GUI
' reads it element by element (slower, same result). The log says which one was used.
'
' The steps are the ones of the Python Spare_Part_Creator (same SAP field names, same order, same checks).
' All values come ready from the app - this script has no business rules of its own.
' Nothing is stored: no password, no data outside the results and log file.
'
' One copy is enough: the parts are in the request file, not in the script. Each request file names the script
' version it needs (line "script"); an older copy stops before SAP is touched and asks to download it again.
' Only one copy runs at a time on a PC (file create_in_sap.running in %TEMP%): a second start - a double click,
' a second request file - says "already running" and ends. A copy that crashed frees the block after 15 minutes.
' ============================================================================================================
Option Explicit

Const FORMAT_VERSION = "1"
Const SCRIPT_VERSION = "2026-12-29"   ' the app writes the version it needs into each request file (line "script")
Const RUN_LOCK_MINUTES = 15          ' a run lock older than this (no sign of life) belongs to a crashed copy
Const REQUEST_MAGIC = "SAP-PARTS-REQUEST"
Const RESULTS_MAGIC = "SAP-PARTS-RESULTS"
Const LOG_MAGIC = "SAP-PARTS-LOG"      ' line in the results file: the log starts here
Const ERR_ROW = 513   ' vbObjectError + ERR_ROW: "this part failed, go on with the next one"
Const ALREADY_THERE = "already maintained: "   ' start of the error OpenViews raises for an existing valuation type
Const TABS = "wnd[0]/usr/tabsTABSPR1/tabp"
Const PO_AREA = "wnd[0]/usr/tabsTABSPR1/tabpSP11/ssubTABFRA1:SAPLMGMM:2010/subSUB2:SAPLMGD1:2321"   ' tab Purchase Order Text

Dim fso, shell
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

Dim session                 ' the SAP GUI session
Dim settings                ' Dictionary: SAP profile values from the request file
Dim reqSystem, reqLogon     ' C48 / P50 and the SAP Logon entry
Dim parts                   ' Dictionary index -> part (Dictionary)
Dim logFile, resultsFile    ' paths
Dim warnings                ' Dictionary index -> text (per part)
Dim currentStep             ' where we are (for error messages)
Dim resultLines             ' Dictionary index -> results line
Dim oldLog                  ' log of an earlier run with the same request file (kept in the results file)
Dim viewCtx, charCtx, clearCtx, dupState   ' state for the table row handlers
Dim sapApp                  ' the SAP GUI scripting engine (GuiApplication)
Dim treeCache               ' Dictionary "wnd/area" -> screen elements, emptied whenever SAP answers (Settle)
Dim treeMode                ' "" not tried yet, "json" (GetObjectTree, SAP GUI 7.70 PL3+), "walk" (element by element)
Dim treeProps               ' the property list GetObjectTree accepted
Dim colCache                ' Dictionary table id -> column names
Dim treeIds                 ' Dictionary "wnd/area" -> (element id -> record), for the field labels
Dim jsonTok, jsonPos        ' JSON reader state
Dim quiet                   ' True with /quiet (Power Automate Desktop): no message boxes
Dim p50Confirmed            ' True with /confirm-p50 (needed for P50 in quiet mode)
Dim oldHistory, oldSysMsg, locked   ' SAP GUI settings to restore at the end
Dim stepStart, stepTimes    ' timing per step (log)
Dim runStart, statSum, statCnt, statMax, partTimes   ' speed summary at the end of the log
Dim summaryDone
Dim logClosed               ' True when the log is complete in the results file and its own file was deleted
Dim finishParts             ' Dictionary app id -> SAP number: created in an earlier run, NEW/UNV still to do
Dim exitCode
Dim valTypeTyped            ' True once the valuation type is typed on the Org. Levels box of this step
Dim needVersion             ' script version the request file asks for
Dim runLock, haveLock       ' one run at a time on this PC: path of the lock file, True when this copy holds it

Main
WScript.Quit exitCode

' ============================================================================================================
' Main
' ============================================================================================================
Sub Main()
    exitCode = 1
    quiet = HasSwitch("/quiet")
    p50Confirmed = HasSwitch("/confirm-p50")
    Set treeCache = CreateObject("Scripting.Dictionary")
    Set colCache = CreateObject("Scripting.Dictionary")
    Set treeIds = CreateObject("Scripting.Dictionary")
    treeMode = "": locked = False: haveLock = False
    runStart = Timer: summaryDone = False: logClosed = False
    Set statSum = CreateObject("Scripting.Dictionary")
    Set statCnt = CreateObject("Scripting.Dictionary")
    Set statMax = CreateObject("Scripting.Dictionary")
    Set partTimes = CreateObject("Scripting.Dictionary")
    On Error Resume Next
    RunAll
    If Err.Number <> 0 Then
        Dim fatal: fatal = "Stopped: " & currentStep & ": " & Err.Description & " (" & Err.Number & ")"
        Err.Clear
        LogLine fatal
        Say fatal & vbCrLf & vbCrLf & "The results file has the parts finished so far.", vbCritical
        exitCode = 1
    End If
    If logFile <> "" And Not summaryDone Then
        LogSpeedSummary                  ' after a stop: the parts done so far
        If IsObject(resultLines) Then
            If resultLines.Count > 0 Then WriteResults   ' with the end of the log (why it stopped)
        End If
    End If
    Err.Clear
    RestoreSapGui
    FreeRunLock
    On Error GoTo 0
End Sub

Sub RunAll()
    Dim reqPath, i, p, nOk, nDup, nErr, nSkip, outcome, done
    If Not TakeRunLock() Then Exit Sub
    reqPath = ChooseRequestFile()
    If reqPath = "" Then Exit Sub
    If Not ReadRequest(reqPath) Then Exit Sub
    TouchRunLock reqPath, "starting"

    ' The results file belongs to the request file (same name with "results"), so a second run can resume.
    resultsFile = fso.BuildPath(fso.GetParentFolderName(reqPath), ResultsNameFor(fso.GetFileName(reqPath)))
    logFile = fso.BuildPath(fso.GetParentFolderName(reqPath), "SAP_log_" & TimeStamp() & "_" & reqSystem & ".txt")
    Set resultLines = CreateObject("Scripting.Dictionary")
    Set finishParts = CreateObject("Scripting.Dictionary")
    Set done = ReadDoneParts(resultsFile)
    LogLine "Request file: " & reqPath & "  (script version " & SCRIPT_VERSION & ")"
    LogLine parts.Count & " part(s) for " & reqSystem & " (" & reqLogon & ")"
    If done.Count > 0 Then LogLine done.Count & " part(s) already done in an earlier run - skipped"
    If finishParts.Count > 0 Then LogLine finishParts.Count & " part(s) created earlier without NEW/UNV - only NEW, UNV and the PO texts"

    If reqSystem = "P50" Then
        If quiet Then
            If Not p50Confirmed Then
                LogLine "STOP: P50 in quiet mode needs /confirm-p50"
                Exit Sub
            End If
        ElseIf MsgBox(parts.Count - done.Count & " part(s) will be created in P50 - the REAL SAP system." & _
                      vbCrLf & vbCrLf & "Continue?", vbOKCancel + vbExclamation, "Create in SAP - P50") <> vbOK Then
            Exit Sub
        End If
    End If

    StepBegin
    Dim connectError: connectError = ConnectSap()
    AddStat "open SAP", SecsSince(stepStart)
    If connectError <> "" Then
        LogLine "STOP: " & connectError
        Say connectError & vbCrLf & vbCrLf & "Nothing was created.", vbCritical
        Exit Sub
    End If
    TuneSapGui

    nOk = 0: nDup = 0: nErr = 0: nSkip = 0
    Dim lostAt, retried, known
    lostAt = 0: retried = False
    i = 0
    Do While i < parts.Count
        Set p = parts(i)
        If done.Exists(p("id")) Then
            resultLines.Add resultLines.Count, done(p("id"))
            nSkip = nSkip + 1
        Else
            ' SAP gone (closed, logged off, crashed)? Connect once more, else stop: the rest stays waiting.
            If Not SessionAlive() Then
                If Not Reconnect() Then lostAt = i + 1: Exit Do
            End If
            TouchRunLock reqPath, "part " & (i + 1) & " of " & parts.Count
            known = ""
            If finishParts.Exists(p("id")) Then known = finishParts(p("id"))
            outcome = ProcessPart(p, known)
            If outcome = "ERROR" And Not SessionAlive() Then
                ' not the part's fault: no result line, so it stays waiting; try it once more after connecting
                resultLines.Remove resultLines.Count - 1
                LogLine "  SAP connection lost during this part - it is not counted"
                If retried Then lostAt = i + 1: Exit Do
                If Not Reconnect() Then lostAt = i + 1: Exit Do
                retried = True
                i = i - 1
            Else
                retried = False
                If outcome = "OK" Or outcome = "PARTIAL" Then nOk = nOk + 1
                If outcome = "DUPLICATE" Then nDup = nDup + 1
                If outcome = "ERROR" Or outcome = "PARTIAL" Then nErr = nErr + 1
            End If
        End If
        WriteResults
        i = i + 1
    Loop
    If lostAt > 0 Then
        ' keep the lines of later parts that were finished in an earlier run
        For i = lostAt To parts.Count - 1
            If done.Exists(parts(i)("id")) Then resultLines.Add resultLines.Count, done(parts(i)("id")): nSkip = nSkip + 1
        Next
        WriteResults
        LogLine "STOP: connection to SAP lost at part " & lostAt & " of " & parts.Count & _
                ". The parts not done stay waiting. Start the script again with the same request file to go on."
    End If
    LogLine "Done: " & nOk & " created, " & nDup & " already in SAP, " & nErr & " with errors" & _
            ", " & nSkip & " done earlier (screen reading: " & treeMode & ")"
    LogSpeedSummary          ' before the message box, so the time the box stays open is not counted
    WriteResults             ' once more, with the end of the log
    If lostAt = 0 Then DropLogFile
    If nErr = 0 And lostAt = 0 Then exitCode = 0
    FreeRunLock              ' a new run may start while the message box is still open
    If IsCscript() Then WScript.StdOut.WriteLine resultsFile
    Say "Done in " & reqSystem & ":" & vbCrLf & vbCrLf & _
        "  created: " & nOk & vbCrLf & _
        "  already in SAP: " & nDup & vbCrLf & _
        "  errors: " & nErr & vbCrLf & _
        IIf(nSkip > 0, "  done in an earlier run: " & nSkip & vbCrLf, "") & _
        IIf(lostAt > 0, vbCrLf & "STOPPED at part " & lostAt & " of " & parts.Count & ": the connection to SAP was lost." & _
            vbCrLf & "Start the script again with the same request file to go on." & vbCrLf, "") & vbCrLf & _
        "Drop this one file in the app on SAP Monitor:" & vbCrLf & resultsFile, vbInformation
End Sub

' One part: duplicate check, MM01, NEW, UNV, PO texts. Returns OK / PARTIAL / DUPLICATE / ERROR.
' known: the SAP number when the main record was made in an earlier run (then only NEW, UNV, PO texts).
Function ProcessPart(p, known)
    Dim matnr, stepMain, stepNew, stepUnv, status, message, errText, stops, dupOn, started
    Set warnings = CreateObject("Scripting.Dictionary")
    Set stepTimes = CreateObject("Scripting.Dictionary")
    matnr = "": stepMain = "": stepNew = "": stepUnv = "": status = "": message = ""
    started = Timer
    LogLine ""
    LogLine "Part: " & p("name") & "  (" & Info(p, "mfr_part_no") & ")"
    LogLine "  class: " & p("class")
    If known <> "" Then
        LogLine "  created earlier as " & known & " - now NEW, UNV and the PO texts"
        matnr = known: stepMain = "OK"
    End If

    On Error Resume Next
    ' 1) duplicate check
    dupOn = IsYes(Setting("duplicate_check", "Y")) And known = ""
    If dupOn Then
        currentStep = "duplicate check in SAP"
        StepBegin
        Err.Clear
        stops = DuplicateCheck(p)
        If Err.Number <> 0 Then
            errText = TakeError()
        ElseIf stops <> "" Then
            status = "DUPLICATE"
            message = "Already in SAP: " & stops
            LogLine "  already in SAP: " & stops
        End If
        StepEnd "duplicate check"
    End If
    ' 2) main record
    If errText = "" And status = "" And known = "" Then
        StepBegin
        Err.Clear
        matnr = CreateMain(p)
        If Err.Number <> 0 Then
            errText = TakeError()
            matnr = ""
            stepMain = "ERROR"
        Else
            stepMain = "OK"
            LogLine "  material " & matnr & " created"
        End If
        StepEnd "main record"
    End If
    ' 3) valuation types
    If matnr <> "" Then
        StepBegin
        Err.Clear
        CreateValuationType p, matnr, "NEW"
        If Err.Number <> 0 Then
            errText = TakeError(): stepNew = "ERROR"
        Else
            stepNew = "OK"
        End If
        StepEnd "NEW"
        If errText = "" Then
            StepBegin
            Err.Clear
            CreateValuationType p, matnr, "UNV"
            If Err.Number <> 0 Then
                errText = TakeError(): stepUnv = "ERROR"
            Else
                stepUnv = "OK"
            End If
            StepEnd "UNV"
        End If
    End If
    ' 4) PO text in English and German (MM02), checked in MM03
    If matnr <> "" And errText = "" And p("po").Exists("EN") Then
        StepBegin
        Err.Clear
        EnsurePoTexts p, matnr
        If Err.Number <> 0 Then
            AddWarning "PO TEXT NOT CHECKED (" & TakeError() & ") - look at English and German in MM02"
            BackToStart
        End If
        Err.Clear
        StepEnd "PO texts"
    End If
    On Error GoTo 0

    If status = "DUPLICATE" Then
        ' nothing created
    ElseIf errText <> "" Then
        LogLine "  ERROR: " & errText
        DumpScreen "error"
        If matnr <> "" Then status = "PARTIAL" Else status = "ERROR"
        message = errText
        BackToStart
    Else
        status = "OK"
        If HasWarning("PO TEXT MISSING") Or HasWarning("PO TEXT WRONG") Or HasWarning("PO TEXT NOT CHECKED") Then status = "PARTIAL"
    End If
    message = JoinWarnings(message)
    Dim secsNum: secsNum = SecsSince(started)
    Dim secs: secs = Fmt1(secsNum)
    AddStat "whole part", secsNum
    partTimes.Add partTimes.Count, Array(secsNum, p("name"), status)
    LogLine "  time: " & secs & " s (" & StepSummary() & ")"
    resultLines.Add resultLines.Count, Join(Array(Esc(p("id")), Esc(Info(p, "desc_en")), Esc(Info(p, "mfr_part_no")), _
        Esc(matnr), Esc(stepMain), Esc(stepNew), Esc(stepUnv), Esc(status), Esc(Left(message, 900)), _
        Esc(NowText()), Esc(secs)), vbTab)
    ProcessPart = status
End Function

' After an error: close popups and go back to the MM01 start screen, so the next part starts clean.
Sub BackToStart()
    On Error Resume Next
    ClosePopups
    SafeOkCode "/nMM01"
    ClosePopups
    Err.Clear
End Sub

' ---- timing (seconds per step in the log; whole seconds with one decimal, whatever the Windows number format)
Sub StepBegin()
    stepStart = Timer
End Sub

Sub StepEnd(name)
    Dim s: s = SecsSince(stepStart)
    stepTimes(name) = Fmt1(s)
    AddStat name, s
End Sub

' Seconds since a Timer value, as a number.
Function SecsSince(fromTimer)
    Dim s: s = Timer - fromTimer
    If s < 0 Then s = s + 86400            ' past midnight
    SecsSince = s
End Function

' One decimal with a dot, whatever the Windows number format.
Function Fmt1(s)
    Fmt1 = Replace(FormatNumber(s, 1, -1, 0, 0), ",", ".")
End Function

Function Elapsed(fromTimer)
    Elapsed = Fmt1(SecsSince(fromTimer))
End Function

' Totals per step for the speed summary.
Sub AddStat(name, s)
    If Not statSum.Exists(name) Then
        statSum(name) = 0: statCnt(name) = 0: statMax(name) = 0
    End If
    statSum(name) = statSum(name) + s
    statCnt(name) = statCnt(name) + 1
    If s > statMax(name) Then statMax(name) = s
End Sub

' End of the log: whole run, average per part, parts per hour, each step (average / slowest / share) and the
' slowest parts. This is what to send when the run is too slow.
Sub LogSpeedSummary()
    Dim total, k, n, avg, partSum, i, j, a, b, top, share
    summaryDone = True
    total = SecsSince(runStart)
    LogLine ""
    LogLine "==== Speed summary ===="
    LogLine "Whole run: " & Fmt1(total) & " s (" & Fmt1(total / 60) & " min), screen reading: " & treeMode
    If Not statCnt.Exists("whole part") Then
        LogLine "No part was processed."
        Exit Sub
    End If
    n = statCnt("whole part")
    partSum = statSum("whole part")
    avg = partSum / n
    LogLine "Parts processed: " & n & ", average " & Fmt1(avg) & " s per part, slowest " & _
            Fmt1(statMax("whole part")) & " s"
    If avg > 0 Then LogLine "Speed: about " & Round(3600 / avg) & " parts per hour"
    LogLine "Step                 count   average   slowest   share of part time"
    For Each k In statSum.Keys
        If k <> "whole part" Then
            share = ""
            If k <> "open SAP" And partSum > 0 Then share = Right(Space(9) & Round(100 * statSum(k) / partSum) & " %", 11)
            LogLine "  " & Left(k & Space(19), 19) & Right(Space(6) & statCnt(k), 6) & _
                    Right(Space(9) & Fmt1(statSum(k) / statCnt(k)), 9) & " s" & _
                    Right(Space(8) & Fmt1(statMax(k)), 8) & " s" & share
        End If
    Next
    ' the 5 slowest parts (simple selection, n is small)
    Set top = CreateObject("Scripting.Dictionary")
    For i = 0 To partTimes.Count - 1
        top.Add i, partTimes(i)
    Next
    LogLine "Slowest parts:"
    For j = 1 To 5
        If top.Count = 0 Then Exit For
        b = -1
        For Each i In top.Keys
            If b = -1 Then
                b = i
            ElseIf top(i)(0) > top(b)(0) Then
                b = i
            End If
        Next
        a = top(b)
        LogLine "  " & Fmt1(a(0)) & " s  " & a(1) & "  (" & a(2) & ")"
        top.Remove b
    Next
    LogLine "Fixed waits in the profile: po_text_wait " & Setting("po_text_wait", "1.5") & " s per PO text"
End Sub

Function StepSummary()
    Dim k, out
    out = ""
    For Each k In stepTimes.Keys
        If out <> "" Then out = out & ", "
        out = out & k & " " & stepTimes(k) & " s"
    Next
    StepSummary = out
End Function

' ---- command line and messages
Function HasSwitch(name)
    Dim a
    HasSwitch = False
    For Each a In WScript.Arguments
        If LCase(a) = name Then HasSwitch = True
    Next
End Function

Function IsCscript()
    IsCscript = (LCase(fso.GetFileName(WScript.FullName)) = "cscript.exe")
End Function

' A message box; in quiet mode the log and the error output instead (the normal output has only the
' path of the results file, for Power Automate Desktop).
Sub Say(text, flags)
    If quiet Then
        LogLine "(message) " & Replace(text, vbCrLf, " ")
        If IsCscript() Then WScript.StdErr.WriteLine Replace(text, vbCrLf, " ")
    Else
        MsgBox text, flags, "Create in SAP"
    End If
End Sub

Function IIf(cond, a, b)
    If cond Then IIf = a Else IIf = b
End Function

Function TakeError()
    If Err.Number = vbObjectError + ERR_ROW Then
        TakeError = Err.Description
    Else
        TakeError = currentStep & ": " & Err.Description & " (" & Err.Number & ")"
    End If
    Err.Clear
End Function

' Stop this part with a message (like Python's RowError).
Sub RowError(msg)
    Err.Raise vbObjectError + ERR_ROW, "create_in_sap", msg
End Sub

' ============================================================================================================
' Files
' ============================================================================================================
' ---------------------------------------------------------------- one run at a time on this PC
' Two copies on the same SAP window type into each other's screens (C48 2026-12-07 17:52: started twice,
' every part failed). The first copy creates %TEMP%\create_in_sap.running and writes into it before each part;
' a second copy finds it and ends. If the file has not changed for RUN_LOCK_MINUTES, its copy crashed: take over.
Function TakeRunLock()
    Dim f, age, who, ts
    TakeRunLock = False
    runLock = fso.BuildPath(shell.ExpandEnvironmentStrings("%TEMP%"), "create_in_sap.running")
    On Error Resume Next
    If fso.FileExists(runLock) Then
        Set f = fso.GetFile(runLock)
        age = DateDiff("n", f.DateLastModified, Now)
        who = ""
        Set ts = fso.OpenTextFile(runLock, 1)
        who = ts.ReadAll: ts.Close
        Err.Clear
        If age < RUN_LOCK_MINUTES Then
            On Error GoTo 0
            Say "The SAP script is already running on this PC:" & vbCrLf & Trim(who) & vbCrLf & vbCrLf & _
                "Wait until it has finished (its message box says Done), then start it again." & vbCrLf & _
                "Two copies at the same time would type into each other's SAP screens. Nothing was done." & _
                vbCrLf & vbCrLf & "If it is really not running any more, this block ends by itself " & _
                RUN_LOCK_MINUTES & " minutes after its last part (" & RUN_LOCK_MINUTES - age & " min left).", vbExclamation
            Exit Function
        End If
        fso.DeleteFile runLock, True
        Err.Clear
    End If
    Set ts = fso.CreateTextFile(runLock, False)   ' fails if another copy made it in the same moment
    If Err.Number <> 0 Then
        Err.Clear
        On Error GoTo 0
        Say "The SAP script is already running on this PC. Wait until it has finished. Nothing was done.", vbExclamation
        Exit Function
    End If
    ts.WriteLine "started " & NowText()
    ts.Close
    On Error GoTo 0
    haveLock = True
    TakeRunLock = True
End Function

' Sign of life before each part (the file's time) and what this copy is doing, for a second copy's message.
Sub TouchRunLock(reqPath, doing)
    Dim ts
    If Not haveLock Then Exit Sub
    On Error Resume Next
    Set ts = fso.OpenTextFile(runLock, 2, True)
    ts.WriteLine "request file: " & fso.GetFileName(reqPath) & vbCrLf & "now: " & doing & " (" & NowText() & ")"
    ts.Close
    Err.Clear
    On Error GoTo 0
End Sub

Sub FreeRunLock()
    If Not haveLock Then Exit Sub
    On Error Resume Next
    fso.DeleteFile runLock, True
    Err.Clear
    On Error GoTo 0
    haveLock = False
End Sub

Function ChooseRequestFile()
    Dim f, newest, folder, file, downloads, a
    ChooseRequestFile = ""
    For Each a In WScript.Arguments
        If Left(a, 1) <> "/" Then ChooseRequestFile = a: Exit Function
    Next
    If quiet Then Exit Function              ' Power Automate Desktop always passes the file
    newest = ""
    downloads = shell.ExpandEnvironmentStrings("%USERPROFILE%") & "\Downloads"
    For Each folder In Array(fso.GetParentFolderName(WScript.ScriptFullName), downloads)
        If fso.FolderExists(folder) Then
            For Each file In fso.GetFolder(folder).Files
                If LCase(Left(file.Name, 12)) = "sap_request_" And LCase(Right(file.Name, 4)) = ".txt" Then
                    If newest = "" Then
                        Set f = file: newest = file.Path
                    ElseIf file.DateLastModified > f.DateLastModified Then
                        Set f = file: newest = file.Path
                    End If
                End If
            Next
        End If
    Next
    If newest = "" Then
        MsgBox "No request file found." & vbCrLf & vbCrLf & _
               "In the app: Parts > drop the filled Excel. Then drag the downloaded SAP_request_....txt onto " & _
               "this script.", vbExclamation, "Create in SAP"
        Exit Function
    End If
    If MsgBox("Use this request file?" & vbCrLf & vbCrLf & newest & vbCrLf & "(" & f.DateLastModified & ")", _
              vbYesNo + vbQuestion, "Create in SAP") = vbYes Then ChooseRequestFile = newest
End Function

Function ReadUtf8(path)
    Dim st
    Set st = CreateObject("ADODB.Stream")
    st.Type = 2: st.Charset = "utf-8": st.Open
    st.LoadFromFile path
    ReadUtf8 = st.ReadText(-1)
    st.Close
End Function

Sub WriteUtf8(path, text)
    Dim st
    Set st = CreateObject("ADODB.Stream")
    st.Type = 2: st.Charset = "utf-8": st.Open
    st.WriteText text
    st.SaveToFile path, 2
    st.Close
End Sub

Sub LogLine(text)
    Dim f
    If logClosed Then Exit Sub
    On Error Resume Next
    Set f = fso.OpenTextFile(logFile, 8, True, -1)   ' append, Unicode
    f.WriteLine Now & "  " & text
    f.Close
End Sub

' SAP_request_2026-12-07_1030_C48.txt -> SAP_results_2026-12-07_1030_C48.txt
Function ResultsNameFor(requestName)
    If LCase(Left(requestName, 12)) = "sap_request_" Then
        ResultsNameFor = "SAP_results_" & Mid(requestName, 13)
    Else
        ResultsNameFor = "SAP_results_" & fso.GetBaseName(requestName) & ".txt"
    End If
End Function

' Parts finished in an earlier run of the same request file: App ID -> results line (OK, PARTIAL, DUPLICATE).
' Parts with ERROR are tried again.
Function ReadDoneParts(path)
    Dim d, text, lines, i, f
    Set d = CreateObject("Scripting.Dictionary")
    Set ReadDoneParts = d
    If Not fso.FileExists(path) Then Exit Function
    On Error Resume Next
    text = ReadUtf8(path)
    If Err.Number <> 0 Then Err.Clear: Exit Function
    On Error GoTo 0
    If Left(text, 1) = ChrW(&HFEFF) Then text = Mid(text, 2)
    lines = Split(Replace(text, vbCrLf, vbLf), vbLf)
    If UBound(lines) < 2 Then Exit Function
    If Left(lines(0), Len(RESULTS_MAGIC)) <> RESULTS_MAGIC Then Exit Function
    i = InStr(text, vbCrLf & LOG_MAGIC & vbCrLf)
    If i > 0 Then oldLog = Mid(text, i + Len(LOG_MAGIC) + 4)
    For i = 2 To UBound(lines)
        f = Split(lines(i), vbTab)
        If UBound(f) >= 7 Then
            Select Case f(7)
                Case "OK", "DUPLICATE"
                    d(Unesc(f(0))) = lines(i)
                Case "PARTIAL"
                    ' main record made, but NEW or UNV missing: finish them (no second material)
                    If Trim(Unesc(f(3))) <> "" And (f(5) <> "OK" Or f(6) <> "OK") Then
                        finishParts(Unesc(f(0))) = Trim(Unesc(f(3)))
                    Else
                        d(Unesc(f(0))) = lines(i)
                    End If
            End Select
        End If
    Next
End Function

Sub WriteResults()
    Dim out, i
    out = RESULTS_MAGIC & vbTab & FORMAT_VERSION & vbCrLf & _
          Join(Array("App ID", "Description EN (max 40)", "Mfr Part Number", "SAP Material No", "Main record", _
                     "Val. type NEW", "Val. type UNV", "Status", "Message", "Processed at", "Seconds"), vbTab) & vbCrLf
    For i = 0 To resultLines.Count - 1
        out = out & resultLines(i) & vbCrLf
    Next
    WriteUtf8 resultsFile, out & LOG_MAGIC & vbCrLf & oldLog & LogText()
End Sub

' The log of this run for the results file. No TABs: a line with TABs is the result of a part.
Function LogText()
    Dim f
    LogText = ""
    On Error Resume Next
    Set f = fso.OpenTextFile(logFile, 1, False, -1)
    LogText = Replace(f.ReadAll, vbTab, " ")
    f.Close
    Err.Clear
End Function

' After a whole run the log is in the results file: one file for the user. Only deleted when it really is in there.
Sub DropLogFile()
    Dim text
    On Error Resume Next
    text = ReadUtf8(resultsFile)
    If Err.Number = 0 And InStr(text, LOG_MAGIC) > 0 And InStr(text, "==== Speed summary ====") > 0 Then
        fso.DeleteFile logFile, True
        logClosed = True
    End If
    Err.Clear
End Sub

Function Esc(v)
    Dim s: s = CStr(v & "")
    s = Replace(s, "\", "\\")
    s = Replace(s, vbTab, "\t")
    s = Replace(s, vbCrLf, "\n")
    s = Replace(s, vbCr, "\n")
    s = Replace(s, vbLf, "\n")
    Esc = s
End Function

Function Unesc(v)
    Dim out, i, c, n
    out = "": i = 1
    Do While i <= Len(v)
        c = Mid(v, i, 1)
        If c = "\" And i < Len(v) Then
            n = Mid(v, i + 1, 1)
            If n = "t" Then
                out = out & vbTab: i = i + 2
            ElseIf n = "n" Then
                out = out & vbLf: i = i + 2
            ElseIf n = "\" Then
                out = out & "\": i = i + 2
            Else
                out = out & c: i = i + 1
            End If
        Else
            out = out & c: i = i + 1
        End If
    Loop
    Unesc = out
End Function

' Reads the request file into settings and parts. False (with a message) when it cannot be used.
Function ReadRequest(path)
    Dim text, lines, i, f, p, k, head
    ReadRequest = False
    text = ReadUtf8(path)
    If Left(text, 1) = ChrW(&HFEFF) Then text = Mid(text, 2)
    lines = Split(Replace(text, vbCrLf, vbLf), vbLf)
    head = Split(lines(0), vbTab)
    If UBound(head) < 1 Then
        Say "This is not a request file of the SAP Parts app:" & vbCrLf & path, vbCritical
        Exit Function
    End If
    If head(0) <> REQUEST_MAGIC Then
        Say "This is not a request file of the SAP Parts app:" & vbCrLf & path, vbCritical
        Exit Function
    End If
    If head(1) <> FORMAT_VERSION Then
        Say "This request file has format " & head(1) & ", this script reads format " & FORMAT_VERSION & _
               ". Download the script again from the app.", vbCritical
        Exit Function
    End If
    Set settings = CreateObject("Scripting.Dictionary")
    settings.CompareMode = 1
    Set parts = CreateObject("Scripting.Dictionary")
    Set p = Nothing
    needVersion = ""
    For i = 1 To UBound(lines)
        If Trim(lines(i)) <> "" Then
            f = Split(lines(i), vbTab)
            For k = 0 To UBound(f): f(k) = Unesc(f(k)): Next
            Select Case f(0)
                Case "system": reqSystem = UCase(Trim(f(1)))
                Case "logon": reqLogon = Trim(f(1))
                Case "script": needVersion = Trim(f(1))
                Case "setting": settings(f(1)) = Field(f, 2)
                Case "part"
                    Set p = NewPart(f(1), Field(f, 2))
                Case "info": SetIn p("info"), f(1), Field(f, 2)
                Case "field": AddItem p("fields"), Array(f(1), f(2), f(3), f(4), Field(f, 5))
                Case "desc": AddItem p("descs"), Array(f(1), Field(f, 2))
                Case "class": p("class") = Field(f, 1)
                Case "char": AddItem p("chars"), Array(f(1), Field(f, 2))
                Case "po": SetIn p("po"), f(1), Field(f, 2)
                Case "end"
                    parts.Add parts.Count, p
                    Set p = Nothing
            End Select
        End If
    Next
    ' versions are dates (yyyy-mm-dd), so text order = time order
    If needVersion <> "" And needVersion > SCRIPT_VERSION Then
        Say "This request file needs the SAP script of " & needVersion & " or newer." & vbCrLf & _
            "Your copy of create_in_sap.vbs is from " & SCRIPT_VERSION & "." & vbCrLf & vbCrLf & _
            "Download it once again: in the app, SAP Monitor > 'SAP script', and replace your copy." & _
            vbCrLf & "Nothing was done in SAP.", vbCritical
        Exit Function
    End If
    If reqSystem = "" Or parts.Count = 0 Then
        Say "The request file has no parts.", vbCritical
        Exit Function
    End If
    ReadRequest = True
End Function

Function Field(arr, idx)
    If UBound(arr) >= idx Then Field = arr(idx) Else Field = ""
End Function

Function NewPart(id, name)
    Dim p
    Set p = CreateObject("Scripting.Dictionary")
    p("id") = id: p("name") = name: p("class") = ""
    Set p("info") = CreateObject("Scripting.Dictionary")
    Set p("fields") = CreateObject("Scripting.Dictionary")   ' i -> Array(screen, tech, kind, label, value)
    Set p("descs") = CreateObject("Scripting.Dictionary")    ' i -> Array(language, text)
    Set p("chars") = CreateObject("Scripting.Dictionary")    ' i -> Array(characteristic, value)
    Set p("po") = CreateObject("Scripting.Dictionary")       ' EN / DE -> text
    Set NewPart = p
End Function

Sub AddItem(d, v)
    d.Add d.Count, v
End Sub

Sub SetIn(d, k, v)
    d(k) = v
End Sub

Function Info(p, key)
    If p("info").Exists(key) Then Info = p("info")(key) Else Info = ""
End Function

Function Setting(key, fallback)
    If settings.Exists(key) Then
        If Trim(settings(key)) <> "" Then Setting = Trim(settings(key)): Exit Function
    End If
    Setting = fallback
End Function

' The value of one field of the request, e.g. FieldValue(p, "org", "RMMG1-WERKS").
Function FieldValue(p, screen, tech)
    Dim i, it
    FieldValue = ""
    For i = 0 To p("fields").Count - 1
        it = p("fields")(i)
        If it(0) = screen And it(1) = tech Then FieldValue = it(4): Exit Function
    Next
End Function

' ============================================================================================================
' Small helpers
' ============================================================================================================
Function Norm(s)
    Dim t: t = LCase(Trim(Replace(CStr(s & ""), ChrW(160), " ")))
    Do While Right(t, 1) = ":": t = Trim(Left(t, Len(t) - 1)): Loop
    Do While InStr(t, "  ") > 0: t = Replace(t, "  ", " "): Loop
    Norm = t
End Function

Function IsYes(v)
    Select Case Norm(v)
        Case "y", "yes", "j", "ja", "x", "true", "1": IsYes = True
        Case Else: IsYes = False
    End Select
End Function

' "1.5" or "1,5" -> 1.5 whatever the Windows number format is
Function Seconds(text)
    Dim sep, t
    sep = Mid(CStr(1.5), 2, 1)
    t = Replace(Replace(Trim(text), ",", sep), ".", sep)
    If IsNumeric(t) Then Seconds = CDbl(t) Else Seconds = 1.5
End Function

Function Pad2(n)
    Pad2 = Right("0" & n, 2)
End Function

Function TimeStamp()
    Dim d: d = Now
    TimeStamp = Year(d) & "-" & Pad2(Month(d)) & "-" & Pad2(Day(d)) & "_" & Pad2(Hour(d)) & Pad2(Minute(d))
End Function

Function NowText()
    Dim d: d = Now
    NowText = Year(d) & "-" & Pad2(Month(d)) & "-" & Pad2(Day(d)) & " " & Pad2(Hour(d)) & ":" & Pad2(Minute(d))
End Function

Sub AddWarning(text)
    If text <> "" Then warnings.Add warnings.Count, text
End Sub

Function HasWarning(part)
    Dim i
    HasWarning = False
    For i = 0 To warnings.Count - 1
        If InStr(1, warnings(i), part, vbTextCompare) > 0 Then HasWarning = True
    Next
End Function

Function JoinWarnings(first)
    Dim out, i
    out = first
    For i = 0 To warnings.Count - 1
        If out <> "" Then out = out & " | "
        out = out & warnings(i)
    Next
    JoinWarnings = out
End Function

Function RegexFind(text, pattern)
    Dim re, m
    Set re = New RegExp
    re.Pattern = pattern: re.IgnoreCase = True: re.Global = False
    Set m = re.Execute(text & "")
    If m.Count > 0 Then
        If m(0).SubMatches.Count > 0 Then RegexFind = m(0).SubMatches(0) Else RegexFind = m(0).Value
    Else
        RegexFind = ""
    End If
End Function

Function RegexTest(text, pattern)
    Dim re
    Set re = New RegExp
    re.Pattern = pattern: re.IgnoreCase = True
    RegexTest = re.Test(text & "")
End Function

' ============================================================================================================
' SAP GUI basics (Python class Sap)
' ============================================================================================================
Function Find(id)
    On Error Resume Next
    Set Find = Nothing
    Set Find = session.findById(id, False)
    If Err.Number <> 0 Then Err.Clear: Set Find = Nothing
End Function

Function HasPopup(idx)
    HasPopup = Not (Find("wnd[" & idx & "]") Is Nothing)
End Function

' Wait until SAP has answered. The screen may have changed, so the remembered screen elements are dropped.
' (SAP: while SAP GUI waits for the server, scripting calls do not return - this loop is only a safety net.)
Sub Settle()
    Dim n
    treeCache.RemoveAll
    treeIds.RemoveAll
    On Error Resume Next
    For n = 1 To 400
        If Not session.Busy Then Exit Sub
        If Err.Number <> 0 Then Err.Clear: Exit Sub
        WScript.Sleep 50
    Next
End Sub

Sub PressEnter(wnd)
    Find("wnd[" & wnd & "]").sendVKey 0
    Settle
End Sub

Sub PressEl(el)
    el.press
    Settle
End Sub

Function PressId(id)
    Dim el
    Set el = Find(id)
    If el Is Nothing Then PressId = False: Exit Function
    PressEl el
    PressId = True
End Function

Sub OkCode(code)
    Find("wnd[0]/tbar[0]/okcd").text = code
    PressEnter 0
End Sub

Sub SafeOkCode(code)
    On Error Resume Next
    OkCode code
    Err.Clear
End Sub

' Message type (S, W, E, A, I) and text of the status bar (popup first).
Sub GetStatus(mtype, text)
    Dim sb, id
    On Error Resume Next
    mtype = "": text = ""
    For Each id In Array("wnd[1]/sbar", "wnd[0]/sbar")
        Set sb = Find(id)
        If Not sb Is Nothing Then
            mtype = sb.MessageType & "": text = sb.Text & ""
            If Err.Number <> 0 Then Err.Clear: mtype = "": text = ""
            If text <> "" Or id = "wnd[0]/sbar" Then Exit Sub
        End If
    Next
End Sub

Function StatusText()
    Dim m, t
    GetStatus m, t
    StatusText = t
End Function

' Errors stop the part; a warning is noted (and confirmed with Enter when allowWarning).
Function CheckStatus(context, allowWarning)
    Dim n, m, t, m2, t2
    CheckStatus = ""
    For n = 1 To 5
        GetStatus m, t
        If m = "E" Or m = "A" Then RowError context & ": SAP error: " & t
        If m = "W" Then
            AddWarning t
            LogLine "  warning (" & context & "): " & t
            If Not allowWarning Then CheckStatus = t: Exit Function
            PressEnter 0
            GetStatus m2, t2
            If m2 = m And t2 = t Then CheckStatus = t: Exit Function
        Else
            CheckStatus = t: Exit Function
        End If
    Next
End Function

' ------------------------------------------------------------------------------------------------------------
' Screen elements. Reading every element one by one costs one call into SAP GUI per property ("very time
' consuming due to a large overhead in COM", SAP GUI Scripting API). SAP GUI 7.70 PL3+ returns the whole
' screen in ONE call (GetObjectTree, JSON). Older SAP GUI: element by element as before.
' Each element is a "record" (Dictionary): id, type, name, text, leftlabel, changeable, tooltip, subtype;
' missing values are read from the element when first asked (RecGet). Records are kept until SAP answers.
' Tables are not opened (their cells are read with GetCell), as in the Python tool.
' ------------------------------------------------------------------------------------------------------------
Function Tree(wnd, area)
    Dim key, root, recs
    key = wnd & "/" & area
    If treeCache.Exists(key) Then Set Tree = treeCache(key): Exit Function
    root = "wnd[" & wnd & "]"
    If area <> "" Then root = root & "/" & area
    Set recs = Nothing
    If Find(root) Is Nothing Then
        Set recs = CreateObject("Scripting.Dictionary")
    Else
        If treeMode <> "walk" Then Set recs = TreeByJson(root, key)
        If recs Is Nothing Then Set recs = TreeByWalk(Find(root))
    End If
    treeCache.Add key, recs
    Set Tree = recs
End Function

Function TreeByJson(root, key)
    Dim json, sets, s, data, recs, byId
    Set TreeByJson = Nothing
    sets = Array(Array("Id", "Type", "Name", "Text", "LeftLabel", "Changeable", "Tooltip", "SubType"), _
                 Array("Id", "Type", "Name", "Text", "LeftLabel", "Changeable"), _
                 Array("Id", "Type", "Name"))
    On Error Resume Next
    json = ""
    If IsArray(treeProps) Then
        json = session.GetObjectTree(root, treeProps)
    Else
        For Each s In sets
            Err.Clear
            json = ""
            json = session.GetObjectTree(root, s)
            If Err.Number = 0 And json <> "" Then treeProps = s: Exit For
        Next
    End If
    If Err.Number <> 0 Or json = "" Then
        Err.Clear
        If treeMode = "" Then
            treeMode = "walk"
            LogLine "Screen reading: element by element (GetObjectTree needs SAP GUI 7.70 patch level 3 or newer)"
        End If
        Exit Function
    End If
    Err.Clear
    Set data = JsonParse(json)
    If Err.Number <> 0 Then
        LogLine "  GetObjectTree answer not readable (" & Err.Description & ") - element by element"
        Err.Clear
        treeMode = "walk"
        Exit Function
    End If
    On Error GoTo 0
    Set recs = CreateObject("Scripting.Dictionary")
    Set byId = CreateObject("Scripting.Dictionary")
    byId.CompareMode = 1
    TreeCollect data, recs, byId, NormId(root), key
    If recs.Count = 0 Then Exit Function      ' unexpected answer: use the old way for this screen
    Set treeIds(key) = byId
    If treeMode = "" Then
        treeMode = "json"
        LogLine "Screen reading: one call per screen (GetObjectTree: " & Join(treeProps, ", ") & ")"
    End If
    Set TreeByJson = recs
End Function

' Every JSON object with an "Id" (directly or in "properties") becomes a record; table contents are skipped.
Sub TreeCollect(v, recs, byId, rootId, key)
    Dim props, k, rec, t, id
    If Not IsObject(v) Then Exit Sub
    Set props = Nothing
    If v.Exists("Id") Then
        Set props = v
    ElseIf v.Exists("properties") Then
        If IsObject(v("properties")) Then
            If v("properties").Exists("Id") Then Set props = v("properties")
        End If
    End If
    If Not props Is Nothing Then
        id = NormId(DGet(props, "Id"))
        t = DGet(props, "Type")
        If id <> "" And LCase(id) <> LCase(rootId) Then
            Set rec = CreateObject("Scripting.Dictionary")
            rec.CompareMode = 1
            rec("id") = id
            rec("type") = t
            For Each k In Array("Name", "Text", "LeftLabel", "Changeable", "Tooltip", "SubType")
                If props.Exists(k) Then
                    If Not IsObject(props(k)) Then rec(LCase(k)) = props(k)
                End If
            Next
            rec("tree") = key
            recs.Add recs.Count, rec
            If Not byId.Exists(id) Then byId.Add id, rec
        End If
        If t = "GuiTableControl" Then Exit Sub
    End If
    For Each k In v.Keys
        If IsObject(v(k)) Then
            If Not v(k) Is props Then TreeCollect v(k), recs, byId, rootId, key
        End If
    Next
End Sub

' The old way: walk the children, one call per element and property.
Function TreeByWalk(root)
    Dim out, stack, node, kids, n, i, k, t, isCont, rec
    Set out = CreateObject("Scripting.Dictionary")
    Set TreeByWalk = out
    If root Is Nothing Then Exit Function
    Set stack = CreateObject("Scripting.Dictionary")
    stack.Add 0, root
    On Error Resume Next
    Do While stack.Count > 0
        Set node = stack(stack.Count - 1)
        stack.Remove stack.Count - 1
        Err.Clear
        Set kids = node.Children
        n = kids.Count
        If Err.Number <> 0 Then
            Err.Clear: n = 0
        End If
        For i = 0 To n - 1
            Set k = kids.ElementAt(i)
            t = k.Type
            If Err.Number = 0 Then
                Set rec = CreateObject("Scripting.Dictionary")
                rec.CompareMode = 1
                rec("type") = t
                Set rec("el") = k
                out.Add out.Count, rec
                If t <> "GuiTableControl" Then
                    isCont = False
                    isCont = CBool(k.ContainerType)
                    If Err.Number <> 0 Then Err.Clear: isCont = False
                    If isCont Or InStr("|GuiCustomControl|GuiContainerShell|GuiSimpleContainer|GuiScrollContainer|" & _
                        "GuiUserArea|GuiTabStrip|GuiTab|GuiSplitterContainer|", "|" & t & "|") > 0 Then
                        stack.Add stack.Count, k
                    End If
                End If
            Else
                Err.Clear
            End If
        Next
    Loop
End Function

' "/app/con[0]/ses[0]/wnd[0]/usr/..." -> "wnd[0]/usr/..."
Function NormId(id)
    Dim s: s = CStr(id & "")
    If InStr(s, "wnd[") > 0 Then s = Mid(s, InStr(s, "wnd["))
    NormId = s
End Function

Function DGet(d, k)
    If d.Exists(k) Then DGet = d(k) Else DGet = ""
End Function

' The SAP GUI element of a record (found on first use).
Function RecEl(rec)
    If Not rec.Exists("el") Then Set rec("el") = Find(rec("id"))
    Set RecEl = rec("el")
End Function

Function RecType(rec)
    RecType = rec("type")
End Function

' A property of a record; read from the element when the screen answer did not have it.
Function RecGet(rec, key)
    Dim el, v
    If rec.Exists(key) Then RecGet = rec(key): Exit Function
    v = ""
    Set el = RecEl(rec)
    If Not el Is Nothing Then
        On Error Resume Next
        Select Case key
            Case "id": v = el.Id
            Case "name": v = el.Name
            Case "text": v = el.Text & ""
            Case "changeable": v = CBool(el.Changeable)
            Case "tooltip": v = el.Tooltip & ""
            Case "subtype": v = el.SubType & ""
        End Select
        Err.Clear
        On Error GoTo 0
    End If
    If key = "id" Then v = NormId(v)
    rec(key) = v
    RecGet = v
End Function

' The label shown left of a field (or the text of a check box / radio button).
Function RecLabel(rec)
    Dim lid, byId
    If RecType(rec) = "GuiCheckBox" Or RecType(rec) = "GuiRadioButton" Then RecLabel = RecGet(rec, "text"): Exit Function
    If rec.Exists("leftlabel") Then
        lid = NormId(rec("leftlabel"))
        RecLabel = ""
        If lid = "" Then Exit Function
        Set byId = Nothing
        If treeIds.Exists(rec("tree")) Then Set byId = treeIds(rec("tree"))
        If Not byId Is Nothing Then
            If byId.Exists(lid) Then RecLabel = RecGet(byId(lid), "text"): Exit Function
        End If
        If InStr(lid, "wnd[") = 0 Then
            RecLabel = lid                       ' the answer had the label text itself
        Else
            RecLabel = ElText(Find(lid))
        End If
        Exit Function
    End If
    RecLabel = LabelOf(RecEl(rec))
End Function

Function RecIsInput(rec)
    RecIsInput = InStr("|GuiTextField|GuiCTextField|GuiCheckBox|GuiComboBox|GuiRadioButton|", "|" & RecType(rec) & "|") > 0
End Function

Function IsTrue(v)
    If VarType(v) = vbBoolean Then IsTrue = v Else IsTrue = IsYes(v)
End Function

' ------------------------------------------------------------------------------------------------------------
' A small JSON reader (objects -> Dictionary, arrays -> Dictionary 0..n-1, true/false -> Boolean,
' numbers stay text, null -> Empty). Raises an error on text that is not JSON.
' ------------------------------------------------------------------------------------------------------------
Function JsonParse(text)
    Dim re
    Set re = New RegExp
    re.Global = True
    re.Pattern = """(?:[^""\\]|\\.)*""|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}\[\]:,]"
    Set jsonTok = re.Execute(text)
    jsonPos = 0
    If JsonPeek() <> "{" And JsonPeek() <> "[" Then Err.Raise vbObjectError + 514, "json", "no JSON object"
    Set JsonParse = JsonValue(0)
End Function

Function JsonNext()
    If jsonPos >= jsonTok.Count Then Err.Raise vbObjectError + 514, "json", "unexpected end"
    JsonNext = jsonTok(jsonPos).Value
    jsonPos = jsonPos + 1
End Function

Function JsonPeek()
    If jsonPos >= jsonTok.Count Then JsonPeek = "" Else JsonPeek = jsonTok(jsonPos).Value
End Function

Function JsonIsObj()
    JsonIsObj = (JsonPeek() = "{" Or JsonPeek() = "[")
End Function

' One value: objects and arrays are returned with Set (check JsonIsObj first), all others as plain values.
Function JsonValue(depth)
    Dim t, d, k, obj, sc
    t = JsonNext()
    Select Case t
        Case "{"
            Set d = CreateObject("Scripting.Dictionary")
            d.CompareMode = 1
            If JsonPeek() = "}" Then
                JsonNext
            Else
                Do
                    k = JsonString(JsonNext())
                    If JsonNext() <> ":" Then Err.Raise vbObjectError + 514, "json", "':' expected"
                    If JsonIsObj() Then
                        Set obj = JsonValue(depth + 1)
                        If d.Exists(k) Then d.Remove k
                        d.Add k, obj
                    Else
                        sc = JsonValue(depth + 1)
                        d(k) = sc
                    End If
                    t = JsonNext()
                    If t = "}" Then Exit Do
                    If t <> "," Then Err.Raise vbObjectError + 514, "json", "',' expected"
                Loop
            End If
            Set JsonValue = d
        Case "["
            Set d = CreateObject("Scripting.Dictionary")
            If JsonPeek() = "]" Then
                JsonNext
            Else
                Do
                    If JsonIsObj() Then
                        Set obj = JsonValue(depth + 1)
                        d.Add d.Count, obj
                    Else
                        sc = JsonValue(depth + 1)
                        d.Add d.Count, sc
                    End If
                    t = JsonNext()
                    If t = "]" Then Exit Do
                    If t <> "," Then Err.Raise vbObjectError + 514, "json", "',' expected"
                Loop
            End If
            Set JsonValue = d
        Case "true": JsonValue = True
        Case "false": JsonValue = False
        Case "null": JsonValue = Empty
        Case Else
            If Left(t, 1) = """" Then JsonValue = JsonString(t) Else JsonValue = t
    End Select
End Function

Function JsonString(t)
    Dim s, out, i, c, n
    If Left(t, 1) <> """" Then Err.Raise vbObjectError + 514, "json", "text expected"
    s = Mid(t, 2, Len(t) - 2)
    If InStr(s, "\") = 0 Then JsonString = s: Exit Function
    out = "": i = 1
    Do While i <= Len(s)
        c = Mid(s, i, 1)
        If c = "\" Then
            n = Mid(s, i + 1, 1)
            Select Case n
                Case "n": out = out & vbLf: i = i + 2
                Case "r": out = out & vbCr: i = i + 2
                Case "t": out = out & vbTab: i = i + 2
                Case "b": out = out & Chr(8): i = i + 2
                Case "f": out = out & Chr(12): i = i + 2
                Case "u": out = out & ChrW(CLng("&H" & Mid(s, i + 2, 4))): i = i + 6
                Case Else: out = out & n: i = i + 2
            End Select
        Else
            out = out & c: i = i + 1
        End If
    Loop
    JsonString = out
End Function

Function ElType(el)
    On Error Resume Next
    ElType = ""
    ElType = el.Type
    Err.Clear
End Function

Function ElName(el)
    On Error Resume Next
    ElName = ""
    ElName = el.Name
    Err.Clear
End Function

Function ElText(el)
    On Error Resume Next
    ElText = ""
    ElText = el.Text & ""
    Err.Clear
End Function

Function ElId(el)
    On Error Resume Next
    ElId = ""
    ElId = el.Id
    Err.Clear
End Function

Function LabelOf(el)
    On Error Resume Next
    LabelOf = ""
    If ElType(el) = "GuiCheckBox" Or ElType(el) = "GuiRadioButton" Then
        LabelOf = el.Text
    Else
        LabelOf = el.LeftLabel.Text
    End If
    Err.Clear
End Function

' SAP field name -> record for the input fields of one window (Python ScreenIndex). IdxEl gives the element.
Function ScreenIndex(wnd)
    Dim all, d, i, rec, nm
    Set d = CreateObject("Scripting.Dictionary")
    Set all = Tree(wnd, "usr")
    For i = 0 To all.Count - 1
        Set rec = all(i)
        If RecIsInput(rec) Then
            nm = RecGet(rec, "name")
            If nm <> "" And Not d.Exists(nm) Then d.Add nm, rec
        End If
    Next
    Set ScreenIndex = d
End Function

' The element of a field of ScreenIndex (Nothing when it is not on the screen).
Function IdxEl(idx, name)
    Set IdxEl = Nothing
    If idx.Exists(name) Then Set IdxEl = RecEl(idx(name))
End Function

' An input field by its label (Python label_match), e.g. "Military goods".
Function FindByLabel(wnd, label, wantCheck)
    Dim all, i, rec, nl, nt
    Set FindByLabel = Nothing
    nt = Norm(label)
    If nt = "" Then Exit Function
    Set all = Tree(wnd, "usr")
    For i = 0 To all.Count - 1
        Set rec = all(i)
        If RecIsInput(rec) Then
            If (RecType(rec) = "GuiCheckBox") = wantCheck Then
                nl = Norm(RecLabel(rec))
                If nl <> "" Then
                    If nl = nt Or (Len(nl) >= 6 And Left(nt, Len(Replace(nl, ".", ""))) = Replace(nl, ".", "")) Then
                        Set FindByLabel = RecEl(rec): Exit Function
                    End If
                End If
            End If
        End If
    Next
End Function

' Set a field (Python set_value). True when something changed.
Function SetValue(el, value, kind)
    Dim t, i, e, target, ch
    SetValue = False
    On Error Resume Next
    ch = True
    ch = el.Changeable
    Err.Clear
    On Error GoTo 0
    If Not ch Then Exit Function
    t = ElType(el)
    If t = "GuiCheckBox" Or kind = "check" Then
        If CBool(el.Selected) <> IsYes(value) Then el.Selected = IsYes(value): SetValue = True
        Exit Function
    End If
    If t = "GuiComboBox" Then
        target = Norm(value)
        If Norm(el.Key) = target Then Exit Function
        For i = 0 To el.Entries.Count - 1
            Set e = el.Entries.ElementAt(i)
            If Norm(e.Key) = target Or Norm(e.Value) = target Then
                el.Key = e.Key: SetValue = True: Exit Function
            End If
        Next
        RowError "Value '" & value & "' not found in the dropdown " & ElName(el)
    End If
    If UCase(Trim(el.Text)) <> UCase(Trim(value)) Then el.Text = value: SetValue = True
End Function

' Picks the first wanted entry (key or text) of a dropdown. Not there: False, and the log lists what SAP offered.
Function PickCombo(el, wanted)
    Dim w, i, e, offered
    PickCombo = False
    On Error Resume Next
    offered = ""
    For Each w In wanted
        For i = 0 To el.Entries.Count - 1
            Set e = el.Entries.ElementAt(i)
            If Norm(e.Key) = Norm(w) Or Norm(e.Value) = Norm(w) Then
                el.Key = e.Key
                If Err.Number = 0 Then PickCombo = True: Exit Function
                Err.Clear
            End If
        Next
    Next
    For i = 0 To el.Entries.Count - 1
        Set e = el.Entries.ElementAt(i)
        offered = offered & " [" & e.Key & "=" & e.Value & "]"
    Next
    Err.Clear
    LogLine "  dropdown " & ElName(el) & ": none of the wanted values, SAP offered:" & IIf(offered = "", " nothing", offered)
End Function

Function FindButton(wnd, texts, areas)
    Dim area, all, i, rec, blob, w
    Set FindButton = Nothing
    For Each area In areas
        Set all = Tree(wnd, area)
        For i = 0 To all.Count - 1
            Set rec = all(i)
            If RecType(rec) = "GuiButton" Then
                blob = Norm(RecGet(rec, "text") & " | " & RecGet(rec, "tooltip"))
                For Each w In texts
                    If InStr(blob, Norm(w)) > 0 Then Set FindButton = RecEl(rec): Exit Function
                Next
            End If
        Next
    Next
End Function

Function PopupText(idx)
    Dim w, out, all, i, el, tx
    out = ""
    Set w = Find("wnd[" & idx & "]")
    If w Is Nothing Then PopupText = "": Exit Function
    out = ElText(w)
    Set all = Tree(idx, "usr")
    For i = 0 To all.Count - 1
        Set el = all(i)
        If RecType(el) = "GuiLabel" Or RecType(el) = "GuiTextField" Then
            tx = Trim(RecGet(el, "text"))
            If tx <> "" Then out = out & " | " & tx
        End If
    Next
    PopupText = out
End Function

' The selected MM01 tab, e.g. "SP09" (language independent).
Function TabId()
    Dim ts, tab, kids, i, r
    TabId = ""
    Set ts = Find("wnd[0]/usr/tabsTABSPR1")
    If ts Is Nothing Then Exit Function
    On Error Resume Next
    Set tab = Nothing
    Set tab = ts.SelectedTab
    If Err.Number <> 0 Or tab Is Nothing Then
        Err.Clear
        Set kids = ts.Children
        For i = 0 To kids.Count - 1
            If kids.ElementAt(i).Children.Count > 0 Then Set tab = kids.ElementAt(i): Exit For
        Next
    End If
    If tab Is Nothing Then Exit Function
    r = RegexFind(tab.Id, "tabp([^/]+)$")
    If r = "" Then r = tab.Name
    TabId = r
    Err.Clear
End Function

' Column names of a table control (remembered per table: the same table always has the same columns).
Function TableColumns(tbl)
    Dim cols, c, n, id, any
    On Error Resume Next
    id = ""
    id = tbl.Id
    If id <> "" And colCache.Exists(id) Then Set TableColumns = colCache(id): Exit Function
    Set cols = CreateObject("Scripting.Dictionary")
    n = 0
    n = tbl.Columns.Count
    any = False
    For c = 0 To n - 1
        cols.Add c, ""
        cols(c) = tbl.GetCell(0, c).Name
        If cols(c) <> "" Then any = True
        Err.Clear
    Next
    Err.Clear
    If any And id <> "" Then Set colCache(id) = cols
    Set TableColumns = cols
End Function

Function ColumnEnding(tbl, ending, fallback)
    Dim cols, c
    Set cols = TableColumns(tbl)
    ColumnEnding = fallback
    For c = 0 To cols.Count - 1
        If Right(cols(c), Len(ending)) = ending Then ColumnEnding = c: Exit Function
    Next
End Function

' A table by its recorded id, else the first table of the window with all the given column endings.
Function FindTable(recordedId, wnd, endings)
    Dim all, i, el, cols, e, c, ok, hit
    Set FindTable = Nothing
    If recordedId <> "" Then
        Set el = Find(recordedId)
        If Not el Is Nothing Then Set FindTable = el: Exit Function
    End If
    Set all = Tree(wnd, "usr")
    For i = 0 To all.Count - 1
        If RecType(all(i)) = "GuiTableControl" Then
            Set el = RecEl(all(i))
            Set cols = TableColumns(el)
            ok = True
            For Each e In endings
                hit = False
                For c = 0 To cols.Count - 1
                    If Right(cols(c), Len(e)) = e Then hit = True
                Next
                If Not hit Then ok = False
            Next
            If ok Then Set FindTable = el: Exit Function
        End If
    Next
End Function

' Scroll a table so that row target is visible (Python _scroll_table). True when it shows it or moved.
Function ScrollTable(tid, target)
    Dim tbl, before, vis, cur, t, cell
    ScrollTable = False
    On Error Resume Next
    Set tbl = Find(tid)
    If tbl Is Nothing Then Exit Function
    before = 0: before = tbl.VerticalScrollbar.Position
    vis = tbl.VisibleRowCount: If vis < 1 Then vis = 1
    If before <= target And target < before + vis Then ScrollTable = True: Exit Function
    For t = target To before + 1 Step -1
        Err.Clear
        Find(tid).VerticalScrollbar.Position = t
        Settle
        cur = Find(tid).VerticalScrollbar.Position
        If Err.Number = 0 And cur <> before Then ScrollTable = True: Exit Function
    Next
    If target < before Then
        Err.Clear
        Find(tid).VerticalScrollbar.Position = target
        Settle
        If Find(tid).VerticalScrollbar.Position <> before Then ScrollTable = True: Exit Function
    End If
    Err.Clear
    Set tbl = Find(tid)
    If target > before Then Set cell = tbl.GetCell(vis - 1, 0) Else Set cell = tbl.GetCell(0, 0)
    cell.SetFocus
    If target > before Then Find("wnd[0]").sendVKey 82 Else Find("wnd[0]").sendVKey 80
    Settle
    If Err.Number = 0 And Find(tid).VerticalScrollbar.Position <> before Then ScrollTable = True
    Err.Clear
End Function

' Calls handler(tbl, visibleRow, absoluteRow, ctx) for every row of a table control, scrolling as needed.
Sub ForEachRow(tid, handler, ctx)
    Dim tbl, total, done, actual, vis, i, a, nxt, guard, f
    Set f = GetRef(handler)
    Set tbl = Find(tid)
    If tbl Is Nothing Then Exit Sub
    total = tbl.RowCount
    Set done = CreateObject("Scripting.Dictionary")
    ScrollTable tid, 0
    For guard = 0 To total + 5
        Set tbl = Find(tid)
        If tbl Is Nothing Then Exit For
        actual = 0
        On Error Resume Next
        actual = tbl.VerticalScrollbar.Position
        Err.Clear
        On Error GoTo 0
        vis = tbl.VisibleRowCount: If vis < 1 Then vis = 1
        For i = 0 To vis - 1
            a = actual + i
            If a < total And Not done.Exists(a) Then
                done.Add a, True
                Call f(tbl, i, a, ctx)
                Set tbl = Find(tid)
            End If
        Next
        If done.Count >= total Then Exit For
        nxt = -1
        For a = 0 To total - 1
            If Not done.Exists(a) Then nxt = a: Exit For
        Next
        If nxt < 0 Then Exit For
        If Not ScrollTable(tid, nxt) Then Exit For
    Next
    If done.Count < total Then
        AddWarning "CHECK IN MM02: " & (total - done.Count) & " row(s) of a table could not be reached"
    End If
End Sub

Sub SelectRow(tbl, visRow, absRow, want)
    Dim row
    On Error Resume Next
    Set row = Nothing
    Set row = tbl.GetAbsoluteRow(absRow)
    If Err.Number <> 0 Or row Is Nothing Then Err.Clear: Set row = tbl.Rows.ElementAt(visRow)
    If CBool(row.Selected) <> want Then row.Selected = want
    Err.Clear
End Sub

' Save the ids, names and texts of the open windows into the log (for troubleshooting).
' Writes the open windows to the log (what the script saw). Menus are left out (about 150 lines that never
' help) and the lines go to the log in one write: a dump took 30+ s in C48 before (2026-12-07).
Sub DumpScreen(what)
    Dim idx, w, all, i, el, t, id, out
    On Error Resume Next
    out = "  ---- screen (" & what & ") ----"
    For idx = 0 To 3
        Set w = Nothing
        Set w = Find("wnd[" & idx & "]")
        If Not w Is Nothing Then
            out = out & vbCrLf & "  wnd[" & idx & "] " & ElText(w)
            Set all = Tree(idx, "")
            For i = 0 To all.Count - 1
                Set el = all(i)
                t = RecType(el)
                id = RecGet(el, "id")
                If t <> "GuiMenu" And t <> "GuiMenubar" And InStr(id, "/mbar") = 0 Then
                    out = out & vbCrLf & "    " & t & "  " & RecGet(el, "name") & "  label=" & RecLabel(el) & _
                          "  text=" & RecGet(el, "text") & "  id=" & id
                End If
            Next
        End If
    Next
    LogLine out
    Err.Clear
End Sub

' ============================================================================================================
' Opening SAP (Python open_sap_session) - single sign-on only, no password is asked or stored
' ============================================================================================================
Function ConnectSap()
    Dim gui, app, exe, n, ci, si, conn, found, sysName, allowed
    ConnectSap = ""
    Set gui = GetSapGui()
    If gui Is Nothing Then
        exe = Setting("sap_logon_path", "C:\Program Files (x86)\SAP\FrontEnd\SAPgui\saplogon.exe")
        If Not fso.FileExists(exe) Then
            ConnectSap = "SAP Logon was not found (" & exe & "). Open SAP Logon by hand and start again."
            Exit Function
        End If
        LogLine "Starting SAP Logon: " & exe
        shell.Run """" & exe & """", 1, False
        For n = 1 To 60
            WScript.Sleep 1000
            Set gui = GetSapGui()
            If Not gui Is Nothing Then Exit For
        Next
        If gui Is Nothing Then ConnectSap = "SAP Logon did not start within 60 seconds.": Exit Function
    End If
    On Error Resume Next
    Set app = gui.GetScriptingEngine
    If Err.Number <> 0 Or app Is Nothing Then
        ConnectSap = "SAP GUI scripting is not available (" & Err.Description & "). It must be allowed for your " & _
                     "SAP user and in SAP GUI options (Accessibility & Scripting)."
        Exit Function
    End If
    Set found = Nothing
    For ci = 0 To app.Children.Count - 1
        Set conn = app.Children(CLng(ci))
        For si = 0 To conn.Children.Count - 1
            sysName = ""
            sysName = UCase(conn.Children(CLng(si)).Info.SystemName)
            If sysName = reqSystem Then Set found = conn.Children(CLng(si)): Exit For
        Next
        If Not found Is Nothing Then Exit For
    Next
    Err.Clear
    If found Is Nothing Then
        LogLine "Opening connection '" & reqLogon & "' (" & reqSystem & ")"
        Set conn = app.OpenConnection(reqLogon, True)
        If Err.Number <> 0 Or conn Is Nothing Then
            ConnectSap = "Cannot open '" & reqLogon & "' in SAP Logon (" & Err.Description & "). Log on to " & _
                         reqSystem & " by hand, then start again."
            Exit Function
        End If
        WScript.Sleep 2000
        Set found = conn.Children(0)
    End If
    Set session = found
    Set sapApp = app
    On Error GoTo 0
    If Not Find("wnd[0]/usr/pwdRSYST-BCODE") Is Nothing Then
        ConnectSap = "SAP asks for a password (single sign-on did not work). Log on to " & reqSystem & _
                     " by hand, then start the script again."
        Exit Function
    End If
    On Error Resume Next
    session.findById("wnd[0]").maximize
    Err.Clear
    sysName = UCase(session.Info.SystemName)
    LogLine "Connected: system " & sysName & ", client " & session.Info.Client & ", user " & session.Info.User
    On Error GoTo 0
    If sysName <> reqSystem Then
        ConnectSap = "Connected to " & sysName & ", but the file is for " & reqSystem & " - stopped, nothing was done."
        Exit Function
    End If
    allowed = UCase(Setting("allowed_systems", ""))
    If allowed <> "" And InStr(allowed, reqSystem) = 0 Then
        ConnectSap = "This file may only be used with " & allowed & " - stopped, nothing was done."
    End If
End Function

' True while the SAP session answers and is still the system of the request file.
' (C48, 2026-12-07: SAP went away at part 21 and the script failed the other 80 parts with "Object required".)
Function SessionAlive()
    Dim s
    SessionAlive = False
    On Error Resume Next
    If Not IsObject(session) Then Exit Function
    If session Is Nothing Then Exit Function
    s = ""
    s = session.Info.SystemName
    If Err.Number <> 0 Then Err.Clear: Exit Function
    SessionAlive = (UCase(s) = reqSystem)
End Function

' Connect again after the session was lost. True when it worked.
Function Reconnect()
    Dim e
    LogLine "SAP connection lost - connecting again"
    e = ""
    On Error Resume Next
    e = ConnectSap()
    If Err.Number <> 0 Then e = Err.Description: Err.Clear
    On Error GoTo 0
    Reconnect = False
    If e = "" And SessionAlive() Then
        treeCache.RemoveAll: treeIds.RemoveAll: colCache.RemoveAll
        If quiet Then
            On Error Resume Next
            session.LockSessionUI
            If Err.Number = 0 Then locked = True
            Err.Clear
            On Error GoTo 0
        End If
        LogLine "  reconnected"
        Reconnect = True
    Else
        LogLine "  could not connect again: " & e
    End If
End Function

' Faster and undisturbed while the script runs (SAP GUI Scripting API):
'   HistoryEnabled = False  "Disabling it will significantly improve the performance of SAP GUI"
'   AllowSystemMessages = False  system messages of the SAP administrators do not interrupt the script
'   LockSessionUI  only with /quiet (robot): nobody can click into the session while it works
' Everything is set back at the end, also after an error (RestoreSapGui).
Sub TuneSapGui()
    On Error Resume Next
    oldHistory = Empty: oldSysMsg = Empty
    oldHistory = sapApp.HistoryEnabled
    If Err.Number = 0 Then sapApp.HistoryEnabled = False
    Err.Clear
    oldSysMsg = sapApp.AllowSystemMessages
    If Err.Number = 0 Then sapApp.AllowSystemMessages = False
    Err.Clear
    If quiet Then
        session.LockSessionUI
        If Err.Number = 0 Then locked = True
    End If
    Err.Clear
End Sub

Sub RestoreSapGui()
    On Error Resume Next
    If locked Then session.UnlockSessionUI: locked = False
    Err.Clear
    If Not IsEmpty(oldHistory) Then sapApp.HistoryEnabled = oldHistory
    Err.Clear
    If Not IsEmpty(oldSysMsg) Then sapApp.AllowSystemMessages = oldSysMsg
    Err.Clear
End Sub

Function GetSapGui()
    On Error Resume Next
    Set GetSapGui = Nothing
    Set GetSapGui = GetObject("SAPGUI")
    If Err.Number <> 0 Then Err.Clear: Set GetSapGui = Nothing
End Function

' ============================================================================================================
' MM01 (Python SparePartCreator)
' ============================================================================================================
Sub StartMm01(p, matnr)
    Dim m, el, k, tech
    currentStep = "MM01 initial screen"
    OkCode "/nMM01"
    Set m = Find("wnd[0]/usr/ctxtRMMG1-MATNR")
    If m Is Nothing Then RowError "MM01 initial screen not found"
    m.text = matnr
    For Each tech In Array("RMMG1-MBRSH", "RMMG1-MTART")
        Set el = Find("wnd[0]/usr/cmb" & tech)
        If el Is Nothing Then RowError tech & " not found on the MM01 initial screen"
        SetValue el, FieldValue(p, "initial", tech), "combo"
    Next
    Dim mt, tx
    GetStatus mt, tx
    If mt = "E" Or mt = "A" Then RowError "MM01 initial screen error: " & tx
End Sub

Function SplitViews(text)
    Dim d, v
    Set d = CreateObject("Scripting.Dictionary")
    For Each v In Split(text, ";")
        If Trim(v) <> "" Then d(Norm(v)) = Trim(v)
    Next
    Set SplitViews = d
End Function

' orgValues: Dictionary SAP field name -> value (RMMG1-WERKS ...)
' SAP shows either the view list or - when default views are saved - the Org. Levels popup first
' (C48, 2026-12-07, valuation type NEW). Both orders are handled; the view list is opened from the
' Org. Levels popup (Select View(s)) so only the wanted views are used.
Sub OpenViews(views, orgValues)
    Dim btn, idx, n, k, viewsDone, askedViews, note
    currentStep = "view selection / org. levels"
    valTypeTyped = False
    If Not HasPopup(1) Then PressEnter 0
    WaitWhileLocked
    If Not HasPopup(1) Then
        CheckStatus "initial screen", False
        Set btn = FindButton(0, Array("Select View", "Sichtenauswahl"), Array("tbar[1]"))
        If Not btn Is Nothing Then PressEl btn
    End If
    viewsDone = False: askedViews = False
    For n = 1 To 8
        If HasPopup(2) Then
            note = PopupText(2)
            LogLine "  SAP note (closed): " & note
            Find("wnd[2]").sendVKey 0
            Settle
            If HasPopup(2) Then Find("wnd[2]").Close: Settle
            StopIfAlreadyThere note
        ElseIf ViewTableShown() Then
            If viewsDone Then RowError "View list shown again: " & StatusText()
            SetViews views
            viewsDone = True
            If Not PressId("wnd[1]/tbar[0]/btn[0]") Then PressEnter 1
        ElseIf HasPopup(1) Then
            Set idx = ScreenIndex(1)
            If idx.Exists("RMMG1-WERKS") Or idx.Exists("RMMG1-BWTAR") Then
                For Each k In orgValues.Keys
                    If idx.Exists(k) And orgValues(k) <> "" Then SetValue IdxEl(idx, k), orgValues(k), "text"
                Next
                If idx.Exists("RMMG1-BWTAR") And orgValues.Exists("RMMG1-BWTAR") Then valTypeTyped = True
                If Not viewsDone And Not askedViews And Not Find("wnd[1]/tbar[0]/btn[5]") Is Nothing Then
                    LogLine "  SAP showed the org. levels before the view list - opening the view list"
                    askedViews = True
                    PressId "wnd[1]/tbar[0]/btn[5]"
                Else
                    PressEnter 1
                    If Not HasPopup(2) Then StopIfAlreadyThere StatusText()
                    If HasPopup(1) And Not HasPopup(2) And Not ViewTableShown() Then
                        If ScreenIndex(1).Exists("RMMG1-WERKS") Then RowError "Org. levels not accepted: " & StatusText()
                    End If
                End If
            Else
                StopIfAlreadyThere PopupText(1)
                Exit For
            End If
        Else
            Exit For
        End If
    Next
    StopIfAlreadyThere StatusText()
    CheckStatus "org levels", False
End Sub

' SAP says "Material already maintained ..." in a popup or in the status bar. It means the valuation type exists, but
' only after the valuation type was typed on the Org. Levels box (before that it says nothing about NEW / UNV).
Function SaysAlreadyThere(text)
    SaysAlreadyThere = False
    If valTypeTyped Then SaysAlreadyThere = IsAlreadyMaintained(text)
End Function

Sub StopIfAlreadyThere(text)
    If SaysAlreadyThere(text) Then RowError ALREADY_THERE & text
End Sub

Function ViewTableShown()
    ViewTableShown = False
    If Not HasPopup(1) Then Exit Function
    ViewTableShown = Not (FindTable("wnd[1]/usr/tblSAPLMGMMTC_VIEW", 1, Array("MSICHTAUSW-DYTXT")) Is Nothing)
End Function

Function IsAlreadyMaintained(text)
    Dim t: t = Norm(text)
    IsAlreadyMaintained = (InStr(t, "already") > 0 And InStr(t, "maintained") > 0) Or _
                          (InStr(t, "bereits") > 0 And InStr(t, "gepflegt") > 0)
End Function

' Right after saving, SAP still holds the lock of the new material for a moment ("The group data for the
' material ... is locked by <user>", C48 2026-12-07). Wait 2 s and press Enter again, up to 5 times.
Sub WaitWhileLocked()
    Dim n, mt, tx, waited
    waited = 0
    For n = 1 To 5
        If HasPopup(1) Then Exit For
        GetStatus mt, tx
        If Not IsLockMessage(tx) Then Exit For
        WScript.Sleep 2000
        waited = waited + 2
        PressEnter 0
    Next
    If waited > 0 Then LogLine "  waited " & waited & " s: the material was still locked from saving"
End Sub

Function IsLockMessage(text)
    Dim t: t = Norm(text)
    IsLockMessage = (InStr(t, "locked by") > 0) Or (InStr(t, "gesperrt") > 0)
End Function

Sub SetViews(views)
    Dim tbl, k, missing
    PressId "wnd[1]/tbar[0]/btn[19]"                     ' deselect all
    Set tbl = FindTable("wnd[1]/usr/tblSAPLMGMMTC_VIEW", 1, Array("MSICHTAUSW-DYTXT"))
    If tbl Is Nothing Then RowError "View selection table not found"
    Set viewCtx = CreateObject("Scripting.Dictionary")
    Set viewCtx("wanted") = views
    Set viewCtx("found") = CreateObject("Scripting.Dictionary")
    ForEachRow tbl.Id, "ViewRow", viewCtx
    missing = ""
    For Each k In views.Keys
        If Not viewCtx("found").Exists(k) Then missing = missing & " '" & views(k) & "'"
    Next
    If missing <> "" Then RowError "Views not found in the popup:" & missing & " (check views_main in the SAP profile)"
End Sub

Sub ViewRow(tbl, i, absRow, ctx)
    Dim txt
    On Error Resume Next
    txt = ""
    txt = Norm(tbl.GetCell(i, 0).Text)
    Err.Clear
    On Error GoTo 0
    If txt = "" Then Exit Sub
    SelectRow tbl, i, absRow, ctx("wanted").Exists(txt)
    If ctx("wanted").Exists(txt) Then SetIn ctx("found"), txt, True
End Sub

' The org. level popup is skipped when defaults are saved in MM01 - check what SAP used.
Sub VerifyOrgHeader(p, idx)
    Dim nm, want, shown
    For Each nm In Array("RMMG1-WERKS", "RMMG1-LGNUM")
        If idx.Exists(nm) Then
            want = FieldValue(p, "org", nm)
            shown = Trim(ElText(IdxEl(idx, nm)))
            If shown <> "" And want <> "" And StripZeros(shown) <> StripZeros(want) Then
                RowError "SAP uses " & nm & "=" & shown & ", expected " & want & _
                         ". Fix the default org. levels in MM01 (or untick 'only on request')."
            End If
        End If
    Next
End Sub

Function StripZeros(s)
    Dim t: t = s
    Do While Left(t, 1) = "0" And Len(t) > 1: t = Mid(t, 2): Loop
    StripZeros = t
End Function

' Fill every field of the request's main screens that is on the current screen (by SAP name, else by label).
Sub FillMainFields(p, idx)
    Dim i, it, el
    For i = 0 To p("fields").Count - 1
        it = p("fields")(i)
        If it(0) <> "initial" And it(0) <> "org" And it(0) <> "valNew" And it(0) <> "valUnv" Then
            Set el = Nothing
            If it(1) <> "" Then
                If idx.Exists(it(1)) Then Set el = IdxEl(idx, it(1))
            Else
                Set el = FindByLabel(0, it(3), it(2) = "check")
            End If
            If Not el Is Nothing Then SetValue el, it(4), it(2)
        End If
    Next
End Sub

Function ElOnScreen(idx, name)
    ElOnScreen = idx.Exists(name)
End Function

' Basic data 1 > Additional data > descriptions in other languages.
Sub MaintainDescriptions(p)
    Dim btn, tbl, cLang, cText, i, lang, existing, emptyRows, it, cell, row
    currentStep = "Additional data - descriptions"
    If p("descs").Count = 0 Then Exit Sub
    If Not PressId("wnd[0]/tbar[1]/btn[30]") Then
        Set btn = FindButton(0, Array("Additional Data", "Zusatzdaten"), Array("tbar[1]"))
        If btn Is Nothing Then AddWarning "Additional Data button not found - other descriptions not set": Exit Sub
        PressEl btn
    End If
    CheckStatus "basic data 1", False
    Set tbl = FindTable(TABS & "ZU01/ssubTABFRA1:SAPLMGMM:2110/subSUB2:SAPLMGD1:8000/tblSAPLMGD1TC_KTXT", 0, _
                        Array("SKTEXT-SPRAS", "SKTEXT-MAKTX"))
    If tbl Is Nothing Then RowError "Description table (Additional data) not found"
    cLang = ColumnEnding(tbl, "SPRAS", 0)
    cText = ColumnEnding(tbl, "MAKTX", 1)
    Set existing = CreateObject("Scripting.Dictionary")
    Set emptyRows = CreateObject("Scripting.Dictionary")
    For i = 0 To tbl.VisibleRowCount - 1
        lang = ""
        On Error Resume Next
        lang = UCase(Trim(tbl.GetCell(i, cLang).Text))
        Err.Clear
        On Error GoTo 0
        If lang <> "" Then
            existing(lang) = i
        Else
            emptyRows.Add emptyRows.Count, i
        End If
    Next
    Dim nextEmpty: nextEmpty = 0
    For i = 0 To p("descs").Count - 1
        it = p("descs")(i)
        lang = UCase(it(0))
        If existing.Exists(lang) Then
            Set cell = tbl.GetCell(existing(lang), cText)
            If cell.Changeable And Trim(cell.Text) <> it(1) Then cell.Text = it(1)
        Else
            If nextEmpty >= emptyRows.Count Then RowError "No free line in the description table"
            row = emptyRows(nextEmpty): nextEmpty = nextEmpty + 1
            tbl.GetCell(row, cLang).Text = lang
            tbl.GetCell(row, cText).Text = it(1)
        End If
    Next
    PressEnter 0
    CheckStatus "descriptions", True
    If Not PressId("wnd[0]/tbar[1]/btn[27]") Then
        Set btn = FindButton(0, Array("Main Data", "Hauptdaten"), Array("tbar[1]"))
        If btn Is Nothing Then RowError "'Main Data' button not found"
        PressEl btn
    End If
End Sub

' ---------------------------------------------------------------- classification
Function ClassTable()
    Set ClassTable = FindTable("wnd[0]/usr/subSUBSCR_ZUORD:SAPLCLFM:1500/tblSAPLCLFMTC_OBJ_CLASS", 0, Array("-CLASS"))
End Function

Function CharTable()
    Dim t
    Set t = Find("wnd[0]/usr/subSUBSCR_BEWERT:SAPLCTMS:5000/tabsTABSTRIP_CHAR/tabpTAB1/" & _
                 "ssubTABSTRIP_CHAR_GR:SAPLCTMS:5100/tblSAPLCTMSCHARS_S")
    If t Is Nothing Then Set t = FindTable("", 0, Array("MWERT"))
    Set CharTable = t
End Function

Function HandleClassTypePopup()
    Dim all, i, el
    HandleClassTypePopup = False
    Set all = Tree(1, "usr")
    For i = 0 To all.Count - 1
        Set el = all(i)
        If RecType(el) = "GuiLabel" Or RecType(el) = "GuiTextField" Then
            If Norm(RecGet(el, "text")) = "material class" Or Norm(RecGet(el, "text")) = "materialklasse" Then
                RecEl(el).SetFocus
                If Not PressId("wnd[1]/tbar[0]/btn[0]") Then Find("wnd[1]").sendVKey 2: Settle
                HandleClassTypePopup = True
                Exit Function
            End If
        End If
    Next
End Function

Function CharKey(s)
    CharKey = Norm(Replace(s & "", "*", ""))
End Function

' Python _match_char: the key may be "ECL_BAB168001 Material Group"; SAP cuts long names on the screen.
Function MatchChar(key, cands)
    Dim parts2, c
    MatchChar = False
    parts2 = Split(key, " ", 2)
    If UBound(parts2) = 1 Then
        If RegexTest(parts2(0), "[_\d]") Then
            If MatchChar(parts2(0), cands) Or MatchChar(parts2(1), cands) Then MatchChar = True: Exit Function
        End If
    End If
    For Each c In cands.Items
        If c <> "" Then
            If key = c Then MatchChar = True: Exit Function
            If Len(c) >= 12 And Left(key, Len(c)) = c Then MatchChar = True: Exit Function
        End If
    Next
End Function

Function CharTabs()
    Dim ts, d, i
    Set d = CreateObject("Scripting.Dictionary")
    Set ts = Find("wnd[0]/usr/subSUBSCR_BEWERT:SAPLCTMS:5000/tabsTABSTRIP_CHAR")
    If Not ts Is Nothing Then
        On Error Resume Next
        For i = 0 To ts.Children.Count - 1
            d.Add d.Count, ts.Children.ElementAt(i)
        Next
        Err.Clear
    End If
    Set CharTabs = d
End Function

' Fill the characteristic values; returns the mandatory (*) characteristics that stay empty (text, ";" separated).
Function FillCharacteristics(p)
    Dim vals, i, it, tabs, t, k, tbl
    FillCharacteristics = ""
    Set vals = CreateObject("Scripting.Dictionary")
    For i = 0 To p("chars").Count - 1
        it = p("chars")(i)
        vals(CharKey(it(0))) = it(1)
    Next
    Set tbl = CharTable()
    If tbl Is Nothing Then
        If vals.Count > 0 Then AddWarning "Characteristic table not found - values not filled"
        Exit Function
    End If
    Set charCtx = CreateObject("Scripting.Dictionary")
    Set charCtx("vals") = vals
    Set charCtx("done") = CreateObject("Scripting.Dictionary")
    charCtx("open") = ""
    charCtx("seen") = ""
    charCtx("notTaken") = ""
    Set tabs = CharTabs()
    If tabs.Count <= 1 Then
        ForEachRow tbl.Id, "CharRow", charCtx
    Else
        For t = 0 To tabs.Count - 1
            On Error Resume Next
            Set tabs = CharTabs()
            tabs(t).Select
            Settle
            Err.Clear
            On Error GoTo 0
            Set tbl = CharTable()
            If Not tbl Is Nothing Then ForEachRow tbl.Id, "CharRow", charCtx
        Next
        On Error Resume Next
        Set tabs = CharTabs()
        tabs(0).Select
        Settle
        Err.Clear
        On Error GoTo 0
    End If
    LogLine "  class characteristics: " & charCtx("seen")
    If charCtx("notTaken") <> "" Then AddWarning "CHECK IN MM02: SAP did not take characteristic value(s)" & charCtx("notTaken")
    For Each k In vals.Keys
        If (k = "use for (de)" Or k = "use for (en)") And Not charCtx("done").Exists(k) Then
            AddWarning "'Use for' NOT written: this class has no characteristic '" & k & "'"
        End If
    Next
    FillCharacteristics = charCtx("open")
End Function

Sub CharRow(tbl, i, absRow, ctx)
    Dim cols, cVal, c, raw, cands, txt, vcell, mandatory, key, k, value, maxlen, back, lastName
    Set cols = TableColumns(tbl)
    cVal = ColumnEnding(tbl, "MWERT", 3)
    Set raw = CreateObject("Scripting.Dictionary")
    On Error Resume Next
    For c = 0 To cols.Count - 1
        If c <> cVal Then
            txt = ""
            txt = Trim(tbl.GetCell(i, c).Text)
            Err.Clear
            If txt <> "" Then raw.Add raw.Count, txt
        End If
    Next
    On Error GoTo 0
    If raw.Count = 0 Then Exit Sub
    Set cands = CreateObject("Scripting.Dictionary")
    mandatory = False
    For c = 0 To raw.Count - 1
        cands.Add cands.Count, CharKey(raw(c))
        If Right(raw(c), 1) = "*" Then mandatory = True
    Next
    If raw.Count >= 2 Then cands.Add cands.Count, CharKey(raw(0) & " " & raw(1))
    lastName = raw(raw.Count - 1)
    ctx("seen") = ctx("seen") & lastName & ", "
    Set vcell = tbl.GetCell(i, cVal)
    key = ""
    For Each k In ctx("vals").Keys
        If Not ctx("done").Exists(k) Then
            If MatchChar(k, cands) Then key = k: Exit For
        End If
    Next
    If key <> "" Then
        If Not vcell.Changeable Then
            ctx("notTaken") = ctx("notTaken") & " " & lastName & " (not changeable)"
        ElseIf Trim(vcell.Text) = "" Then
            value = ctx("vals")(key)
            maxlen = 0
            On Error Resume Next
            maxlen = vcell.MaxLength
            Err.Clear
            On Error GoTo 0
            If maxlen > 0 And Len(value) > maxlen Then
                If key = "use for (de)" Or key = "use for (en)" Then
                    RowError "'" & lastName & "' allows " & maxlen & " characters, the text has " & Len(value) & _
                             ": '" & value & "' - shorten the machine name or the lines"
                End If
                AddWarning "'" & lastName & "' cut to " & maxlen & " characters"
                value = Left(value, maxlen)
            End If
            vcell.Text = value
            back = value
            On Error Resume Next
            back = Trim(tbl.GetCell(i, ColumnEnding(tbl, "MWERT", 3)).Text)
            Err.Clear
            On Error GoTo 0
            If UCase(back) <> UCase(Trim(value)) Then
                ctx("notTaken") = ctx("notTaken") & " " & lastName & "=" & value
            Else
                LogLine "  characteristic '" & lastName & "' = " & value
            End If
        End If
        SetIn ctx("done"), key, True
    ElseIf mandatory And Trim(vcell.Text) = "" Then
        ctx("open") = ctx("open") & lastName & "; "
    End If
End Sub

Sub SetClassStatus(status)
    Dim tbl, cols, cStat, c, cell
    Set tbl = ClassTable()
    Set cols = TableColumns(tbl)
    cStat = 3
    For c = 0 To cols.Count - 1
        If InStr(cols(c), "STATU") > 0 Then cStat = c: Exit For
    Next
    Set cell = tbl.GetCell(0, cStat)
    If Trim(cell.Text) <> status Then cell.Text = status
End Sub

' After leaving the classification: SAP's complaint (popup or status bar); popups are closed.
Function ClassMessage()
    Dim msgs, n, m, t, last
    msgs = ""
    For n = 1 To 3
        If Not HasPopup(1) Or Not Find("wnd[1]/usr/btnSPOP-OPTION1") Is Nothing Then Exit For
        last = PopupText(1)
        msgs = msgs & last & " | "
        PressEnter 1
        If HasPopup(1) Then
            If PopupText(1) = last Then Find("wnd[1]").sendVKey 12: Settle
        End If
    Next
    GetStatus m, t
    If m = "E" Or m = "A" Then msgs = msgs & t
    If Right(msgs, 3) = " | " Then msgs = Left(msgs, Len(msgs) - 3)
    ClassMessage = msgs
End Function

Sub PressClassNext()
    If Not PressId("wnd[0]/tbar[1]/btn[8]") Then PressEnter 0
End Sub

' One step of the classification screen; state("class"): 0 = enter class, 1 = characteristics, 2 = leave, 3 = done.
Sub DoClassification(p, state)
    Dim tbl, cols, cClass, c, cell, msg, fallback, openMand, m, t, cleared
    currentStep = "Classification"
    Set tbl = ClassTable()
    fallback = Setting("class_status_fallback", "")
    If state("class") = 0 Then
        Set cols = TableColumns(tbl)
        cClass = 0
        For c = 0 To cols.Count - 1
            If Right(cols(c), 6) = "-CLASS" Then cClass = c: Exit For
        Next
        Set cell = tbl.GetCell(0, cClass)
        If UCase(Trim(cell.Text)) <> UCase(p("class")) Then cell.Text = p("class")
        PressEnter 0
        msg = ClassMessage()
        If CharTable() Is Nothing Then
            If msg = "" Then msg = StatusText()
            RowError "Class " & p("class") & " not accepted: " & msg
        End If
        If msg <> "" Then LogLine "  class message: " & msg
        state("class") = 1
        Exit Sub
    End If
    If state("class") = 1 Then
        openMand = FillCharacteristics(p)
        If openMand <> "" And fallback <> "" Then
            SetClassStatus fallback
            state("statusSet") = True
            AddWarning "class status " & fallback & " (mandatory empty: " & openMand & ")"
        End If
        state("class") = 2
    End If
    PressClassNext
    msg = ClassMessage()
    If ClassTable() Is Nothing Then Exit Sub                ' moved on to Purchasing
    If msg = "" Then
        GetStatus m, t
        If m = "W" Then AddWarning t: PressEnter 0
        Exit Sub
    End If
    If state("statusSet") Or fallback = "" Then
        If fallback = "" Then msg = msg & " || class_status_fallback is empty in the SAP profile"
        RowError "[Classification] " & msg
    End If
    LogLine "  classification incomplete -> status " & fallback & " (" & msg & ")"
    SetClassStatus fallback
    state("statusSet") = True
    AddWarning "class status " & fallback & ": " & msg
    PressClassNext
    msg = ClassMessage()
    If msg <> "" And Not ClassTable() Is Nothing And IsYes(Setting("clear_rejected_char_values", "Y")) Then
        cleared = ClearCharsNamedIn(msg)
        If cleared <> "" Then
            AddWarning "CHECK IN MM02: SAP rejected value(s) " & cleared & " - left empty"
            PressClassNext
            msg = ClassMessage()
        End If
    End If
    If msg <> "" And Not ClassTable() Is Nothing Then
        RowError "[Classification] still refused with status " & fallback & ": " & msg
    End If
End Sub

Function ClearCharsNamedIn(msg)
    Set clearCtx = CreateObject("Scripting.Dictionary")
    clearCtx("msg") = LCase(msg)
    clearCtx("cleared") = ""
    Dim tbl
    Set tbl = CharTable()
    If Not tbl Is Nothing Then ForEachRow tbl.Id, "ClearRow", clearCtx
    ClearCharsNamedIn = clearCtx("cleared")
End Function

Sub ClearRow(tbl, i, absRow, ctx)
    Dim cols, cVal, c, txt, named, vcell, value
    Set cols = TableColumns(tbl)
    cVal = ColumnEnding(tbl, "MWERT", 3)
    named = False
    On Error Resume Next
    For c = 0 To cols.Count - 1
        If c <> cVal Then
            txt = ""
            txt = Trim(tbl.GetCell(i, c).Text)
            If Len(txt) >= 5 And InStr(ctx("msg"), LCase(Replace(txt, "*", ""))) > 0 Then named = True
        End If
    Next
    Set vcell = tbl.GetCell(i, cVal)
    value = Trim(vcell.Text)
    If named And value <> "" And vcell.Changeable Then
        vcell.Text = ""
        ctx("cleared") = ctx("cleared") & " " & txt & "=" & value
    End If
    Err.Clear
End Sub

' ---------------------------------------------------------------- purchase order text
Function Editor()
    Dim all, i, el, ed
    Set ed = Find(PO_AREA & "/cntlLONGTEXT_BESTELL/shellcont/shell")
    Set Editor = ed
    If Not ed Is Nothing Then Exit Function
    Set all = Tree(0, "usr")
    For i = 0 To all.Count - 1
        Set el = all(i)
        If RecType(el) = "GuiShell" Then
            If RecGet(el, "subtype") = "TextEdit" Then Set Editor = RecEl(el): Exit Function
        End If
    Next
End Function

Function LeaveEditor()
    Dim idx, target, k
    LeaveEditor = False
    Set idx = ScreenIndex(0)
    Set target = IdxEl(idx, "MAKT-MAKTX")
    On Error Resume Next
    If target Is Nothing Then
        For Each k In idx.Keys
            If IsTrue(RecGet(idx(k), "changeable")) Then Set target = IdxEl(idx, k): Exit For
        Next
    End If
    If target Is Nothing Then Exit Function
    target.SetFocus
    target.caretPosition = 0
    Err.Clear
    LeaveEditor = True
End Function

' As the user's working recording: text ending with vbCr, flagged as changed, cursor at the end, leave the editor.
Function WriteEditor(ed, text, what)
    Dim body, n, shown
    body = Replace(Replace(text, vbCrLf, vbLf), vbLf, vbCr)
    Do While Right(body, 1) = vbCr: body = Left(body, Len(body) - 1): Loop
    body = body & vbCr
    ed.Text = body
    On Error Resume Next
    ed.modifiedStatusChanged True
    If Err.Number <> 0 Then Err.Clear: ed.ModifiedStatus = 1
    Err.Clear
    n = Len(body) - 1
    ed.setSelectionIndexes n, n
    Err.Clear
    On Error GoTo 0
    LeaveEditor
    ' SAP GUI hands the text over to SAP in the background; there is no signal for "done", so the pause
    ' stays (po_text_wait, 1.5 s as in the Python tool). The log shows its share of the time per part.
    WScript.Sleep CLng(Seconds(Setting("po_text_wait", "1.5")) * 1000)
    shown = Trim(Replace(Replace(ed.Text & "", vbCr, ""), vbLf, ""))
    LogLine "  PO text " & what & " written: " & Replace(Trim(body), vbCr, " / ")
    WriteEditor = (shown <> "")
End Function

' ---------------------------------------------------------------- main record
Function CreateMain(p)
    Dim views, org, state, last, same, n, txt, tab, idx, basic1, mt, tx, cur, before, m
    Set views = SplitViews(Setting("views_main", ""))
    Set org = CreateObject("Scripting.Dictionary")
    For Each n In Array("RMMG1-WERKS", "RMMG1-LGORT", "RMMG1-LGNUM", "RMMG1-LGTYP", "RMMG1-DISPR", "RMMG1-PROPR")
        org(n) = FieldValue(p, "org", n)
    Next
    StartMm01 p, ""
    OpenViews views, org
    Set state = CreateObject("Scripting.Dictionary")
    state("desc") = False: state("class") = 0: state("statusSet") = False
    last = "": same = 0
    For n = 1 To 80
        If HasPopup(1) Then
            If Not Find("wnd[1]/usr/btnSPOP-OPTION1") Is Nothing Then Exit For   ' "Last data screen reached - save?"
            If Not HandleClassTypePopup() Then
                txt = PopupText(1)
                If InStr(LCase(txt), "blank text") > 0 Or InStr(LCase(txt), "leere texte") > 0 Then
                    LogLine "  popup: " & txt      ' the PO texts are completed and checked after saving
                Else
                    LogLine "  popup: " & txt
                    AddWarning "popup: " & txt
                End If
                PressEnter 1
                If HasPopup(1) Then
                    If PopupText(1) = txt Then RowError "Stuck on popup: " & txt
                End If
            End If
        Else
            tab = TabId()
            currentStep = "screen " & tab
            If (tab = "" Or tab = "SP03") And state("class") < 3 And Not ClassTable() Is Nothing Then
                before = state("class")
                DoClassification p, state
                If before = 2 Or state("class") = 2 Then
                    If ClassTable() Is Nothing Then
                        state("class") = 3
                    Else
                        same = same + 1
                        If same > 3 Then RowError "Classification does not continue: " & StatusText()
                    End If
                End If
            Else
                Set idx = ScreenIndex(0)
                FillMainFields p, idx
                VerifyOrgHeader p, idx
                basic1 = (tab = "SP01") Or (idx.Exists("MARA-MEINS") And idx.Exists("MARA-MATKL") And idx.Exists("MARA-SPART"))
                If basic1 And Not state("desc") Then
                    MaintainDescriptions p
                    state("desc") = True
                Else
                    ' no PO text here: SAP does not keep it while the material is new. EnsurePoTexts writes both languages
                    ' in MM02 after saving (C48, 2026-12-15).
                    PressEnter 0
                    GetStatus mt, tx
                    If mt = "E" Or mt = "A" Then RowError "[" & tab & "] " & tx
                    If mt = "W" Then AddWarning tx: PressEnter 0
                    cur = TabId()
                    If cur = tab And tab = last And Not HasPopup(1) Then
                        same = same + 1
                        If same >= 3 Then RowError "Screen " & tab & " does not advance: " & StatusText()
                    Else
                        same = 0
                    End If
                    last = tab
                End If
            End If
        End If
        If n = 80 Then RowError "Too many screens - aborted"
    Next
    ' save
    currentStep = "save"
    PressId "wnd[1]/usr/btnSPOP-OPTION1"
    ConfirmSavePopups
    GetStatus mt, tx
    m = RegexFind(tx, "\b(\d{5,18})\b")
    If mt = "E" Or mt = "A" Or m = "" Then
        If InStr(UCase(tx), "ZMDMVAL2CLASS") > 0 Then
            tx = tx & " -> the CLASS does not fit the valuation class (spare part 3040 / consumable 3041): " & _
                 "choose another class for this part"
        End If
        RowError "Save failed / no material number in the status bar: " & tx
    End If
    CreateMain = m
End Function

Sub ConfirmSavePopups()
    Dim n
    For n = 1 To 3
        If Not HasPopup(1) Then Exit Sub
        If Not PressId("wnd[1]/usr/btnSPOP-OPTION1") Then PressEnter 1
    Next
End Sub

' ---------------------------------------------------------------- valuation types NEW / UNV
' NEW / UNV is in SAP already (e.g. from a run that stopped halfway): not an error. The step is done, the note goes to
' the log and with the results file to the app.
Sub NoteAlreadyThere(which, text)
    LogLine "  " & which & " was already in SAP - not changed (SAP: " & text & ")"
    AddWarning which & " was already in SAP, not changed"
    BackToStart
End Sub

Sub CreateValuationType(p, matnr, which)
    Dim screen, org, views, n, idx, i, it, el, mt, tx, msg, valType, found
    currentStep = "valuation type " & which
    If which = "NEW" Then screen = "valNew" Else screen = "valUnv"
    valType = FieldValue(p, screen, "RMMG1-BWTAR")
    Set org = CreateObject("Scripting.Dictionary")
    org("RMMG1-WERKS") = FieldValue(p, "org", "RMMG1-WERKS")
    org("RMMG1-BWTAR") = valType
    Set views = SplitViews(Setting("views_valuation", "Accounting 1"))
    StartMm01 p, matnr
    On Error Resume Next
    OpenViews views, org
    If Err.Number <> 0 Then
        msg = Err.Description
        If Err.Number = vbObjectError + ERR_ROW And Left(msg, Len(ALREADY_THERE)) = ALREADY_THERE Then
            Err.Clear
            On Error GoTo 0
            NoteAlreadyThere which, Mid(msg, Len(ALREADY_THERE) + 1)
            Exit Sub
        End If
        Err.Clear
        On Error GoTo 0
        RowError which & ": " & msg
    End If
    On Error GoTo 0
    For n = 1 To 3
        If HasPopup(1) And Find("wnd[1]/usr/btnSPOP-OPTION1") Is Nothing Then
            msg = PopupText(1)
            If SaysAlreadyThere(msg) Then NoteAlreadyThere which, msg: Exit Sub
            LogLine "  popup: " & msg
            PressEnter 1
        End If
    Next
    Set idx = ScreenIndex(0)
    If Not idx.Exists("MBEW-BKLAS") Then
        msg = StatusText()
        If SaysAlreadyThere(msg) Then NoteAlreadyThere which, msg: Exit Sub
    End If
    If Not idx.Exists("MBEW-BKLAS") Then RowError which & ": Accounting 1 not reached (" & StatusText() & ")"
    For i = 0 To p("fields").Count - 1
        it = p("fields")(i)
        If it(0) = screen And it(1) <> "RMMG1-BWTAR" Then
            If idx.Exists(it(1)) Then SetValue IdxEl(idx, it(1)), it(4), it(2)
        End If
    Next
    PressEnter 0
    CheckStatus which & " accounting 1", True
    If Find("wnd[1]/usr/btnSPOP-OPTION1") Is Nothing And Not HasPopup(1) Then
        PressEnter 0
        CheckStatus which & " accounting 1", True
    End If
    If Not PressId("wnd[1]/usr/btnSPOP-OPTION1") Then PressId "wnd[0]/tbar[0]/btn[11]"
    ConfirmSavePopups
    GetStatus mt, tx
    If mt = "E" Or mt = "A" Then RowError which & ": save failed: " & tx
    LogLine "  " & which & ": " & tx
End Sub

' ---------------------------------------------------------------- PO text in English and German
' As the user's recordings in MM02 (C48, 2026-12-15 and 2026-12-22): the list "Langs maintained" has one button per
' language (btnSELE[0,row]) that shows its text; btnTEAN adds a language, copied from the one SAP already has.
' Every text is compared as a whole, so a German text in the English place is found and corrected.
Sub EnsurePoTexts(p, matnr)
    Dim want, lab, round, changed, problems
    Set want = CreateObject("Scripting.Dictionary")
    ' English first and saved, then German: SAP copies German from the English text it already has, and a German text
    ' can no longer take the place of an English one that is not saved yet (C48, 2026-12-15).
    want("EN") = p("po")("EN")
    want("DE") = ""
    If p("po").Exists("DE") Then want("DE") = p("po")("DE")
    If want("DE") = "" Then want("DE") = p("po")("EN")
    Set problems = CreateObject("Scripting.Dictionary")
    For round = 1 To 2
        changed = False
        For Each lab In want.Keys
            currentStep = "PO text " & lab & " in MM02"
            If Not OpenPoText(p, matnr, "MM02") Then
                AddWarning "PO TEXT NOT CHECKED (MM02 did not show it: " & StatusText() & ") - look at English and German in MM02"
                DumpScreen "PO texts"
                BackToStart
                Exit Sub
            End If
            LogLine "  PO text languages in SAP: " & PoLangList()
            If SelectPoLang(lab) Then
                If Not SameText(PoShown(), want(lab)) Then
                    changed = True
                    WritePoLang lab, want(lab)
                    SavePoTexts lab
                End If
            ElseIf AddPoLang(lab) Then
                changed = True
                WritePoLang lab, want(lab)
                SavePoTexts lab
            End If
        Next
        If changed Then
            If Not IsYes(Setting("verify_po_text", "Y")) Then Exit For
            currentStep = "PO text check in MM03"
            If Not OpenPoText(p, matnr, "MM03") Then
                AddWarning "PO TEXT NOT CHECKED (MM03 did not show it: " & StatusText() & ") - look at English and German in MM03"
                BackToStart
                Exit Sub
            End If
        End If
        problems.RemoveAll
        For Each lab In want.Keys
            CheckPoLang lab, want(lab), problems
        Next
        If problems.Count = 0 Then Exit For
    Next
    If problems.Count > 0 Then DumpScreen "PO texts"
    For Each lab In problems.Keys
        AddWarning problems(lab)
    Next
    BackToStart
End Sub

' Shows the Purchase Order Text of a material in MM02 or MM03.
Function OpenPoText(p, matnr, tcode)
    Dim m, n, pidx, views, viewsDone, askedViews, poTab
    OpenPoText = False
    OkCode "/n" & tcode
    Set m = Find("wnd[0]/usr/ctxtRMMG1-MATNR")
    If m Is Nothing Then Exit Function
    m.text = matnr
    PressEnter 0
    WaitWhileLocked
    ' As in MM01, SAP may show the org. levels before the view list (C48, 2026-12-07): open the list from there.
    Set views = CreateObject("Scripting.Dictionary")
    views(Norm("Purchase Order Text")) = "Purchase Order Text"
    viewsDone = False: askedViews = False
    For n = 1 To 6
        If HasPopup(2) Then
            Find("wnd[2]").sendVKey 0: Settle
            If HasPopup(2) Then Find("wnd[2]").Close: Settle
        ElseIf ViewTableShown() Then
            If viewsDone Then Exit For
            SetViews views
            viewsDone = True
            If Not PressId("wnd[1]/tbar[0]/btn[0]") Then PressEnter 1
        ElseIf HasPopup(1) Then
            Set pidx = ScreenIndex(1)
            If pidx.Exists("RMMG1-WERKS") Then SetValue IdxEl(pidx, "RMMG1-WERKS"), FieldValue(p, "org", "RMMG1-WERKS"), "text"
            If Not viewsDone And Not askedViews And Not Find("wnd[1]/tbar[0]/btn[5]") Is Nothing Then
                askedViews = True
                PressId "wnd[1]/tbar[0]/btn[5]"
            Else
                PressEnter 1
            End If
        Else
            Exit For
        End If
    Next
    If Editor() Is Nothing Then
        ' SAP opened other views: go to the Purchase Order Text tab if it is there
        Set poTab = Find(TABS & "SP11")
        If Not poTab Is Nothing Then poTab.Select: Settle
    End If
    OpenPoText = Not (Editor() Is Nothing)
End Function

Function PoTable()
    Set PoTable = FindTable(PO_AREA & "/tblSAPLMGD1TC_LONGTEXT", 0, Array("SELE"))
End Function

' How SAP may name a language: key or name, in the logon language English or German.
Function PoLangNames(lab)
    If lab = "EN" Then
        PoLangNames = Array(Setting("po_copy_from_key", "E"), "E", "EN", "English", "Englisch")
    Else
        PoLangNames = Array(Setting("po_de_language_key", "D"), "D", "DE", "German", "Deutsch")
    End If
End Function

' The language written in a row of "Langs maintained" ("" = empty row).
Function PoRowText(tbl, row)
    Dim c, n, t
    PoRowText = ""
    On Error Resume Next
    n = 0
    n = tbl.Columns.Count
    For c = 1 To n - 1
        t = ""
        t = Trim(tbl.GetCell(row, c).Text & "")
        Err.Clear
        If t <> "" Then PoRowText = t: Exit Function
    Next
End Function

Function PoLangRow(lab)
    Dim tbl, i, t, w
    PoLangRow = -1
    Set tbl = PoTable()
    If tbl Is Nothing Then Exit Function
    For i = 0 To tbl.VisibleRowCount - 1
        t = Norm(PoRowText(tbl, i))
        If t <> "" Then
            For Each w In PoLangNames(lab)
                If t = Norm(w) Then PoLangRow = i: Exit Function
            Next
        End If
    Next
End Function

Function PoLangList()
    Dim tbl, i, t, out
    out = ""
    Set tbl = PoTable()
    If tbl Is Nothing Then PoLangList = "list not found": Exit Function
    For i = 0 To tbl.VisibleRowCount - 1
        t = PoRowText(tbl, i)
        If t <> "" Then
            If out <> "" Then out = out & ", "
            out = out & t
        End If
    Next
    If out = "" Then out = "none"
    PoLangList = out
End Function

' Shows the text of a language. False: SAP does not have the language.
Function SelectPoLang(lab)
    Dim row
    SelectPoLang = False
    row = PoLangRow(lab)
    If row < 0 Then Exit Function
    If Not PressId(PO_AREA & "/tblSAPLMGD1TC_LONGTEXT/btnSELE[0," & row & "]") Then PressEl PoTable().GetCell(row, 0)
    CloseNote "changing the language of the PO text"
    SelectPoLang = True
End Function

Function PoShown()
    Dim ed
    PoShown = ""
    Set ed = Editor()
    If Not ed Is Nothing Then PoShown = ed.Text & ""
End Function

' Same text, whatever line breaks and spaces SAP uses.
Function SameText(a, b)
    Dim re
    Set re = New RegExp
    re.Pattern = "\s+": re.Global = True
    SameText = (re.Replace(a & "", "") = re.Replace(b & "", ""))
End Function

' Adds a language (button Create Text). Afterwards the editor belongs to the new language.
Function AddPoLang(lab)
    Dim btn, all, i, el, newLang, copyFrom, other
    AddPoLang = False
    If lab = "EN" Then other = "DE" Else other = "EN"
    Set btn = Find(PO_AREA & "/btnTEAN")
    If btn Is Nothing Then
        Set all = Tree(0, "usr")
        For i = 0 To all.Count - 1
            Set el = all(i)
            If RecType(el) = "GuiButton" Then
                If RecGet(el, "name") = "TEAN" Or InStr(Norm(RecGet(el, "tooltip")), "create") > 0 Then Set btn = RecEl(el): Exit For
            End If
        Next
    End If
    If btn Is Nothing Then LogLine "  PO text " & lab & ": button for a new language not found": Exit Function
    PressEl btn
    Set newLang = Find("wnd[1]/usr/cmbDESC_LANGU_NEW")
    If newLang Is Nothing Then
        LogLine "  PO text " & lab & ": the box for a new language did not open"
        CloseNote "adding a language"
        Exit Function
    End If
    If Not PickCombo(newLang, PoLangNames(lab)) Then
        CloseNote "adding a language"
        Exit Function
    End If
    Set copyFrom = Find("wnd[1]/usr/cmbDESC_LANGU_NEW_VORLAGE")
    If Not copyFrom Is Nothing Then
        If PoLangRow(other) >= 0 Then PickCombo copyFrom, PoLangNames(other)
    End If
    If Not PressId("wnd[1]/tbar[0]/btn[0]") Then PressEnter 1
    If HasPopup(1) Then
        CloseNote "adding a language"
        Exit Function
    End If
    ' The copy shows whether SAP took the text written before: the log says it for the next run in C48.
    If PoLangRow(other) >= 0 Then
        If Trim(Replace(Replace(PoShown(), vbCr, ""), vbLf, "")) = "" Then
            LogLine "  PO text " & lab & " added, the copy of " & other & " is empty (SAP did not take the " & other & " text)"
        Else
            LogLine "  PO text " & lab & " added, copied from " & other & ": " & Left(Replace(PoShown(), vbCr, " / "), 60)
        End If
    End If
    AddPoLang = True
End Function

' Writes the text of the language on the screen and lets SAP check the screen: only then SAP has the text. A button
' pressed right after writing (new language, another language, Save) loses it (C48, 2026-10-16 and 2026-12-22).
' SAP then shows what it really has: if that is not the text, it is written once more.
Sub WritePoLang(lab, text)
    Dim ed, attempt, how
    For attempt = 1 To 2
        Set ed = Editor()
        If ed Is Nothing Then LogLine "  PO text " & lab & ": text box not found": Exit Sub
        WriteEditor ed, text, lab
        how = ConfirmPoScreen()
        If SameText(PoShown(), text) Then
            LogLine "  PO text " & lab & ": taken by SAP (" & how & ")"
            Exit Sub
        End If
        LogLine "  PO text " & lab & ": SAP did not take it (" & how & "), it shows: " & Left(Replace(PoShown(), vbCr, " / "), 60)
    Next
End Sub

' SAP reads the screen and stays on it: button "Check Screen Data", else Enter and back to the tab. Returns the way.
Function ConfirmPoScreen()
    Dim btn, tab
    Set btn = FindButton(0, Array("Check Screen Data", "Bildschirmdaten pr" & ChrW(252) & "fen", "Bildschirmdaten pruefen", _
                                  "Check screen"), Array("tbar[1]"))
    If Not btn Is Nothing Then
        PressEl btn
        ConfirmPoScreen = "Check Screen Data"
        CloseNote "confirming the PO text"
        Exit Function
    End If
    ' On the last view Enter asks whether to save: cancelled here, the texts are saved afterwards.
    PressEnter 0
    ConfirmPoScreen = "Enter"
    CloseNote "confirming the PO text"
    If Editor() Is Nothing Then
        Set tab = Find(TABS & "SP11")
        If Not tab Is Nothing Then tab.Select: Settle
    End If
End Function

Sub SavePoTexts(lab)
    Dim n, mt, tx
    If Not PressId("wnd[0]/tbar[0]/btn[11]") Then Find("wnd[0]").sendVKey 11: Settle
    For n = 1 To 3
        If Not HasPopup(1) Then Exit For
        LogLine "  popup while saving the PO text " & lab & ": " & PopupText(1)
        If Not PressId("wnd[1]/usr/btnSPOP-OPTION1") Then PressEnter 1
    Next
    GetStatus mt, tx
    LogLine "  PO text " & lab & " saved: " & tx
End Sub

Sub CheckPoLang(lab, text, problems)
    Dim shown
    If Not SelectPoLang(lab) Then
        problems(lab) = "PO TEXT MISSING IN SAP (" & lab & ") - add it in MM02"
        Exit Sub
    End If
    shown = Trim(Replace(Replace(PoShown(), vbCr, " "), vbLf, " "))
    If SameText(shown, text) Then
        LogLine "  PO text " & lab & " in SAP: OK (" & Left(shown, 60) & ")"
    ElseIf shown = "" Then
        problems(lab) = "PO TEXT MISSING IN SAP (" & lab & ") - add it in MM02"
    Else
        problems(lab) = "PO TEXT WRONG IN SAP (" & lab & ") - correct it in MM02, SAP shows: " & Left(shown, 60)
    End If
End Sub

' A box on top of the PO text: its text goes to the log, then Cancel.
Sub CloseNote(when)
    If Not HasPopup(1) Then Exit Sub
    LogLine "  popup after " & when & ": " & PopupText(1)
    Find("wnd[1]").sendVKey 12
    Settle
End Sub

' ============================================================================================================
' Duplicate check in SAP (Python DuplicateChecker): MM03 > F4 on Material > search by part number / description
' Returns "" (nothing found that stops) or the reasons; similar hits become warnings.
' ============================================================================================================
Function Alnum(s)
    Dim re
    Set re = New RegExp
    re.Pattern = "[^0-9A-Z\u3005-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFF66-\uFF9F]": re.Global = True   ' Japanese, Chinese, Korean count like letters
    Alnum = re.Replace(UCase(s & ""), "")
End Function

' "320-A247-M01-108" -> 320, A, 247, M, 01, 108
Function Chunks(s)
    Dim re, ms, m, d
    Set d = CreateObject("Scripting.Dictionary")
    Set re = New RegExp
    re.Pattern = "[0-9]+|[A-Za-z]+|[\u3005-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFF66-\uFF9F]+": re.Global = True
    Set ms = re.Execute(s & "")
    For Each m In ms
        d.Add d.Count, m.Value
    Next
    Set Chunks = d
End Function

Function JoinChunks(d, sep)
    Dim out, i
    out = ""
    For i = 0 To d.Count - 1
        If i > 0 Then out = out & sep
        out = out & d(i)
    Next
    JoinChunks = out
End Function

Function StarEach(s)
    Dim out, i
    out = ""
    For i = 1 To Len(s)
        If i > 1 Then out = out & "*"
        out = out & Mid(s, i, 1)
    Next
    StarEach = out
End Function

' Has a cell the blocks of the part number in this order (6005, ZZ -> 6005-2ZZ)?
Function CellsLike(cells, ch)
    Dim re, c
    CellsLike = False
    Set re = New RegExp
    re.Pattern = JoinChunks(ch, ".*"): re.IgnoreCase = True
    For c = 0 To cells.Count - 1
        If re.Test(cells(c) & "") Then CellsLike = True: Exit Function
    Next
End Function

Function DescPattern(desc)
    Dim re, ms, out, n, m
    Set re = New RegExp
    re.Pattern = "[0-9A-Za-z\u00C4\u00D6\u00DC\u00E4\u00F6\u00FC\u00DF]{3,}": re.Global = True
    Set ms = re.Execute(desc & "")
    If ms.Count < 2 Then DescPattern = "": Exit Function
    DescPattern = "*" & ms(0).Value & "*" & ms(1).Value & "*"
End Function

Sub ClosePopups()
    Dim n, w
    For n = 1 To 4
        If Not HasPopup(1) Then Exit Sub
        For Each w In Array(3, 2, 1)
            If HasPopup(w) Then Find("wnd[" & w & "]").sendVKey 12: Settle: Exit For
        Next
    Next
End Sub

' The label of a search help field: its own label, else a text in the same row (records of Tree).
Function LabelFor(fld, all)
    Dim lbl, row, i, s, sid, fid
    lbl = RecLabel(fld)
    If lbl <> "" Then LabelFor = lbl: Exit Function
    fid = RecGet(fld, "id")
    row = RegexFind(fid, "\[(\d+),\d+\]$")
    LabelFor = ""
    If row = "" Then Exit Function
    For i = 0 To all.Count - 1
        Set s = all(i)
        sid = RecGet(s, "id")
        If sid <> fid And RegexTest(sid, "\[" & row & ",\d+\]$") Then
            If (RecType(s) = "GuiLabel" Or RecType(s) = "GuiTextField") And InStr(sid, "SELFLD_TAB-LOW") = 0 And _
               InStr(sid, "SELFLD_TAB-HIGH") = 0 And Trim(RecGet(s, "text")) <> "" Then
                LabelFor = RecGet(s, "text"): Exit Function
            End If
        End If
    Next
End Function

Function StartsWithAny(text, words)
    Dim w
    StartsWithAny = False
    For Each w In words
        If text = w Or Left(text, Len(w)) = w Then StartsWithAny = True: Exit Function
    Next
End Function

Function ContainsAny(text, words)
    Dim w
    ContainsAny = False
    For Each w In words
        If InStr(text, w) > 0 Then ContainsAny = True: Exit Function
    Next
End Function

' One F4 search; returns Dictionary i -> Array(matnr, cellsText, cellCount, cells Dictionary)
Function DupSearch(tabWords, fieldWords, value)
    Dim hits, mat, all, tabstrip, kids, i, t, target, w, inputs, fld, lbl, e, val, maxHits
    Set hits = CreateObject("Scripting.Dictionary")
    Set DupSearch = hits
    OkCode "/nMM03"
    Set mat = Find("wnd[0]/usr/ctxtRMMG1-MATNR")
    If mat Is Nothing Then RowError "duplicate check: MM03 initial screen not found"
    mat.text = ""
    mat.SetFocus
    Find("wnd[0]").sendVKey 4
    Settle
    If Not HasPopup(1) Then RowError "duplicate check: F4 search help did not open in MM03"
    Set all = Tree(1, "usr")
    Set tabstrip = Nothing
    For i = 0 To all.Count - 1
        If RecType(all(i)) = "GuiTabStrip" Then Set tabstrip = RecEl(all(i)): Exit For
    Next
    If Not tabstrip Is Nothing Then
        Set target = Nothing
        Set kids = tabstrip.Children
        For Each w In tabWords
            For i = 0 To kids.Count - 1
                If InStr(Norm(kids.ElementAt(i).Text), w) > 0 Then Set target = kids.ElementAt(i): Exit For
            Next
            If Not target Is Nothing Then Exit For
        Next
        If target Is Nothing Then
            ClosePopups
            RowError "duplicate check: no search tab like '" & tabWords(0) & "'"
        End If
        target.Select
        Settle
    End If
    Set all = Tree(1, "usr")
    Set fld = Nothing
    For i = 0 To all.Count - 1
        Set e = all(i)
        If RecType(e) = "GuiTextField" Or RecType(e) = "GuiCTextField" Then
            If StartsWithAny(Norm(LabelFor(e, all)), fieldWords) Then Set fld = e: Exit For
        End If
    Next
    If fld Is Nothing Then
        ClosePopups
        RowError "duplicate check: field '" & fieldWords(0) & "' not found in the search help"
    End If
    RecEl(fld).text = value
    maxHits = Setting("duplicate_max_hits", "500")
    On Error Resume Next
    For i = 0 To all.Count - 1
        Set e = all(i)
        If (RecType(e) = "GuiTextField" Or RecType(e) = "GuiCTextField") And RecGet(e, "id") <> RecGet(fld, "id") Then
            lbl = Norm(LabelFor(e, all))
            If StartsWithAny(lbl, Array("language", "language key", "sprache", "sprachenschl" & ChrW(252) & "ssel")) Then RecEl(e).text = ""
            If InStr(UCase(RecGet(e, "id")), "MAXRECORDS") > 0 Or InStr(lbl, "maximum") > 0 Or InStr(lbl, "trefferzahl") > 0 Then
                RecEl(e).text = maxHits
            End If
            Err.Clear
        End If
    Next
    On Error GoTo 0
    PressEnter 1
    Set hits = ReadHits()
    If hits.Count = 0 And Not HasPopup(1) Then
        ' exactly one hit: SAP often puts it into the Material field and closes the search help
        Set mat = Find("wnd[0]/usr/ctxtRMMG1-MATNR")
        val = ""
        If Not mat Is Nothing Then val = Trim(mat.Text)
        If RegexTest(val, "^0*\d{5,18}$") Then
            Dim one: Set one = CreateObject("Scripting.Dictionary")
            one.Add 0, val
            hits.Add 0, Array(StripZeros(val), val & " (the only hit)", 1, one)
        End If
    End If
    ClosePopups
    OkCode "/n"
    LogLine "  searched '" & value & "': " & hits.Count & " hit(s)"
    Set DupSearch = hits
End Function

Function ReadHits()
    Dim hits, all, i, e, grid, r, c, cols, cells, byY, y, x, m, key, rows, matnr, txt, k, rowD
    Set hits = CreateObject("Scripting.Dictionary")
    Set ReadHits = hits
    If Not HasPopup(1) Then Exit Function
    Set all = Tree(1, "usr")
    For i = 0 To all.Count - 1
        If InStr(RecGet(all(i), "id"), "SELFLD_TAB-LOW") > 0 Then Exit Function   ' still the selection screen (no hit)
    Next
    Set rows = CreateObject("Scripting.Dictionary")
    Set grid = Nothing
    For i = 0 To all.Count - 1
        If RecType(all(i)) = "GuiShell" Then
            If RecGet(all(i), "subtype") = "GridView" Then Set grid = RecEl(all(i)): Exit For
        End If
    Next
    On Error Resume Next
    If Not grid Is Nothing Then
        For r = 0 To grid.RowCount - 1
            Set cells = CreateObject("Scripting.Dictionary")
            For c = 0 To grid.ColumnOrder.Count - 1
                cells.Add cells.Count, Trim(grid.GetCellValue(r, grid.ColumnOrder.ElementAt(c)) & "")
            Next
            rows.Add rows.Count, cells
        Next
    Else
        ' classic list: labels lbl[x,y]
        Set byY = CreateObject("Scripting.Dictionary")
        For i = 0 To all.Count - 1
            Set e = all(i)
            If RecType(e) = "GuiLabel" Then
                m = RegexFind(RecGet(e, "id"), "lbl\[(\d+,\d+)\]$")
                If m <> "" Then
                    x = CLng(Split(m, ",")(0)): y = CLng(Split(m, ",")(1))
                    If Not byY.Exists(y) Then Set byY(y) = CreateObject("Scripting.Dictionary")
                    SetIn byY(y), x, Trim(RecGet(e, "text"))
                End If
            End If
        Next
        For Each y In SortedKeys(byY)
            Set cells = CreateObject("Scripting.Dictionary")
            Set rowD = byY(y)
            For Each x In SortedKeys(rowD)
                cells.Add cells.Count, rowD(x)
            Next
            rows.Add rows.Count, cells
        Next
    End If
    Err.Clear
    On Error GoTo 0
    For r = 0 To rows.Count - 1
        Set cells = rows(r)
        matnr = "": txt = ""
        For c = 0 To cells.Count - 1
            If matnr = "" And RegexTest(cells(c), "^0*\d{5,18}$") Then matnr = StripZeros(cells(c))
            If txt <> "" Then txt = txt & " | "
            txt = txt & cells(c)
        Next
        If matnr <> "" Then hits.Add hits.Count, Array(matnr, txt, cells.Count, cells)
    Next
    Set ReadHits = hits
End Function

Function SortedKeys(d)
    Dim arr(), i, j, t, k, n
    n = d.Count
    If n = 0 Then SortedKeys = Array(): Exit Function
    ReDim arr(n - 1)
    i = 0
    For Each k In d.Keys: arr(i) = CLng(k): i = i + 1: Next
    For i = 0 To n - 2
        For j = i + 1 To n - 1
            If arr(j) < arr(i) Then t = arr(i): arr(i) = arr(j): arr(j) = t
        Next
    Next
    SortedKeys = arr
End Function

Function CellsHave(cells, value)
    Dim c
    CellsHave = False
    For c = 0 To cells.Count - 1
        If Alnum(cells(c)) = value Then CellsHave = True: Exit Function
    Next
End Function

Function DuplicateCheck(p)
    Dim stopList, seen, modePart, modeDesc, modeSim, supplier, part, partKey, hits, h, i, pat, pats, found, sameSup
    Dim ch, desc, words, w, c, similar, txtCell, cells, sameDesc, wide, wideHits, nothingThere
    Dim TAB_MFR, TAB_DESC, FIELD_MFR, FIELD_DESC
    TAB_MFR = Array("manufacturer part", "mfr part", "mfr. part", "herstellerteil", "manufacturer parts")
    TAB_DESC = Array("by description", "material description", "materialkurztext", "bezeichnung", "description")
    FIELD_MFR = Array("manufacturer part number", "mfr part number", "mfr part no", "manufacturer part no", _
                      "herstellerteilenummer", "herstellerteilenr")
    FIELD_DESC = Array("material description", "materialkurztext", "description", "bezeichnung")
    stopList = ""
    Set seen = CreateObject("Scripting.Dictionary")
    Set dupState = CreateObject("Scripting.Dictionary")
    dupState("stop") = "": Set dupState("seen") = seen
    modePart = UCase(Setting("duplicate_check_part_no", "STOP"))
    modeDesc = UCase(Setting("duplicate_check_description", "STOP"))
    modeSim = UCase(Setting("duplicate_check_similar_description", "WARN"))
    supplier = StripZeros(Trim(Info(p, "manufacturer_no")))
    part = Trim(Info(p, "mfr_part_no"))
    partKey = Alnum(part)

    ' 1) manufacturer part number. First one wide search (*3*2*0*A*2*4*7*): it finds every way to write the number, also
    '    inside a longer one. Nothing found: no more searches by part number. Something found: the exact searches tell
    '    the same number from a similar one. A number too long for the search field: the exact searches at once.
    If modePart <> "OFF" And part <> "" Then
        Set ch = Chunks(part)
        Set pats = CreateObject("Scripting.Dictionary")
        pats(part) = True
        If ch.Count > 1 Then pats(JoinChunks(ch, "*")) = True
        found = False
        wide = ""
        If Len(partKey) >= 8 Then
            If Len(partKey) <= 19 Then wide = "*" & StarEach(partKey) & "*"
        ElseIf Len(partKey) >= 4 Then
            wide = "*" & JoinChunks(ch, "*") & "*"
        End If
        Set wideHits = Nothing
        nothingThere = False
        If wide <> "" Then
            Set wideHits = DupSearch(TAB_MFR, FIELD_MFR, wide)
            nothingThere = (wideHits.Count = 0)
        End If
        If nothingThere Then pats.RemoveAll
        For Each pat In pats.Keys
            Set hits = DupSearch(TAB_MFR, FIELD_MFR, pat)
            For i = 0 To hits.Count - 1
                h = hits(i)
                Set cells = h(3)
                sameSup = False
                If supplier <> "" Then
                    For c = 0 To cells.Count - 1
                        If StripZeros(cells(c)) = supplier Then sameSup = True
                    Next
                End If
                If pat = part Or CellsHave(cells, partKey) Or h(2) = 1 Then
                    If sameSup Then
                        DupAdd modePart, h(0) & " (same Mfr Part Number + same supplier)", h(0)
                    Else
                        DupAdd modePart, h(0) & " (same Mfr Part Number)", h(0)
                    End If
                Else
                    DupAdd "WARN", h(0) & " similar Mfr Part Number: " & Left(h(1), 80), h(0)
                End If
            Next
            If hits.Count > 0 Then found = True: Exit For
        Next
        ' 1a) separators unknown inside the runs (320A272M04101 vs 320-A272-M04-101)
        If Not found And Not nothingThere And Len(partKey) >= 8 Then
            Set hits = DupSearch(TAB_MFR, FIELD_MFR, StarEach(partKey))
            For i = 0 To hits.Count - 1
                h = hits(i)
                If h(2) = 1 Or CellsHave(h(3), partKey) Then
                    DupAdd modePart, h(0) & " (same Mfr Part Number, written differently: " & Left(h(1), 60) & ")", h(0)
                    found = True
                End If
            Next
        End If
        ' 1b) part number as part of a longer one (6005ZZ -> 6005ZZ-C3): similar, warning only
        If Not found And Not nothingThere And Len(partKey) >= 4 Then
            If wideHits Is Nothing Then Set wideHits = DupSearch(TAB_MFR, FIELD_MFR, "*" & JoinChunks(ch, "*") & "*")
            For i = 0 To wideHits.Count - 1
                h = wideHits(i)
                If h(2) = 1 Or CellsLike(h(3), ch) Then DupAdd "WARN", h(0) & " similar Mfr Part Number: " & Left(h(1), 80), h(0)
            Next
        End If
        ' 1c) older parts often have the part number only in the description
        If Len(partKey) >= 5 Then
            Set hits = DupSearch(TAB_DESC, FIELD_DESC, "*" & JoinChunks(ch, "*") & "*")
            For i = 0 To hits.Count - 1
                h = hits(i)
                If h(2) = 1 Or WordsHave(h, partKey) Then
                    DupAdd modePart, h(0) & " (part number " & part & " in its description: " & Left(h(1), 60) & ")", h(0)
                Else
                    DupAdd "WARN", h(0) & " similar part number in description: " & Left(h(1), 60), h(0)
                End If
            Next
        End If
    End If
    ' 2) description: one search with the first two words, then same / similar
    desc = Info(p, "desc_en")
    If (modeDesc <> "OFF" Or modeSim <> "OFF") And desc <> "" Then
        pat = DescPattern(desc)
        If pat = "" Then pat = desc
        Set hits = DupSearch(TAB_DESC, FIELD_DESC, pat)
        similar = 0
        For i = 0 To hits.Count - 1
            h = hits(i)
            If h(2) = 1 And modeDesc <> "OFF" Then
                DupAdd modeDesc, h(0) & " (the only material matching '" & pat & "' - check it in MM03)", h(0)
            Else
                sameDesc = False
                Set cells = h(3)
                For c = 0 To cells.Count - 1
                    If Norm(cells(c)) = Norm(desc) Then sameDesc = True
                Next
                If sameDesc Then
                    If modeDesc <> "OFF" Then DupAdd modeDesc, h(0) & " (same description)", h(0)
                ElseIf modeSim <> "OFF" And Not dupState("seen").Exists(h(0)) Then
                    similar = similar + 1
                    If similar <= 5 Then DupAdd modeSim, h(0) & " similar: " & Left(h(1), 60), h(0)
                End If
            End If
        Next
        If similar > 5 Then AddWarning "... and " & (similar - 5) & " more with a similar description"
    End If
    DuplicateCheck = dupState("stop")
End Function

Sub DupAdd(mode, text, matnr)
    If dupState("seen").Exists(matnr) Then Exit Sub
    SetIn dupState("seen"), matnr, True
    If mode = "STOP" Then
        If dupState("stop") <> "" Then dupState("stop") = dupState("stop") & "; "
        dupState("stop") = dupState("stop") & text
    Else
        AddWarning text
    End If
End Sub

Function WordsHave(h, partKey)
    Dim c, w, re, cells
    WordsHave = False
    Set re = New RegExp
    re.Pattern = "[\s,;/()]+": re.Global = True
    Set cells = h(3)
    For c = 0 To cells.Count - 1
        If cells(c) <> h(0) Then
            For Each w In Split(re.Replace(cells(c), " "), " ")
                If Alnum(w) = partKey And partKey <> "" Then WordsHave = True: Exit Function
            Next
        End If
    Next
End Function
