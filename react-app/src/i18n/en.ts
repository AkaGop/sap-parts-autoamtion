/**
 * All UI texts in one place (decision 13: English now, German later = a second file with the same keys).
 * Screens never contain literal text; they call t("key") (enforced by ESLint react/jsx-no-literals).
 */
export const en = {
  "app.name": "SAP Parts Automation",
  "app.skip": "Skip to content",
  "app.localUser": "(local)",

  "nav.main": "Main menu",
  "nav.dashboard": "Dashboard",
  "nav.quotes": "Quotes",
  "nav.parts": "Parts",
  "nav.sap": "SAP hand-over",
  "nav.masterList": "Master list",
  "nav.reference": "Reference data",
  "nav.settings": "Settings",
  "nav.help": "Help",
  "nav.collapse": "Collapse",
  "nav.collapseMenu": "Collapse the menu",
  "nav.expandMenu": "Expand the menu",
  "nav.dataLocal": "Test data (this browser)",

  "topbar.help": "Help",
  "topbar.nextTheme": "Next theme: {name}",
  "topbar.userMenu": "User menu",

  "menu.theme": "Theme",
  "menu.signedInAs": "Signed in as",
  "menu.localMode": "Local mode - test data in this browser",
  "menu.roles": "Roles: {roles}",
  "menu.noRoles": "No roles - read only",
  "menu.firstSetup": "First-time setup: all rights until an admin is set up",
  "menu.actAs": "Act as (test users)",
  "menu.actingAs": "acting as",
  "menu.reset": "Reset test data",
  "menu.resetConfirm": "Delete all data in this browser and load the test data again?",
  "menu.resetDone": "Test data loaded again",

  "start.title": "Starting\u2026",
  "start.local": "Loading the test data into this browser (first start only).",
  "start.text": "Signing you in and loading the data.",
  "start.failed": "The app could not start",

  "theme.dark": "Dark",
  "theme.light": "Light",
  "theme.copper": "Copper",
  "theme.hc": "High contrast",

  "page.dashboard.sub": "Parts per status, throughput, what is waiting, quote-to-SAP lead time",
  "page.quotes.sub": "Upload supplier quotes (PDF) and AT&S spare part lists, review the lines, create parts",
  "page.parts.sub": "Enter, check and approve spare parts - from To fill to Created",
  "page.sap.sub": "Ready-for-SAP queue, Export for SAP, import SAP numbers",
  "page.masterList.sub": "The master spare part list, with Export to Excel",
  "page.reference.sub": "Classes, tool lines, suppliers, glossary, CharMap - edit or import from Excel",
  "page.settings.sub": "SAP profile, workflow, checks, texts, roles and users, audit log",
  "page.help.sub": "How to use the app",
  "page.checks.title": "Technical checks",
  "page.checks.sub": "M0.1: PDF reading and styled Excel export in the browser",
  "page.comingIn": "Coming in milestone {milestone}",
  "page.comingText": "This page is a placeholder. Its content is planned in docs/PLAN.md.",
  "page.unknown": "Unknown page “{path}” - showing the dashboard.",

  "error.title": "Something went wrong on this page",
  "error.text": "The rest of the app still works. Details: {message}",
  "error.retry": "Try again",

  "checks.pdf.title": "Check 1: read a supplier PDF in the browser (pdf.js)",
  "checks.pdf.choose": "Choose PDF…",
  "checks.pdf.result": "{file}: {pages} page(s), {lines} lines read",
  "checks.pdf.error": "Could not read the PDF: {message}",
  "checks.excel.title": "Check 2: write a styled Excel file (exceljs)",
  "checks.excel.button": "Download test Excel",
  "checks.excel.result": "Excel file created ({bytes} bytes)",

  "common.dismiss": "Dismiss",
  "common.save": "Save changes",
  "common.saving": "Saving\u2026",
  "common.discard": "Discard",
  "common.reset": "Use default",
  "common.loading": "Loading\u2026",
  "common.on": "On",
  "common.off": "Off",
  "common.default": "Default: {value}",
  "common.empty": "(empty)",
  "common.readOnly":
    "You can view these settings. Changing them needs the right “Change settings and the SAP profile”.",
  "common.conflict":
    "Someone else saved in the meantime. The newest values are loaded - please check and save again.",
  "common.unsaved": "{count} unsaved change(s)",

  "settings.tabs": "Settings sections",
  "settings.saved": "Settings saved ({count})",
  "settings.invalidStored": "The stored value was not valid, so the default is used. Save to fix it.",
  "settings.inProfile": "SAP profile: {key}",
  "settings.inProfileHelp":
    "Stored in the SAP profile (Defaults sheet), so Export for SAP and the Python tool use the same value.",
  "settings.preview": "Preview with an example part",
  "settings.tokens": "Placeholders - click to add",
  "settings.listHint": "Separate with ; or spaces",
  "settings.group.workflow": "Workflow",
  "settings.group.workflow.sub": "Steps a part goes through from To fill to Created",
  "settings.group.checks": "Checks",
  "settings.group.checks.sub":
    "Rules checked while parts are filled in. Orange = warning (user may continue), red = must be fixed",
  "settings.group.texts": "Texts",
  "settings.group.texts.sub": "Description suggestions, purchase order texts, extra languages, MOQ",
  "settings.group.masterList": "Master list",
  "settings.group.masterList.sub": "Which created parts go into the master spare part list, and how",
  "settings.group.export": "Export for SAP",
  "settings.group.export.sub": "The SP_input_template file made for SAP",

  "option.WARN": "Warn",
  "option.OFF": "Off",
  "option.NONE": "Keep in the app only",
  "option.PO_TEXT": "Add to PO text",
  "option.MIN_LOT_SIZE": "Minimum lot size (MRP 1)",
  "option.C48": "C48 (test)",
  "option.P50": "P50 (production)",

  "setting.workflow.approval.label": "Approval step",
  "setting.workflow.approval.help":
    "On: complete parts go to Ready for check and need an approval before Ready for SAP. Off: complete parts go straight to Ready for SAP.",
  "setting.workflow.cancelReasonMin.label": "Cancel reason - minimum length",
  "setting.workflow.cancelReasonMin.help":
    "How long the reason must be when a part is cancelled. 0 = a reason is optional.",
  "setting.checks.useForRequired.label": "“Use for” is required",
  "setting.checks.useForRequired.help":
    "Every part needs a “Use for” entry: a line, a name like HIRATA, or N/A if nothing fits.",
  "setting.checks.useForMaxLength.label": "“Use for” - maximum length in SAP",
  "setting.checks.useForMaxLength.help":
    "Machine + lines must fit into this many characters. Empty = unknown (then SAP itself stops the part).",
  "setting.checks.supplierStrict.label": "Supplier must be in the supplier master",
  "setting.checks.supplierStrict.help":
    "On: a supplier number that is not in the supplier master is an error. Off: a warning only.",
  "setting.checks.allowedMaterialGroups.label": "Allowed material groups",
  "setting.checks.allowedMaterialGroups.help":
    "Material groups allowed for spare parts, as ranges or a list, e.g. 3601-3608 or 3601;3602.",
  "setting.checks.duplicatePartNo.label": "Duplicate check - same manufacturer part number",
  "setting.checks.duplicatePartNo.help":
    "Warn when the manufacturer part number is already in the master list or in another part.",
  "setting.checks.duplicateDescription.label": "Duplicate check - similar description",
  "setting.checks.duplicateDescription.help":
    "Warn when a description starts with the same words as one in the master list or another part.",
  "setting.checks.similarWords.label": "Similar description = same first",
  "setting.checks.similarWords.help": "How many leading words must match for “similar description”.",
  "setting.texts.translateSuggest.label": "Suggest translations",
  "setting.texts.translateSuggest.help":
    "Suggest the missing description (EN <-> DE) from the glossary. Suggestions are shown in yellow and must be confirmed.",
  "setting.texts.poTextEn.label": "PO text EN - when left empty",
  "setting.texts.poTextEn.help": "Purchase order text in English when the part has none.",
  "setting.texts.poTextDe.label": "PO text DE - when left empty",
  "setting.texts.poTextDe.help":
    "German purchase order text when the part has none (needs a German description; otherwise SAP copies the English text).",
  "setting.texts.extraLanguages.label": "Extra description languages",
  "setting.texts.extraLanguages.help":
    "These SAP languages get the English description too (Additional data).",
  "setting.texts.moqUse.label": "MOQ (minimum order quantity)",
  "setting.texts.moqUse.help": "Where the MOQ of a part goes in SAP.",
  "setting.masterList.systems.label": "SAP systems for the master list",
  "setting.masterList.systems.help":
    "Only parts created in these systems are added to the master list (C48 is for tests).",
  "setting.masterList.machineNames.label": "“Use for” name -> machine manufacturer",
  "setting.masterList.machineNames.help":
    "Fills the master list column “Machine manufacturer”. Format: NAME=Manufacturer; separated by ;",
  "setting.export.fileName.label": "File name",
  "setting.export.fileName.help":
    "Name of the Export for SAP file. {date} = today (YYYY-MM-DD), {system} = C48 or P50.",
  "setting.export.allowedSystems.label": "Allowed SAP systems",
  "setting.export.allowedSystems.help":
    "None ticked = C48 and P50. Tick only C48 to keep exports in the test system.",

  "profile.tab": "SAP profile",
  "profile.title": "SAP profile {name}",
  "profile.sub":
    "The SAP default values used for every new part (Defaults sheet of the SAP export), in MM01 order. Changes are logged.",
  "profile.search": "Search key, value or note",
  "profile.onlyCheck": "Only values to check ({count})",
  "profile.checkChip": "check!",
  "profile.checkHelp":
    "The note says this value is not confirmed yet. Check it in SAP, then remove “check!” from the note.",
  "profile.required": "required",
  "profile.colKey": "SAP field",
  "profile.colValue": "Value",
  "profile.colNote": "Note",
  "profile.noProfile": "There is no SAP profile yet. Reset the test data or import the Defaults sheet.",
  "profile.inSettings":
    "{count} more values (checks, texts, master list, export) are on the other Settings tabs.",
  "profile.saved": "SAP profile saved ({count} change(s))",
  "profile.noMatch": "No value matches the search.",
  "profile.section.initial": "Initial screen",
  "profile.section.org": "Organizational levels",
  "profile.section.basic": "Basic data",
  "profile.section.classification": "Classification",
  "profile.section.purchasing": "Purchasing",
  "profile.section.mrp": "MRP 1 - 3",
  "profile.section.forecast": "Forecasting",
  "profile.section.plantWm": "Plant data / Warehouse management",
  "profile.section.accounting": "Accounting / Costing",
  "profile.section.valuation": "Valuation types NEW / UNV",
  "profile.section.user": "Your SAP user settings and MM01 views",
  "profile.section.python": "Python tool only (files, SAP Logon, SAP duplicate search)",
  "profile.section.other": "Other values",
} as const;

export type TextKey = keyof typeof en;
