/** App shell (ABF layout): top bar, left menu, main area with one error boundary per page. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "./app/AppContext";
import { SapFilesProvider } from "./app/SapFiles";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { t } from "./i18n/t";
import { DashboardPage } from "./pages/dashboard/DashboardPage";
import { MasterListPage } from "./pages/masterlist/MasterListPage";
import { HELP_TOPICS } from "./i18n/help.en";
import { HelpPage } from "./pages/help/HelpPage";
import { QuotesPage } from "./pages/quotes/QuotesPage";
import { SapCheckPage } from "./pages/monitor/SapCheckPage";
import { SapMonitorPage } from "./pages/monitor/SapMonitorPage";
import { SapPage } from "./pages/sap/SapPage";
import { ConfirmProvider } from "./ui/Confirm";
import { errorText } from "./ui/errors";
import { ToastProvider, useToast } from "./ui/Toasts";
import { PartsPage } from "./pages/parts/PartsPage";
import { SettingsPage } from "./pages/settings/SettingsPage";
import { hrefFor, MENU, referenceHref, type Route } from "./shell/routes";
import { useHashRoute } from "./shell/useHashRoute";
import { TrainingBanner } from "./shell/TrainingBanner";
import { UserMenu } from "./shell/UserMenu";
import { Icon } from "./ui/Icon";
import { readStored, writeStored } from "./ui/storage";
import { applyTheme, nextTheme, savedTheme, saveTheme, type Theme } from "./ui/themes";

const NAV_KEY = "sap.nav.collapsed";

const readFlag = (key: string) => readStored(key) === "1";

function pageFor({ view, sub, sub2 }: Route): ReactNode {
  if (view.key === "dashboard") return <DashboardPage sub={sub} />;
  if (view.key === "parts") return <PartsPage sub={sub} />;
  if (view.key === "quotes") return <QuotesPage sub={sub} />;
  if (view.key === "sap-monitor") return sub === "check" ? <SapCheckPage /> : <SapMonitorPage sub={sub} />;
  if (view.key === "sap") return sub ? <SapPage sub={sub} /> : <SapMonitorPage />;
  if (view.key === "master-list") return <MasterListPage />;
  // Reference data is a tab of Settings since M9.2; the old link is replaced in Shell
  if (view.key === "reference") return <SettingsPage sub="reference" sub2={sub} />;
  if (view.key === "settings") return <SettingsPage sub={sub} sub2={sub2} />;
  return <HelpPage sub={sub} />;
}

/** The "?" button opens the help topic of the current page. */
const helpHref = (view: string) =>
  HELP_TOPICS.some((h) => h.id === view)
    ? hrefFor("help", view)
    : view === "help"
      ? hrefFor("help")
      : hrefFor("help", HELP_TOPICS.find((h) => h.page === view)?.id);

export function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <SapFilesProvider>
          <Uncaught />
          <Shell />
        </SapFilesProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}

/** The safety net: an error that no page handled is told to the person, not only written to the error log. */
function Uncaught() {
  const toast = useToast();
  useEffect(() => {
    const tell = (e: PromiseRejectionEvent) => toast("error", errorText(e.reason));
    window.addEventListener("unhandledrejection", tell);
    return () => window.removeEventListener("unhandledrejection", tell);
  }, [toast]);
  return null;
}

function Shell() {
  const route = useHashRoute();
  const { ds } = useApp();
  const [theme, setTheme] = useState<Theme["key"]>(savedTheme);
  const [collapsed, setCollapsed] = useState(() => readFlag(NAV_KEY));
  // training started again: the page loads what is new
  const [round, setRound] = useState(0);

  useEffect(() => applyTheme(theme), [theme]);
  // keyboard users: when the page changes and the focused element went away with the old page, start the new
  // page at its content (Tab then continues there, not somewhere in the removed page)
  const shown = useRef(`${route.view.key}/${route.sub ?? ""}`);
  useEffect(() => {
    const now = `${route.view.key}/${route.sub ?? ""}`;
    if (shown.current === now) return;
    shown.current = now;
    if (!document.activeElement || document.activeElement === document.body)
      document.getElementById("main")?.focus({ preventScroll: true });
  }, [route.view.key, route.sub]);
  useEffect(() => {
    writeStored(NAV_KEY, collapsed ? "1" : "0");
    if (collapsed) document.documentElement.setAttribute("data-nav", "collapsed");
    else document.documentElement.removeAttribute("data-nav");
  }, [collapsed]);
  useEffect(() => {
    document.title = `${t(route.view.label)} - ${t("app.name")}`;
  }, [route.view]);
  useEffect(() => {
    if (route.view.key === "reference") window.location.replace(referenceHref(route.sub));
    // the old list SAP hand-over is SAP Monitor now (decision 92)
    if (route.view.key === "sap" && !route.sub) window.location.replace(hrefFor("sap-monitor"));
  }, [route.view.key, route.sub]);
  function pickTheme(key: Theme["key"]) {
    setTheme(key);
    saveTheme(key);
  }
  const next = nextTheme(theme);

  return (
    <div className="shell">
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          // the app routes on the hash: move focus to the content without changing the page
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        {t("app.skip")}
      </a>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="logo" size={20} />
          </span>
          <span className="brand-name">{t("app.name")}</span>
        </div>
        <div className="topbar-right">
          <a
            className="btn-icon"
            href={helpHref(route.view.key)}
            title={t("topbar.help")}
            aria-label={t("topbar.help")}
          >
            <Icon name="help" size={18} />
          </a>
          <button
            type="button"
            className="btn-icon"
            title={t("topbar.nextTheme", { name: t(next.label) })}
            aria-label={t("topbar.nextTheme", { name: t(next.label) })}
            onClick={() => pickTheme(next.key)}
          >
            <Icon name={next.icon} size={18} />
          </button>
          <UserMenu theme={theme} onTheme={pickTheme} />
        </div>
      </header>
      <TrainingBanner onReset={() => setRound((n) => n + 1)} />
      <div className="body">
        <nav className="nav" aria-label={t("nav.main")}>
          {MENU.map((v) => (
            <a
              key={v.key}
              className={`nav-item${route.view.key === v.key ? " active" : ""}`}
              href={hrefFor(v.key)}
              aria-current={route.view.key === v.key ? "page" : undefined}
              title={collapsed ? t(v.label) : undefined}
            >
              <Icon name={v.icon} size={18} />
              <span className="nav-label">{t(v.label)}</span>
            </a>
          ))}
          <div className="nav-foot">
            <div className="nav-folder">
              <Icon name="folder" size={12} />
              {ds.backend === "sharepoint" ? t("nav.dataSharePoint") : t("nav.dataLocal")}
            </div>
          </div>
          <button
            type="button"
            className="nav-collapse"
            aria-expanded={!collapsed}
            aria-label={collapsed ? t("nav.expandMenu") : t("nav.collapseMenu")}
            onClick={() => setCollapsed((v) => !v)}
          >
            <Icon name={collapsed ? "chevron_right" : "chevron_left"} size={16} />
            <span className="nav-label">{t("nav.collapse")}</span>
          </button>
        </nav>
        <main className="main page-enter" id="main" tabIndex={-1}>
          {route.unknown ? (
            <p className="error" role="alert">
              {t("page.unknown", { path: route.unknown })}
            </p>
          ) : null}
          <ErrorBoundary key={round} resetKey={route.view.key}>
            {pageFor(route)}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
