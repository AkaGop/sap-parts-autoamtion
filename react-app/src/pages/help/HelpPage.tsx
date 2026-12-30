/**
 * Help (M6.3, decision 69): the topics of src/i18n/help.en.ts with a search, a contents list and a link to the
 * page each topic explains. #/help/<topic> opens one topic (the "?" button in the top bar uses the current page).
 */
import { APP_VERSION } from "../../config/version";
import { SCRIPT_VERSION } from "../../domain/sap-request";
import { useEffect, useMemo, useState } from "react";
import { HELP_INTRO, HELP_TOPICS, type HelpTopic } from "../../i18n/help.en";
import { t } from "../../i18n/t";
import { hrefFor, VIEWS } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead } from "../../ui/kit";

const textOf = (h: HelpTopic) => [h.title, h.summary, ...h.steps, ...(h.tips ?? [])].join(" ").toLowerCase();

export function HelpPage({ sub }: { sub?: string }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return HELP_TOPICS.filter((h) => words.every((w) => textOf(h).includes(w)));
  }, [q]);
  useEffect(() => {
    if (!sub) return;
    const el = document.getElementById(`help-${sub}`);
    el?.scrollIntoView?.({ block: "start" });
    el?.focus({ preventScroll: true });
  }, [sub]);
  return (
    <>
      <PageHead title={t("nav.help")} sub={t("page.help.sub")} />
      <p className="help-intro">{HELP_INTRO}</p>
      <p className="hint" data-testid="app-version">
        {t("help.version", { app: APP_VERSION, script: SCRIPT_VERSION })}
      </p>
      <div className="help-layout">
        <nav className="help-toc" aria-label={t("help.contents")}>
          <div className="field">
            <label htmlFor="help-search">{t("help.search")}</label>
            <input
              id="help-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("help.searchPlaceholder")}
            />
          </div>
          <ul>
            {shown.map((h) => (
              <li key={h.id}>
                <a href={hrefFor("help", h.id)} aria-current={sub === h.id ? "true" : undefined}>
                  {h.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="help-topics" data-testid="help-topics">
          {!shown.length ? <Empty icon="search" title={t("help.none", { q })} /> : null}
          {shown.map((h) => {
            const view = h.page ? VIEWS.find((v) => v.key === h.page) : undefined;
            return (
              <section
                key={h.id}
                id={`help-${h.id}`}
                tabIndex={-1}
                className={`panel help-topic${sub === h.id ? " current" : ""}`}
                aria-labelledby={`help-${h.id}-title`}
              >
                <div className="panel-head">
                  <h2 className="panel-title" id={`help-${h.id}-title`}>
                    {h.title}
                  </h2>
                  {view ? (
                    <div className="panel-actions">
                      <a className="btn btn-sm" href={hrefFor(view.key)}>
                        <Icon name={view.icon} size={14} />
                        {t("help.open", { page: t(view.label) })}
                      </a>
                    </div>
                  ) : null}
                </div>
                <div className="panel-body">
                  <p className="hint">{h.summary}</p>
                  <ol className="help-steps">
                    {h.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                  {h.tips?.length ? (
                    <ul className="help-tips" aria-label={t("help.tips")}>
                      {h.tips.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
