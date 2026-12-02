/** Building blocks with ABF markup and class names, so abf.css styles them like ABF Tracker. */
import type { ReactNode } from "react";
import { Icon } from "./Icon";

export function Panel({
  title,
  icon,
  actions,
  children,
  className,
}: {
  title?: string;
  icon?: string;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={className ? `panel ${className}` : "panel"} aria-label={title}>
      {title || actions ? (
        <div className="panel-head">
          {icon ? (
            <span className="panel-icon">
              <Icon name={icon} size={16} />
            </span>
          ) : null}
          {title ? <h2 className="panel-title">{title}</h2> : null}
          <span className="panel-led" />
          {actions ? <div className="panel-actions">{actions}</div> : null}
        </div>
      ) : null}
      <div className="panel-body">{children}</div>
    </section>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub ? <div className="page-sub">{sub}</div> : null}
      </div>
      <div className="spacer" />
      {children}
    </div>
  );
}

export function Empty({
  icon = "inbox",
  title,
  text,
  action,
}: {
  icon?: string;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon name={icon} size={40} />
      <h2>{title}</h2>
      {text ? <p>{text}</p> : null}
      {action}
    </div>
  );
}
