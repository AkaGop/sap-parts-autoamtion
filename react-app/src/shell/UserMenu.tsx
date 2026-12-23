import { useEffect, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import { t } from "../i18n/t";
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
  const { access } = useApp();
  const [open, setOpen] = useState(false);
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
          {local ? (
            <>
              <div className="menu-sep" />
              <div className="menu-row muted">{t("menu.localMode")}</div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
