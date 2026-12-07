' ============================================================================================================
' create_in_sap.vbs - creates the spare parts of one "Create in SAP" file of the SAP Parts app in SAP (MM01).
'
' How to use:
'   1. In the app: SAP hand-over > Create in SAP > choose C48 (test) or P50 (real) and the parts.
'      The app downloads SAP_request_<date>_<time>_<system>.txt.
'   2. Drag that file onto this script (or double-click the script: it offers the newest request file in your
'      Downloads folder). SAP GUI must be installed; you do not need to open SAP first.
'   3. The script opens the SAP system of the file (single sign-on), and for every part
'        - checks in MM03 that the part is not in SAP yet (manufacturer part number, then description),
'        - creates it in MM01 (views, org. levels, all screens, descriptions, classification, PO text),
'        - creates the valuation types NEW and UNV,
'        - checks the PO text in MM03.
'   4. It writes SAP_results_<date>_<time>_<system>.txt next to the request file (and a log file).
'      Drop the results file in the app on "Waiting for SAP number".
'
' The steps are the ones of the Python Spare_Part_Creator (same SAP field names, same order, same checks).
' All values come ready from the app - this script has no business rules of its own.
' Nothing is stored: no password, no data outside the results and log file.
' ============================================================================================================
Option Explicit

Const FORMAT_VERSION = "1"
Const REQUEST_MAGIC = "SAP-PARTS-REQUEST"
Const RESULTS_MAGIC = "SAP-PARTS-RESULTS"
Const ERR_ROW = 513   ' vbObjectError + ERR_ROW: "this part failed, go on with the next one"
Const TABS = "wnd[0]/usr/tabsTABSPR1/tabp"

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
Dim viewCtx, charCtx, clearCtx, dupState   ' state for the table row handlers

Main

' ============================================================================================================
' Main
' ============================================================================================================
Sub Main()
    Dim reqPath, i, p, nOk, nDup, nErr, outcome
    reqPath = ChooseRequestFile()
    If reqPath = "" Then Exit Sub
    If Not ReadRequest(reqPath) Then Exit Sub

    Dim stamp: stamp = TimeStamp()
    resultsFile = fso.BuildPath(fso.GetParentFolderName(reqPath), "SAP_results_" & stamp & "_" & reqSystem & ".txt")
    logFile = fso.BuildPath(fso.GetParentFolderName(reqPath), "SAP_log_" & stamp & "_" & reqSystem & ".txt")
    Set resultLines = CreateObject("Scripting.Dictionary")
    LogLine "Request file: " & reqPath
    LogLine parts.Count & " part(s) for " & reqSystem & " (" & reqLogon & ")"

    If reqSystem = "P50" Then
        If MsgBox(parts.Count & " part(s) will be created in P50 - the REAL SAP system." & vbCrLf & vbCrLf & _
                  "Continue?", vbOKCancel + vbExclamation, "Create in SAP - P50") <> vbOK Then Exit Sub
    End If

    Dim connectError: connectError = ConnectSap()
    If connectError <> "" Then
        LogLine "STOP: " & connectError
        MsgBox connectError & vbCrLf & vbCrLf & "Nothing was created.", vbCritical, "Create in SAP"
        Exit Sub
    End If

    nOk = 0: nDup = 0: nErr = 0
    For i = 0 To parts.Count - 1
        Set p = parts(i)
        outcome = ProcessPart(p)
        If outcome = "OK" Or outcome = "PARTIAL" Then nOk = nOk + 1
        If outcome = "DUPLICATE" Then nDup = nDup + 1
        If outcome = "ERROR" Or outcome = "PARTIAL" Then nErr = nErr + 1
        WriteResults
    Next
    LogLine "Done: " & nOk & " created, " & nDup & " already in SAP, " & nErr & " with errors"
    MsgBox "Done in " & reqSystem & ":" & vbCrLf & vbCrLf & _
           "  created: " & nOk & vbCrLf & _
           "  already in SAP: " & nDup & vbCrLf & _
           "  errors: " & nErr & vbCrLf & vbCrLf & _
           "Drop this file in the app on 'Waiting for SAP number':" & vbCrLf & resultsFile, _
           vbInformation, "Create in SAP"
End Sub

' One part: duplicate check, MM01, NEW, UNV, PO text check. Returns OK / PARTIAL / DUPLICATE / ERROR.
Function ProcessPart(p)
    Dim matnr, stepMain, stepNew, stepUnv, status, message, errText, stops, dupOn
    Set warnings = CreateObject("Scripting.Dictionary")
    matnr = "": stepMain = "": stepNew = "": stepUnv = "": status = "": message = ""
    LogLine ""
    LogLine "Part: " & p("name") & "  (" & Info(p, "mfr_part_no") & ")"

    On Error Resume Next
    ' 1) duplicate check
    dupOn = IsYes(Setting("duplicate_check", "Y"))
    If dupOn Then
        currentStep = "duplicate check in SAP"
        Err.Clear
        stops = DuplicateCheck(p)
        If Err.Number <> 0 Then
            errText = TakeError()
        ElseIf stops <> "" Then
            status = "DUPLICATE"
            message = "Already in SAP: " & stops
            LogLine "  already in SAP: " & stops
        End If
    End If
    ' 2) main record
    If errText = "" And status = "" Then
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
    End If
    ' 3) valuation types
    If matnr <> "" Then
        Err.Clear
        CreateValuationType p, matnr, "NEW"
        If Err.Number <> 0 Then
            errText = TakeError(): stepNew = "ERROR"
        Else
            stepNew = "OK"
        End If
        If errText = "" Then
            Err.Clear
            CreateValuationType p, matnr, "UNV"
            If Err.Number <> 0 Then
                errText = TakeError(): stepUnv = "ERROR"
            Else
                stepUnv = "OK"
            End If
        End If
    End If
    ' 4) PO text check (MM03, display only)
    If matnr <> "" And errText = "" And IsYes(Setting("verify_po_text", "Y")) Then
        Err.Clear
        VerifyPoText p, matnr
        Err.Clear
    End If
    On Error GoTo 0

    If status = "DUPLICATE" Then
        ' nothing created
    ElseIf errText <> "" Then
        LogLine "  ERROR: " & errText
        DumpScreen "error"
        If matnr <> "" Then status = "PARTIAL" Else status = "ERROR"
        message = errText
        SafeOkCode "/nMM01"
    Else
        status = "OK"
        If HasWarning("PO TEXT MISSING") Then status = "PARTIAL"
    End If
    message = JoinWarnings(message)
    resultLines.Add resultLines.Count, Join(Array(Esc(p("id")), Esc(Info(p, "desc_en")), Esc(Info(p, "mfr_part_no")), _
        Esc(matnr), Esc(stepMain), Esc(stepNew), Esc(stepUnv), Esc(status), Esc(Left(message, 900)), _
        Esc(NowText())), vbTab)
    ProcessPart = status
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
Function ChooseRequestFile()
    Dim f, newest, folder, file, downloads
    ChooseRequestFile = ""
    If WScript.Arguments.Count > 0 Then
        ChooseRequestFile = WScript.Arguments(0)
        Exit Function
    End If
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
               "In the app: SAP hand-over > Create in SAP. Then drag the downloaded SAP_request_....txt onto " & _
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
    On Error Resume Next
    Set f = fso.OpenTextFile(logFile, 8, True, -1)   ' append, Unicode
    f.WriteLine Now & "  " & text
    f.Close
End Sub

Sub WriteResults()
    Dim out, i
    out = RESULTS_MAGIC & vbTab & FORMAT_VERSION & vbCrLf & _
          Join(Array("App ID", "Description EN (max 40)", "Mfr Part Number", "SAP Material No", "Main record", _
                     "Val. type NEW", "Val. type UNV", "Status", "Message", "Processed at"), vbTab) & vbCrLf
    For i = 0 To resultLines.Count - 1
        out = out & resultLines(i) & vbCrLf
    Next
    WriteUtf8 resultsFile, out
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
        MsgBox "This is not a request file of the SAP Parts app:" & vbCrLf & path, vbCritical, "Create in SAP"
        Exit Function
    End If
    If head(0) <> REQUEST_MAGIC Then
        MsgBox "This is not a request file of the SAP Parts app:" & vbCrLf & path, vbCritical, "Create in SAP"
        Exit Function
    End If
    If head(1) <> FORMAT_VERSION Then
        MsgBox "This request file has format " & head(1) & ", this script reads format " & FORMAT_VERSION & _
               ". Download the script again from the app.", vbCritical, "Create in SAP"
        Exit Function
    End If
    Set settings = CreateObject("Scripting.Dictionary")
    settings.CompareMode = 1
    Set parts = CreateObject("Scripting.Dictionary")
    Set p = Nothing
    For i = 1 To UBound(lines)
        If Trim(lines(i)) <> "" Then
            f = Split(lines(i), vbTab)
            For k = 0 To UBound(f): f(k) = Unesc(f(k)): Next
            Select Case f(0)
                Case "system": reqSystem = UCase(Trim(f(1)))
                Case "logon": reqLogon = Trim(f(1))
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
    If reqSystem = "" Or parts.Count = 0 Then
        MsgBox "The request file has no parts.", vbCritical, "Create in SAP"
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

Sub Settle()
    Dim n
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

' All elements below root (tables are not opened).
Function Walk(root)
    Dim out, stack, node, kids, n, i, k, t, isCont
    Set out = CreateObject("Scripting.Dictionary")
    Set Walk = out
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
                out.Add out.Count, k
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

Function IsInput(el)
    IsInput = InStr("|GuiTextField|GuiCTextField|GuiCheckBox|GuiComboBox|GuiRadioButton|", "|" & ElType(el) & "|") > 0
End Function

' Name -> element for the input fields of one window (Python ScreenIndex).
Function ScreenIndex(wnd)
    Dim all, d, i, el, nm
    Set d = CreateObject("Scripting.Dictionary")
    Set all = Walk(Find("wnd[" & wnd & "]/usr"))
    For i = 0 To all.Count - 1
        Set el = all(i)
        If IsInput(el) Then
            nm = ElName(el)
            If nm <> "" And Not d.Exists(nm) Then Set d(nm) = el
        End If
    Next
    Set ScreenIndex = d
End Function

' An input field by its label (Python label_match), e.g. "Military goods".
Function FindByLabel(wnd, label, wantCheck)
    Dim all, i, el, nl, nt
    Set FindByLabel = Nothing
    nt = Norm(label)
    If nt = "" Then Exit Function
    Set all = Walk(Find("wnd[" & wnd & "]/usr"))
    For i = 0 To all.Count - 1
        Set el = all(i)
        If IsInput(el) Then
            If (ElType(el) = "GuiCheckBox") = wantCheck Then
                nl = Norm(LabelOf(el))
                If nl <> "" Then
                    If nl = nt Or (Len(nl) >= 6 And Left(nt, Len(Replace(nl, ".", ""))) = Replace(nl, ".", "")) Then
                        Set FindByLabel = el: Exit Function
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

Function FindButton(wnd, texts, areas)
    Dim area, all, i, el, blob, w
    Set FindButton = Nothing
    For Each area In areas
        Set all = Walk(Find("wnd[" & wnd & "]/" & area))
        For i = 0 To all.Count - 1
            Set el = all(i)
            If ElType(el) = "GuiButton" Then
                blob = Norm(ElText(el) & " | " & Tooltip(el))
                For Each w In texts
                    If InStr(blob, Norm(w)) > 0 Then Set FindButton = el: Exit Function
                Next
            End If
        Next
    Next
End Function

Function Tooltip(el)
    On Error Resume Next
    Tooltip = ""
    Tooltip = el.Tooltip & ""
    Err.Clear
End Function

Function PopupText(idx)
    Dim w, out, all, i, el, tx
    out = ""
    Set w = Find("wnd[" & idx & "]")
    If w Is Nothing Then PopupText = "": Exit Function
    out = ElText(w)
    Set all = Walk(Find("wnd[" & idx & "]/usr"))
    For i = 0 To all.Count - 1
        Set el = all(i)
        If ElType(el) = "GuiLabel" Or ElType(el) = "GuiTextField" Then
            tx = Trim(ElText(el))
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

Function TableColumns(tbl)
    Dim cols, c, n
    Set cols = CreateObject("Scripting.Dictionary")
    On Error Resume Next
    n = 0
    n = tbl.Columns.Count
    For c = 0 To n - 1
        cols.Add c, ""
        cols(c) = tbl.GetCell(0, c).Name
        Err.Clear
    Next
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
    Set all = Walk(Find("wnd[" & wnd & "]/usr"))
    For i = 0 To all.Count - 1
        Set el = all(i)
        If ElType(el) = "GuiTableControl" Then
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
Sub DumpScreen(what)
    Dim idx, w, all, i, el
    On Error Resume Next
    LogLine "  ---- screen (" & what & ") ----"
    For idx = 0 To 3
        Set w = Find("wnd[" & idx & "]")
        If Not w Is Nothing Then
            LogLine "  wnd[" & idx & "] " & ElText(w)
            Set all = Walk(w)
            For i = 0 To all.Count - 1
                Set el = all(i)
                LogLine "    " & ElType(el) & "  " & ElName(el) & "  label=" & LabelOf(el) & "  text=" & ElText(el) & _
                        "  id=" & Mid(ElId(el), InStr(ElId(el), "wnd["))
            Next
        End If
    Next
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
Sub OpenViews(views, orgValues)
    Dim btn, idx, n, k, el, txt
    currentStep = "view selection / org. levels"
    If Not HasPopup(1) Then PressEnter 0
    If Not HasPopup(1) Then
        CheckStatus "initial screen", False
        Set btn = FindButton(0, Array("Select View", "Sichtenauswahl"), Array("tbar[1]"))
        If Not btn Is Nothing Then PressEl btn
    End If
    If (Not Find("wnd[1]/usr/tblSAPLMGMMTC_VIEW") Is Nothing) Or HasPopup(1) Then
        SetViews views
        If Not PressId("wnd[1]/tbar[0]/btn[0]") Then PressEnter 1
    End If
    For n = 1 To 5
        If HasPopup(2) Then
            LogLine "  SAP note (closed): " & PopupText(2)
            Find("wnd[2]").Close
            Settle
        ElseIf HasPopup(1) Then
            Set idx = ScreenIndex(1)
            If idx.Exists("RMMG1-WERKS") Or idx.Exists("RMMG1-BWTAR") Then
                For Each k In orgValues.Keys
                    If idx.Exists(k) And orgValues(k) <> "" Then SetValue idx(k), orgValues(k), "text"
                Next
                PressEnter 1
                If HasPopup(1) And Not HasPopup(2) Then
                    If ScreenIndex(1).Exists("RMMG1-WERKS") Then RowError "Org. levels not accepted: " & StatusText()
                End If
            Else
                Exit For
            End If
        Else
            Exit For
        End If
    Next
    CheckStatus "org levels", False
End Sub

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
            shown = Trim(ElText(idx(nm)))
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
                If idx.Exists(it(1)) Then Set el = idx(it(1))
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
    Set all = Walk(Find("wnd[1]/usr"))
    For i = 0 To all.Count - 1
        Set el = all(i)
        If ElType(el) = "GuiLabel" Or ElType(el) = "GuiTextField" Then
            If Norm(ElText(el)) = "material class" Or Norm(ElText(el)) = "materialklasse" Then
                el.SetFocus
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
    Set ed = Find(TABS & "SP11/ssubTABFRA1:SAPLMGMM:2010/subSUB2:SAPLMGD1:2321/cntlLONGTEXT_BESTELL/shellcont/shell")
    Set Editor = ed
    If Not ed Is Nothing Then Exit Function
    Set all = Walk(Find("wnd[0]/usr"))
    For i = 0 To all.Count - 1
        Set el = all(i)
        If ElType(el) = "GuiShell" Then
            If SubType(el) = "TextEdit" Then Set Editor = el: Exit Function
        End If
    Next
End Function

Function SubType(el)
    On Error Resume Next
    SubType = ""
    SubType = el.SubType
    Err.Clear
End Function

Function LeaveEditor()
    Dim idx, target, k
    LeaveEditor = False
    Set idx = ScreenIndex(0)
    Set target = Nothing
    If idx.Exists("MAKT-MAKTX") Then Set target = idx("MAKT-MAKTX")
    On Error Resume Next
    If target Is Nothing Then
        For Each k In idx.Keys
            If idx(k).Changeable Then Set target = idx(k): Exit For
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
    WScript.Sleep CLng(Seconds(Setting("po_text_wait", "1.5")) * 1000)
    shown = Trim(Replace(Replace(ed.Text & "", vbCr, ""), vbLf, ""))
    LogLine "  PO text " & what & " written: " & Replace(Trim(body), vbCr, " / ")
    WriteEditor = (shown <> "")
End Function

' Round trip on the PO text view so SAP takes the text ("Check Screen Data", else Enter and back to the tab).
Sub ConfirmPoScreen()
    Dim btn, t, tab
    Set btn = FindButton(0, Array("Check Screen Data", "Bildschirmdaten pr" & ChrW(252) & "fen", "Bildschirmdaten pruefen", _
                                  "Check screen", "Pr" & ChrW(252) & "fen"), Array("tbar[1]"))
    If Not btn Is Nothing Then
        PressEl btn
    Else
        t = TabId(): If t = "" Then t = "SP11"
        PressEnter 0
        Set tab = Find("wnd[0]/usr/tabsTABSPR1/tabp" & t)
        If Not tab Is Nothing Then tab.Select: Settle
    End If
    If HasPopup(1) Then
        LogLine "  popup after confirming the PO text: " & PopupText(1)
        Find("wnd[1]").sendVKey 12
        Settle
    End If
End Sub

Sub PoTexts(p)
    Dim ed, textEn, textDe, btn, all, i, el, newLang, copyFrom, copied
    currentStep = "Purchase order text"
    If Not p("po").Exists("EN") Then Exit Sub
    Set ed = Editor()
    If ed Is Nothing Then AddWarning "PO text editor not found": Exit Sub
    textEn = p("po")("EN")
    If Not WriteEditor(ed, textEn, "EN") Then
        AddWarning "PO text could NOT be written (editor stayed empty) - add it in MM02"
        Exit Sub
    End If
    ConfirmPoScreen
    Set btn = Find(TABS & "SP11/ssubTABFRA1:SAPLMGMM:2010/subSUB2:SAPLMGD1:2321/btnTEAN")
    If btn Is Nothing Then
        Set all = Walk(Find("wnd[0]/usr"))
        For i = 0 To all.Count - 1
            Set el = all(i)
            If ElType(el) = "GuiButton" Then
                If ElName(el) = "TEAN" Or InStr(Norm(Tooltip(el)), "create") > 0 Then Set btn = el: Exit For
            End If
        Next
    End If
    If btn Is Nothing Then AddWarning "German PO text not created ('new language' button not found) - add it in MM02": Exit Sub
    PressEl btn
    Set newLang = Find("wnd[1]/usr/cmbDESC_LANGU_NEW")
    If newLang Is Nothing Then AddWarning "German PO text not created (Create Text popup did not open) - add it in MM02": Exit Sub
    SetValue newLang, Setting("po_de_language_key", "D"), "combo"
    Set copyFrom = Find("wnd[1]/usr/cmbDESC_LANGU_NEW_VORLAGE")
    If Not copyFrom Is Nothing Then SetValue copyFrom, Setting("po_copy_from_key", "E"), "combo"
    If Not PressId("wnd[1]/tbar[0]/btn[0]") Then PressEnter 1
    If HasPopup(1) Then
        AddWarning "German PO text not created (" & PopupText(1) & ") - add it in MM02"
        Find("wnd[1]").sendVKey 12: Settle
        Exit Sub
    End If
    Set ed = Editor()
    copied = ""
    If Not ed Is Nothing Then copied = Trim(Replace(Replace(ed.Text & "", vbCr, ""), vbLf, ""))
    If Replace(copied, " ", "") <> Replace(Replace(Replace(textEn, vbCr, ""), vbLf, ""), " ", "") Then
        AddWarning "PO text EN may not be saved (SAP did not receive it) - check in MM03"
    End If
    textDe = ""
    If p("po").Exists("DE") Then textDe = p("po")("DE")
    If textDe <> "" And textDe <> textEn And Not ed Is Nothing Then
        If Not WriteEditor(ed, textDe, "DE") Then AddWarning "German PO text stayed empty - add it in MM02"
    End If
End Sub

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
    state("desc") = False: state("class") = 0: state("po") = False: state("statusSet") = False
    last = "": same = 0
    For n = 1 To 80
        If HasPopup(1) Then
            If Not Find("wnd[1]/usr/btnSPOP-OPTION1") Is Nothing Then Exit For   ' "Last data screen reached - save?"
            If Not HandleClassTypePopup() Then
                txt = PopupText(1)
                If InStr(LCase(txt), "blank text") > 0 Or InStr(LCase(txt), "leere texte") > 0 Then
                    AddWarning "SAP said a long text (PO text?) is empty: " & txt
                    DumpScreen "blank texts popup"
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
                    If (tab = "SP11" Or Not Editor() Is Nothing) And Not state("po") Then
                        PoTexts p
                        state("po") = True
                    End If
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
        msg = Norm(Err.Description)
        If Err.Number = vbObjectError + ERR_ROW And ((InStr(msg, "already") > 0 And InStr(msg, "maintained") > 0) Or _
           (InStr(msg, "bereits") > 0 And InStr(msg, "gepflegt") > 0)) Then
            Err.Clear
            On Error GoTo 0
            LogLine "  " & which & " already exists in SAP - nothing to do"
            OkCode "/nMM01"
            Exit Sub
        End If
        msg = Err.Description
        Err.Clear
        On Error GoTo 0
        RowError which & ": " & msg
    End If
    On Error GoTo 0
    For n = 1 To 3
        If HasPopup(1) And Find("wnd[1]/usr/btnSPOP-OPTION1") Is Nothing Then
            LogLine "  popup: " & PopupText(1)
            PressEnter 1
        End If
    Next
    Set idx = ScreenIndex(0)
    If Not idx.Exists("MBEW-BKLAS") Then RowError which & ": Accounting 1 not reached (" & StatusText() & ")"
    For i = 0 To p("fields").Count - 1
        it = p("fields")(i)
        If it(0) = screen And it(1) <> "RMMG1-BWTAR" Then
            If idx.Exists(it(1)) Then SetValue idx(it(1)), it(4), it(2)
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

' ---------------------------------------------------------------- PO text check in MM03 (display only)
Sub VerifyPoText(p, matnr)
    Dim m, n, pidx, ed, all, i, el, combo, key, lab, got, flat, ok, mfr, views
    currentStep = "PO text check in MM03"
    OkCode "/nMM03"
    Set m = Find("wnd[0]/usr/ctxtRMMG1-MATNR")
    If m Is Nothing Then AddWarning "PO text check: MM03 not reachable": Exit Sub
    m.text = matnr
    PressEnter 0
    If HasPopup(1) And Not Find("wnd[1]/usr/tblSAPLMGMMTC_VIEW") Is Nothing Then
        Set views = CreateObject("Scripting.Dictionary")
        views(Norm("Purchase Order Text")) = "Purchase Order Text"
        SetViews views
        If Not PressId("wnd[1]/tbar[0]/btn[0]") Then PressEnter 1
    End If
    For n = 1 To 3
        If HasPopup(2) Then
            Find("wnd[2]").Close: Settle
        ElseIf HasPopup(1) Then
            Set pidx = ScreenIndex(1)
            If pidx.Exists("RMMG1-WERKS") Then SetValue pidx("RMMG1-WERKS"), FieldValue(p, "org", "RMMG1-WERKS"), "text"
            PressEnter 1
        Else
            Exit For
        End If
    Next
    Set ed = Editor()
    If ed Is Nothing Then
        AddWarning "PO text check: PO text view not found in MM03"
        OkCode "/nMM01"
        Exit Sub
    End If
    Set combo = Nothing
    Set all = Walk(Find("wnd[0]/usr"))
    For i = 0 To all.Count - 1
        Set el = all(i)
        If ElType(el) = "GuiComboBox" And InStr(UCase(ElName(el)), "LANGU") > 0 Then Set combo = el: Exit For
    Next
    mfr = Norm(Info(p, "mfr_part_no"))
    For Each key In Array("E", "D")
        If key = "E" Then lab = "EN" Else lab = "DE"
        got = ""
        If combo Is Nothing Then
            If key = "E" Then got = ed.Text & ""
        Else
            SetValue combo, key, "combo"
            Settle
            If Not Editor() Is Nothing Then got = Editor().Text & ""
        End If
        flat = Trim(Replace(Replace(got, vbCr, " "), vbLf, " "))
        ok = (flat <> "") And (mfr = "" Or InStr(Norm(flat), mfr) > 0)
        If combo Is Nothing And key = "D" Then
            AddWarning "(German PO text not checked - language field not found)"
        ElseIf ok Then
            LogLine "  PO text " & lab & " in SAP: OK (" & Left(flat, 60) & ")"
        Else
            AddWarning "PO TEXT MISSING IN SAP (" & lab & ") - add it in MM02"
        End If
    Next
    OkCode "/nMM01"
End Sub

' ============================================================================================================
' Duplicate check in SAP (Python DuplicateChecker): MM03 > F4 on Material > search by part number / description
' Returns "" (nothing found that stops) or the reasons; similar hits become warnings.
' ============================================================================================================
Function Alnum(s)
    Dim re
    Set re = New RegExp
    re.Pattern = "[^0-9A-Z]": re.Global = True
    Alnum = re.Replace(UCase(s & ""), "")
End Function

' "320-A247-M01-108" -> 320, A, 247, M, 01, 108
Function Chunks(s)
    Dim re, ms, m, d
    Set d = CreateObject("Scripting.Dictionary")
    Set re = New RegExp
    re.Pattern = "[0-9]+|[A-Za-z]+": re.Global = True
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

Function LabelFor(fld, all)
    Dim lbl, row, i, s
    lbl = LabelOf(fld)
    If lbl <> "" Then LabelFor = lbl: Exit Function
    row = RegexFind(ElId(fld), "\[(\d+),\d+\]$")
    LabelFor = ""
    If row = "" Then Exit Function
    For i = 0 To all.Count - 1
        Set s = all(i)
        If ElId(s) <> ElId(fld) And RegexTest(ElId(s), "\[" & row & ",\d+\]$") Then
            If (ElType(s) = "GuiLabel" Or ElType(s) = "GuiTextField") And InStr(ElId(s), "SELFLD_TAB-LOW") = 0 And _
               InStr(ElId(s), "SELFLD_TAB-HIGH") = 0 And Trim(ElText(s)) <> "" Then
                LabelFor = ElText(s): Exit Function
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
    Set all = Walk(Find("wnd[1]/usr"))
    Set tabstrip = Nothing
    For i = 0 To all.Count - 1
        If ElType(all(i)) = "GuiTabStrip" Then Set tabstrip = all(i): Exit For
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
    Set all = Walk(Find("wnd[1]/usr"))
    Set fld = Nothing
    For i = 0 To all.Count - 1
        Set e = all(i)
        If ElType(e) = "GuiTextField" Or ElType(e) = "GuiCTextField" Then
            If StartsWithAny(Norm(LabelFor(e, all)), fieldWords) Then Set fld = e: Exit For
        End If
    Next
    If fld Is Nothing Then
        ClosePopups
        RowError "duplicate check: field '" & fieldWords(0) & "' not found in the search help"
    End If
    fld.text = value
    maxHits = Setting("duplicate_max_hits", "500")
    On Error Resume Next
    For i = 0 To all.Count - 1
        Set e = all(i)
        If (ElType(e) = "GuiTextField" Or ElType(e) = "GuiCTextField") And ElId(e) <> ElId(fld) Then
            lbl = Norm(LabelFor(e, all))
            If StartsWithAny(lbl, Array("language", "language key", "sprache", "sprachenschl" & ChrW(252) & "ssel")) Then e.text = ""
            If InStr(UCase(ElId(e)), "MAXRECORDS") > 0 Or InStr(lbl, "maximum") > 0 Or InStr(lbl, "trefferzahl") > 0 Then
                e.text = maxHits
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
    Set all = Walk(Find("wnd[1]/usr"))
    For i = 0 To all.Count - 1
        If InStr(ElId(all(i)), "SELFLD_TAB-LOW") > 0 Then Exit Function   ' still the selection screen (no hit)
    Next
    Set rows = CreateObject("Scripting.Dictionary")
    Set grid = Nothing
    For i = 0 To all.Count - 1
        If ElType(all(i)) = "GuiShell" And SubType(all(i)) = "GridView" Then Set grid = all(i): Exit For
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
            If ElType(e) = "GuiLabel" Then
                m = RegexFind(ElId(e), "lbl\[(\d+,\d+)\]$")
                If m <> "" Then
                    x = CLng(Split(m, ",")(0)): y = CLng(Split(m, ",")(1))
                    If Not byY.Exists(y) Then Set byY(y) = CreateObject("Scripting.Dictionary")
                    SetIn byY(y), x, Trim(ElText(e))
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
    Dim ch, desc, words, w, c, similar, txtCell, cells, sameDesc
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

    ' 1) manufacturer part number: exact, then separator-tolerant (320*A247*M01*108)
    If modePart <> "OFF" And part <> "" Then
        Set ch = Chunks(part)
        Set pats = CreateObject("Scripting.Dictionary")
        pats(part) = True
        If ch.Count > 1 Then pats(JoinChunks(ch, "*")) = True
        found = False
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
        If Not found And Len(partKey) >= 8 Then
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
        If Not found And Len(partKey) >= 4 Then
            Set hits = DupSearch(TAB_MFR, FIELD_MFR, "*" & JoinChunks(ch, "*") & "*")
            For i = 0 To hits.Count - 1
                h = hits(i)
                DupAdd "WARN", h(0) & " similar Mfr Part Number: " & Left(h(1), 80), h(0)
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
