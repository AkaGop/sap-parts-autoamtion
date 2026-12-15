import { useEffect, useRef, useState } from "react";
import { useConfirm } from "../ui/Confirm";
import { useToast } from "../ui/Toasts";
import { useApp } from "../app/AppContext";
import { t } from "../i18n/t";
import { getSetting } from "../services/settings-service";
import { Icon } from "../ui/Icon";
import { THEMES, type Theme } from "../ui/themes";

export function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

export function UserMenu({ theme, onTheme }: { theme: Theme["key"]; onTheme: (key: Theme["key"]) => void }) {
  const { ds, access, testUsers, actAs, resetTestData, addSapTestParts } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  async function onReset() {
    if (!resetTestData) return;
    if (!(await confirm({ message: t("menu.resetConfirm"), action: t("menu.reset"), danger: true }))) return;
    setBusy(true);
    try {
      await resetTestData();
      actAs(null);
      toast("success", t("menu.resetDone")); // the menu has closed by now (the confirm dialog took the click)
    } finally {
      setBusy(false);
    }
  }

  async function onAddSapTest() {
    if (!addSapTestParts) return;
    if (!(await confirm({ message: t("menu.addSapTestConfirm"), action: t("menu.addSapTest") }))) return;
    setBusy(true);
    try {
      const r = await addSapTestParts();
      toast("success", t("menu.addSapTestDone", { count: r.count, run: r.run }));
      // pages read their data once: open Parts (Excel workflow) or SAP hand-over fresh, so the new parts show at once (test data only)
      const excel = await getSetting<boolean>(ds, "workflow.toFillExcel");
      window.setTimeout(() => {
        window.location.hash = excel ? "#/parts" : "#/sap";
        window.location.reload();
      }, 1500);
    } catch (e) {
      toast("error", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const local = access.source === "local";
  return (
    <div className="user-menu-root" ref={root}>
      <button
        type="button"
        className="user-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        title={access.email}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="sr-only">{t("topbar.userMenu")}</span>
        <span className="user-avatar" aria-hidden="true">
          {initials(access.name)}
        </span>
        <span className="user-name">
          {access.name}
          {local ? ` ${t("app.localUser")}` : null}
        </span>
        <span className="user-caret">
          <Icon name="chevron_down" size={14} />
        </span>
      </button>
      {open ? (
        <div className="menu user-menu" role="menu" aria-label={t("topbar.userMenu")}>
          <div className="menu-head">
            <b>{access.name}</b>
            <span>{access.email}</span>
            <span data-testid="user-roles">
              {access.firstTimeSetup
                ? t("menu.firstSetup")
                : access.roles.length
                  ? t("menu.roles", { roles: access.roles.join(", ") })
                  : t("menu.noRoles")}
            </span>
          </div>
          <div className="menu-row">
            <span>{t("menu.theme")}</span>
          </div>
          <div className="theme-picks" role="group" aria-label={t("menu.theme")}>
            {THEMES.map((th) => (
              <button
                key={th.key}
                type="button"
                role="menuitemradio"
                aria-checked={th.key === theme}
                className={`menu-item${th.key === theme ? " active" : ""}`}
                onClick={() => onTheme(th.key)}
              >
                <Icon name={th.icon} size={16} />
                {t(th.label)}
              </button>
            ))}
          </div>
          {local && testUsers.length ? (
            <>
              <div className="menu-sep" />
              <div className="menu-row">
                <span>{t("menu.actAs")}</span>
              </div>
              <div className="theme-picks" role="group" aria-label={t("menu.actAs")}>
                {testUsers.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={u.email === access.email}
                    className={`menu-item${u.email === access.email ? " active" : ""}`}
                    onClick={() => actAs(u.email)}
                  >
                    <Icon name="user" size={16} />
                    <span>{u.name}</span>
                    <span className="menu-aside">{u.roles.join(", ")}</span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {local ? (
            <>
              <div className="menu-sep" />
              {resetTestData ? (
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  disabled={busy}
                  onClick={() => void onReset()}
                >
                  <Icon name="refresh" size={16} />
                  {t("menu.reset")}
                </button>
              ) : null}
              {addSapTestParts ? (
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  disabled={busy}
                  onClick={() => void onAddSapTest()}
                >
                  <Icon name="plus" size={16} />
                  {t("menu.addSapTest")}
                </button>
              ) : null}
              <div className="menu-row muted">{t("menu.localMode")}</div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
