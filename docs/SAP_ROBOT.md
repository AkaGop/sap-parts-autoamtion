# SAP robot: set it up step by step

The SAP robot runs the SAP script for you. On the Parts page you press **Save and start SAP robot** (next to "Save
and get text file"), or **Start SAP robot** on a run in SAP Monitor. A Power Automate
cloud flow sees it, starts Power Automate Desktop (PAD) on your PC, and PAD runs `create_in_sap.vbs` with the text
file of the run. When the script is done, the results go back to SharePoint and the app saves them by itself.

You can always still download the text file and run the script by hand.

```mermaid
flowchart LR
  app["App: Start SAP robot<br/>robot_state = waiting"] --> cloud["Cloud flow<br/>SAP Robot"]
  cloud -->|text of the run| pad["PAD on your PC<br/>SAP Robot desktop"]
  pad --> vbs["create_in_sap.vbs /quiet"]
  vbs --> pad
  pad -->|results text| cloud
  cloud -->|done, results| app2["App: results saved<br/>SAP Monitor"]
```

What you need: the Power Automate licence with **attended RPA** (you have it), SAP GUI with scripting on (it works
already, the script ran in C48), and the app on SharePoint (needs IT: code apps). Parts A and B work without the app
on SharePoint; part C needs it.

Do it in this order: **A** (PC), **B** (desktop flow, test it alone), **C** (cloud flow), **D** (switch it on, test
in C48).

---

## A. Prepare your PC (once)

1. **Install Power Automate for desktop.** Open the Microsoft Store, search for "Power Automate", install it. (If the
   Store is blocked, ask IT for "Power Automate for desktop".)
2. Start it and **sign in with your work account** (the same as for SharePoint).
3. At the top it asks for an **environment**: choose the same one you use on make.powerautomate.com (top right
   there). They must be the same, or the cloud flow does not find your desktop flow.
4. **Register the PC.** In Power Automate for desktop: the gear (Settings) at the top, then **Open machine settings**.
   It shows your PC's name and "Connected to <environment>". If it says not registered, click **Register**. Write
   down the **machine name**: you need it in part C.
5. **Make the folders.** In Windows Explorer make a folder `SAP_Robot` with a folder `work` in it. In your user
   folder is fine, e.g. `C:\Users\<you>\SAP_Robot\work` (`C:\` itself often needs admin rights). This guide calls
   it the robot folder; write its full path down.
6. **Put the script there.** In the app: SAP Monitor, tile "SAP script", download it. Move `create_in_sap.vbs` into
   the robot folder (not into `work`). When the app later asks for a newer script, replace this copy.

## B. The desktop flow "SAP Robot desktop"

It gets the text of the run, writes it into a file, runs the script and hands back the results text.

### B1. Make the flow and its variables

1. In Power Automate for desktop click **+ New flow**. Name: `SAP Robot desktop`. Click **Create**. The flow designer
   opens.
2. On the right side is the **Variables** pane. Under **Input / output variables** click **+**, then **Input**. Make
   three inputs. For each: Variable name and External name the same, Data type **Text**:

   | Variable name | Default value (for the test in B3)                                                 |
   | ------------- | ---------------------------------------------------------------------------------- |
   | `RequestText` | leave empty                                                                        |
   | `FileName`    | the name of a text file you downloaded, e.g. `SAP_request_2026-12-22_1424_C48.txt` |
   | `SapSystem`   | `C48`                                                                              |

3. Click **+** again, then **Output**. Make two outputs, Data type Text: `ResultText` and `RobotMessage`.

### B2. The actions

On the left is the **Actions** list with a search box. Search for each action by its name and drag it into the
middle, in this order. Text in `%...%` is a variable: type it as shown.

1. **Set variable**: Variable `RobotFolder`, Value: the full path of your robot folder, e.g.
   `C:\Users\<you>\SAP_Robot` (no `\` at the end). Every other step uses it, so a new folder means changing only
   this.
2. **Set variable**: Variable `WorkFile`, Value `%RobotFolder%\work\%FileName%`.
3. **If** (search "If"): First operand `%RequestText%`, Operator **Is not empty**. Inside the If:
   - **Write text to file**: File path `%WorkFile%`, Text to write `%RequestText%`, If file exists **Overwrite
     existing content**, Encoding **UTF-8**.

   (For the test in B3 RequestText is empty: then the flow uses the file you put into the work folder yourself.)

4. **Set variable**: Variable `P50Switch`, Value: leave it empty (type `%''%`).
5. **If**: First operand `%SapSystem%`, Operator **Equal to (=)**, Second operand `P50`. Inside:
   - **Set variable**: Variable `P50Switch`, Value `/confirm-p50`.
6. **Run DOS command**: DOS command or application:

   ```
   cscript //nologo "%RobotFolder%\create_in_sap.vbs" "%WorkFile%" /quiet %P50Switch%
   ```

   Working folder `%RobotFolder%`. It waits until the script is done. Its outputs are `CommandOutput`,
   `CommandErrorOutput` and `CommandExitCode`: leave the names.

7. **Replace text**: Text to find in `%FileName%`, Text to find `SAP_request_`, Replace with `SAP_results_`. Rename
   the output variable (click on `Replaced`) to `ResultsName`.
8. **If file exists**: File path `%RobotFolder%\work\%ResultsName%`, If file **Exists**. Inside:
   - **Read text from file**: File path `%RobotFolder%\work\%ResultsName%`, Store content as **Single text value**,
     Encoding **UTF-8**. Rename its output (`FileContents`) to `ResultText`.
   - **Set variable**: Variable `RobotMessage`, Value: empty (`%''%`).
9. Right after it (still in the If file exists block) add **Else**, and inside the Else:
   - **Set variable**: Variable `ResultText`, Value `%''%`.
   - **Set variable**: Variable `RobotMessage`, Value `The script wrote no results file: %CommandErrorOutput%`.
10. Click **Save** (top).

Exit code 1 of the script only means "some parts failed": the results file is still there, and the app shows what
failed.

### B3. Test the desktop flow alone (C48)

1. In the app (local is fine), make a text file for **one** part in **C48** and download it.
2. Copy that file into the `work` folder.
3. In the flow, set the default value of `FileName` to its exact name (B1, step 2).
4. Click **Run** (the play button at the top). SAP opens and the script works without message boxes. Don't touch the
   SAP window while it runs.
5. When it is done, the **Variables** pane shows `ResultText` (it starts with the results header) and an empty
   `RobotMessage`. The file `SAP_results_....txt` is in the work folder.
6. You can drop that results file in SAP Monitor as usual: that proves the results are fine.
7. Afterwards set the default value of `FileName` back to empty.

## C. The cloud flow "SAP Robot"

It needs the app on SharePoint, so that runs are saved in the list SAP_Handovers.

### C1. Make the flow and the trigger

1. Go to make.powerautomate.com (same environment as in A3). Left: **+ Create**, then **Automated cloud flow**.
2. Flow name `SAP Robot`. Trigger: search **When an item is created or modified** (SharePoint). Click **Create**.
3. In the trigger: Site Address **SAP_PARTS** (https://ats.sharepoint.com/sites/SAP_PARTS), List Name
   **SAP_Handovers**.
4. Click the trigger, then the **Settings** tab:
   - **Trigger conditions**, **+ Add**, paste:

     ```
     @equals(triggerOutputs()?['body/robot_state/Value'], 'waiting')
     ```

   - **Concurrency control**: On, Degree of parallelism **1** (one run at a time; SAP can only do one).

### C2. Variables (must be at the top, right after the trigger)

1. **Initialize variable**: Name `PartNo`, Type Integer, Value `0`.
2. **Initialize variable**: Name `AppId`, Type String, Value: dynamic content **app_id** of the trigger.

### C3. Tell the app the robot works

**Update item** (SharePoint): Site SAP_PARTS, List SAP_Handovers, Id: trigger **ID**, Title: trigger **Title**,
robot_state Value: **running**, robot_started_at: expression `utcNow()`.

(This change starts the trigger again, but the trigger condition stops it: robot_state is no longer waiting.)

### C4. A Scope "Try" with the real work

Add a **Scope** and rename it `Try`. Put these actions **inside** it:

1. **Get items** (SharePoint): Site SAP_PARTS, List **SAP_Files**. Show advanced options:
   - Filter Query (expression in the middle): `file_key eq 'handovers/@{variables('AppId')}/content'`
   - Order By: `part_no`
   - Top Count: `500`
2. **Select** (Data Operation): From: **value** of Get items. Click the small button to switch Map to text mode, Map:
   expression `item()?['content']`.
3. **Compose**, rename it `RequestText`: expression `base64ToString(join(body('Select'), ''))`.
4. **Run a flow built with Power Automate for desktop**:
   - Connection: **Directly to machine**, Machine: the name from A4, Domain and user name and Password: your Windows
     sign-in (with a work account often `AzureAD\your.name@ats.net`; if it is refused, ask IT for the right form).
   - Desktop flow: **SAP Robot desktop**, Run mode: **Attended**.
   - RequestText: output of **RequestText**; FileName: trigger **file_name**; SapSystem: trigger **sap_system Value**.
   - Settings tab: **Timeout** `PT8H` (so a big run is not cut off).
5. **Get items** again, rename it `Old pieces`: List SAP_Files, Filter Query
   `file_key eq 'handovers/@{variables('AppId')}/robot_result'`.
6. **Apply to each** over **value** of Old pieces, inside: **Delete item** (List SAP_Files, Id: **ID** of Old
   pieces).
7. **Condition**: left side: **ResultText** (output of the desktop flow), operator **is not equal to**, right side
   empty.
   - **If yes**:
     1. **Apply to each**, rename it `Pieces`, Select an output: expression
        `chunk(outputs('Run_a_flow_built_with_Power_Automate_for_desktop')?['body/ResultText'], 60000)`. Inside:
        1. **Increment variable** `PartNo` by `1`.
        2. **Create item** (List **SAP_Files**): Title `robot @{variables('AppId')} @{variables('PartNo')}`,
           file_key `handovers/@{variables('AppId')}/robot_result`, rev `1`, part_no: variable **PartNo**,
           part_count: expression
           `length(chunk(outputs('Run_a_flow_built_with_Power_Automate_for_desktop')?['body/ResultText'], 60000))`,
           content: expression `items('Pieces')`.
     2. **Update item** (SAP_Handovers, Id: trigger ID, Title: trigger Title): robot_state **done**,
        robot_finished_at `utcNow()`, robot_result: empty.
   - **If no**: **Update item**: robot_state **failed**, robot_finished_at `utcNow()`, robot_result: **RobotMessage**
     (output of the desktop flow).

If the name of your desktop-flow action is different, the expressions use that name with `_` for spaces: check the
action's name at the top of its box.

The Apply to each **Pieces** must run one after the other: leave its Concurrency control **off** (that is the
default).

### C5. When something breaks: tell the app

Add an **Update item** **after** the Scope (not inside), SAP_Handovers, Id: trigger ID, Title: trigger Title:
robot_state **failed**, robot_finished_at `utcNow()`, robot_result
`The robot flow stopped - look at the run of SAP Robot in Power Automate`.

Then on this action: **...**, **Configure run after**: tick only **has failed** and **has timed out** for Try. Now it
runs only when something in Try went wrong.

Click **Save**.

## D. Switch it on and test in C48

1. In the app: **Settings > General > SAP robot: On**. Only now SAP Monitor shows the button.
2. Fill **one** part for **C48** and click **Save and start SAP robot** (or make the text file as usual and click
   **Start SAP robot** on the run in SAP Monitor). In SAP Monitor the run shows "Robot: waiting".
3. Keep your PC on, signed in and unlocked. Within about a minute the cloud flow starts PAD; the run shows "Robot:
   working since ...". SAP opens by itself.
4. When it is done, the run shows "Robot: done" and the results appear by themselves (SAP Monitor looks every 20
   seconds while the robot works). The app says "SAP robot results saved".
5. If it shows **Robot: failed**: open the run; it says why. Correct it, then click **Start SAP robot again**. Parts
   already created are skipped by the script.

6. If the robot **does not answer** (after 15 minutes of "waiting", or 30 minutes and 5 more for each part of
   "working"), the run says so. Check the PC. To go on by hand: first cancel the run of the flow **SAP Robot** in Power
   Automate (otherwise it may start later and make the parts twice), then click **Take the run back** in SAP Monitor,
   download the text file, run the script and drop the results file.

For **P50** the app asks first, and the cloud flow passes `/confirm-p50` to the script. Use P50 only when C48 runs
were fine.

## How the robot and the app talk (for IT or a developer)

| Who        | Writes                                                                                                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App        | `robot_state = waiting` (or empty when cancelled), clears `robot_started_at`, `robot_finished_at`, `robot_result`                                                                                                                           |
| Cloud flow | `robot_state = running / done / failed`, `robot_started_at`, `robot_finished_at`; `robot_result` = a short message; the results text in SAP_Files, key `handovers/<app_id>/robot_result`, `part_no` 1..`part_count`, 60,000 characters each |
| App        | reads the columns (not its own copy in `data_json`), joins the pieces, takes the results once (`imported_at` after `robot_finished_at`)                                                                                                     |

The text of the run is in SAP_Files under `handovers/<app_id>/content`, base64, in pieces in `part_no` order.

**Files in the library `SAP_Documents` (2026-12-23):** quotes and attachments can move there, the text files of the runs
do not. The cloud flow reads `SAP_Files`, so it needs no change. To move them too, the flow would need "Get file content" instead
of steps 1 to 3 of reading the text, and "Create file" for the results. There is no gain in it now.
