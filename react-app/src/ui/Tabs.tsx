/** Tabs with the sliding underline, ported from ABF Tracker ui/kit.tsx (same markup and keyboard use). */
import { useEffect, useLayoutEffect, useRef } from "react";
import { Icon } from "./Icon";

export interface TabItem<T extends string> {
  key: T;
  label: string;
  icon?: string;
}

export function Tabs<T extends string>({
  items,
  active,
  onChange,
  label,
}: {
  items: TabItem<T>[];
  active: T;
  onChange: (k: T) => void;
  label: string;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const ink = useRef<HTMLSpanElement>(null);
  const place = () => {
    const b = bar.current?.querySelector<HTMLElement>(".tab-btn.active");
    if (b && ink.current && b.offsetWidth)
      ink.current.style.transform = `translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth / 100})`;
  };
  useLayoutEffect(place);
  // more tabs than fit (Settings): the chosen one must not stay outside the row
  const reveal = () => {
    const row = bar.current;
    const b = row?.querySelector<HTMLElement>(".tab-btn.active");
    if (!row || !b) return;
    if (b.offsetLeft < row.scrollLeft || b.offsetLeft + b.offsetWidth > row.scrollLeft + row.clientWidth)
      row.scrollLeft = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
  };
  useLayoutEffect(reveal, [active]);
  useEffect(() => {
    if (!bar.current || !("ResizeObserver" in window)) return;
    const ro = new ResizeObserver(() => {
      place();
      reveal();
    });
    ro.observe(bar.current);
    return () => ro.disconnect();
  }, []);
  return (
    // the chosen tab has the focus, not the row (WAI-ARIA tabs pattern)
    // eslint-disable-next-line jsx-a11y/interactive-supports-focus
    <div
      ref={bar}
      className="tab-bar"
      role="tablist"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const i = items.findIndex((t) => t.key === active);
        const next = items[(i + (e.key === "ArrowRight" ? 1 : -1) + items.length) % items.length];
        if (!next) return;
        e.preventDefault();
        onChange(next.key);
        requestAnimationFrame(() => bar.current?.querySelector<HTMLElement>(".tab-btn.active")?.focus());
      }}
    >
      {items.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          id={`tab-${t.key}`}
          className={`tab-btn${t.key === active ? " active" : ""}`}
          aria-selected={t.key === active}
          tabIndex={t.key === active ? 0 : -1}
          onClick={() => t.key !== active && onChange(t.key)}
        >
          {t.icon ? <Icon name={t.icon} size={14} /> : null}
          <span>{t.label}</span>
        </button>
      ))}
      <span ref={ink} className="tab-ink" aria-hidden="true" />
    </div>
  );
}
