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
} as const;

export type TextKey = keyof typeof en;
