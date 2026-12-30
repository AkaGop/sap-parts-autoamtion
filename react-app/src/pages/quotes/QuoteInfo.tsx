/** The top of the quote page: what the quote says, and the checks of the whole document. */
import type { QuoteIssue } from "../../domain/quotes/validate";
import { t, type TextKey } from "../../i18n/t";
import { issuesOf, type Quote } from "../../services/quote-service";
import { Panel } from "../../ui/kit";
import { LEVEL_CHIP, money } from "./quote-format";

export function Issues({ issues }: { issues: readonly QuoteIssue[] }) {
  return (
    <ul className="issue-list">
      {issues.map((i) => (
        <li key={i.code + i.message}>
          <span className={`chip ${LEVEL_CHIP[i.level]}`}>{t(`quotes.level.${i.level}` as TextKey)}</span>
          <span>{i.message}</span>
        </li>
      ))}
    </ul>
  );
}

/** What the quote says; empty values are not shown. */
function fieldsOf(quote: Quote): [TextKey, string][] {
  const all: [TextKey, string][] = [
    [
      "quotes.f.supplier",
      [quote.supplier_name, quote.supplier_no ? `(${quote.supplier_no})` : ""].join(" ").trim(),
    ],
    ["quotes.f.quoteNo", quote.quote_no ?? ""],
    ["quotes.f.date", quote.quote_date ?? ""],
    [
      "quotes.f.validUntil",
      [quote.valid_until ?? "", quote.validity_text ? `(${quote.validity_text})` : ""].join(" ").trim(),
    ],
    ["quotes.f.currency", quote.currency ?? ""],
    ["quotes.f.net", money(quote.net_total, quote.currency)],
    [
      "quotes.f.vat",
      quote.vat_amount !== null
        ? `${quote.vat_rate ?? ""} % · ${money(quote.vat_amount, quote.currency)}`
        : "",
    ],
    ["quotes.f.final", money(quote.final_amount, quote.currency)],
    ["quotes.f.minOrder", money(quote.min_order_amount, quote.currency)],
    ["quotes.f.payment", quote.payment_terms ?? ""],
    ["quotes.f.incoterms", quote.incoterms ?? ""],
    ["quotes.f.inquiry", quote.inquiry_ref ?? ""],
    ["quotes.f.layout", quote.layout ?? ""],
  ];
  return all.filter(([, v]) => v);
}

export function QuoteInfo({ quote }: { quote: Quote }) {
  const docIssues = issuesOf(quote.issues);
  return (
    <div className="quote-top">
      <Panel title={t("quotes.headTitle")} icon="info">
        <dl className="quote-fields" data-testid="quote-fields">
          {fieldsOf(quote).map(([k, v]) => (
            <div key={k}>
              <dt>{t(k)}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title={t("quotes.docChecks", { count: docIssues.length })} icon="alert">
        <div data-testid="quote-issues">
          {docIssues.length ? <Issues issues={docIssues} /> : <p className="hint">{t("quotes.docOk")}</p>}
          {(quote.notes ?? []).length ? (
            <details className="quote-notes">
              <summary>{t("quotes.readerNotes", { count: (quote.notes ?? []).length })}</summary>
              <ul>
                {(quote.notes ?? []).map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </Panel>
    </div>
  );
}
