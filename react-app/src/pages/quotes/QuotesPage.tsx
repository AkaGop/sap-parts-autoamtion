/** Quotes: list with upload (#/quotes) or one quote with its lines and the file (#/quotes/Q-00001). */
import { QuoteDetail } from "./QuoteDetail";
import { QuotesList } from "./QuotesList";

export function QuotesPage({ sub }: { sub?: string }) {
  return sub ? <QuoteDetail id={sub} /> : <QuotesList />;
}
