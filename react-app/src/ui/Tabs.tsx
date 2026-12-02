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
  useEffect(() => {
    if (!bar.current || !("ResizeObserver" in window)) return;
    const ro = new ResizeObserver(place);
    ro.observe(bar.current);
    return () => ro.disconnect();
  }, []);
  return (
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
