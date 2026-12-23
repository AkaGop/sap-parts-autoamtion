/**
 * A button that opens a small box (Filters, Columns, More). It closes like every usual pop-up: a click anywhere else,
 * Escape (the focus goes back to the button), tabbing out of it, or an element inside marked with `data-close`.
 */
import { useEffect, useRef, type ReactNode } from "react";

export function Popover({
  className,
  buttonClass,
  button,
  label,
  children,
}: {
  className: string;
  buttonClass: string;
  button: ReactNode;
  /** name of the button when its text is not enough */
  label?: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (back = false) => {
      const d = root.current;
      if (!d?.open) return;
      d.open = false;
      if (back) d.querySelector("summary")?.focus();
    };
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", key);
    };
  }, []);
  return (
    // clicks of the buttons inside arrive here; a button also clicks with the keyboard
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <details
      ref={root}
      className={className}
      onToggle={(e) => {
        // a box that would end below the window is scrolled into view
        if (e.currentTarget.open) e.currentTarget.lastElementChild?.scrollIntoView?.({ block: "nearest" });
      }}
      onClick={(e) => {
        if (!root.current || !(e.target as Element).closest("[data-close]")) return;
        // focus first: a dialog opened by this click gives the focus back to the button of the box
        root.current.querySelector("summary")?.focus();
        root.current.open = false;
      }}
    >
      <summary className={buttonClass} aria-label={label}>
        {button}
      </summary>
      {children}
    </details>
  );
}
