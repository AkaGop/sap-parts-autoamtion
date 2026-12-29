/** One run on SAP Monitor = one text file: its figures, its buttons and, when open, its parts. */
import { useApp } from "../../app/AppContext";
import {
  MONITOR_OUTCOMES,
  robotSilent,
  type MonitorOutcome,
  type RunSummary,
} from "../../domain/sap-monitor";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { Icon } from "../../ui/Icon";
import { RunTable } from "./RunTable";

type Part = RecordOf<"parts">;

/** ISO -> "2026-12-15 09:30" in local time */
export function when(iso: string): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return t("common.dash");
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const ROBOT_CHIP: Record<string, string> = {
  waiting: "neutral",
  running: "info",
  done: "ok",
  failed: "critical",
};

const CHIP: Record<MonitorOutcome, string> = {
  created: "ok",
  duplicate: "warning",
  failed: "critical",
  waiting: "neutral",
};

export function RunPanel({
  run: r,
  parts,
  open,
  busy,
  robotOn,
  onToggle,
  onNewFile,
  onDownload,
  onRobotStart,
  onRobotCancel,
  onArchive,
  onSimulate,
  onEnter,
  onNotCreated,
}: {
  run: RunSummary;
  parts: ReadonlyMap<string, Part>;
  open: boolean;
  busy: boolean;
  /** setting workflow.robot: the robot is set up, and works in the SAP system of this run */
  robotOn: boolean;
  onToggle: () => void;
  /** a new text file for the parts SAP refused */
  onNewFile: (partIds: string[]) => void;
  /** the text file of the run again */
  onDownload: () => void;
  /** hand the run to the SAP robot, or take it back while it waits */
  onRobotStart: () => void;
  onRobotCancel: () => void;
  /** training only: play SAP */
  onSimulate?: () => void;
  /** archive the run or bring it back */
  onArchive: () => void;
  onEnter: (p: Part) => void;
  onNotCreated: (p: Part) => void;
}) {
  const { can } = useApp();
  const title = t("monitor.run", { at: when(r.at), system: r.system, parts: r.parts });
  // not changed since: a part opened for changes gets its file from its own page
  const again = r.rows
    .filter((x) => x.last && x.outcome === "failed" && parts.get(x.part_id)?.status === "ready_for_sap")
    .map((x) => x.part_id);
  const reason = r.info?.stopped === "?" ? t("monitor.stoppedUnknown") : (r.info?.stopped ?? "");
  const robot = r.robot;
  const robotWorking = robot?.state === "waiting" || robot?.state === "running";
  const silent = !!robot && robotSilent(robot, r.parts, new Date());
  const robotAt = robot?.state === "running" ? robot.started : (robot?.finished ?? "");
  const canStart = robotOn && can("sap.create") && !r.archived && r.waiting > 0 && !robotWorking;
  return (
    <section
      className={`panel monitor-run${open ? "" : " closed"}`}
      aria-label={title}
      data-testid="monitor-run"
    >
      <div className="monitor-run-head">
        <h2>
          <button
            type="button"
            className="monitor-run-toggle"
            aria-expanded={open}
            title={t("monitor.toggle")}
            onClick={onToggle}
          >
            <span className="monitor-turn">
              <Icon name="chevron_right" size={14} />
            </span>
            {title}
          </button>
        </h2>
        {MONITOR_OUTCOMES.filter((o) => r[o]).map((o) => (
          <span key={o} className={`chip ${CHIP[o]}`} data-testid={`run-${o}`}>
            {t(`monitor.n.${o}`, { count: r[o] })}
          </span>
        ))}
        {r.toCheck ? (
          <span className="chip warning" data-testid="run-toCheck">
            {t("monitor.n.toCheck", { count: r.toCheck })}
          </span>
        ) : null}
        {robot ? (
          <span
            className={`chip ${silent ? "warning" : (ROBOT_CHIP[robot.state] ?? "neutral")}`}
            data-testid="run-robot"
          >
            {t(`monitor.robot.${robot.state}`, { at: robotAt ? when(robotAt) : "" })}
          </span>
        ) : null}
        {r.seconds ? (
          <span className="hint">
            {t("monitor.minutes", { minutes: Math.max(0.1, r.seconds / 60).toFixed(1) })}
          </span>
        ) : null}
        <div className="btn-row">
          {again.length && can("sap.create") ? (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              data-testid="new-text-file"
              onClick={() => onNewFile(again)}
            >
              <Icon name="download" size={14} />
              {t("monitor.newFile", { count: again.length })}
            </button>
          ) : null}
          {onSimulate && r.waiting > 0 && !r.archived ? (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy}
              data-testid="simulate"
              onClick={() => onSimulate()}
            >
              <Icon name="activity" size={14} />
              {t("training.simulate")}
            </button>
          ) : null}
          {canStart ? (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy}
              title={t("monitor.robotStartHint")}
              data-testid="robot-start"
              onClick={() => onRobotStart()}
            >
              <Icon name="activity" size={14} />
              {t(robot ? "monitor.robotAgain" : "monitor.robotStart")}
            </button>
          ) : null}
          {(robot?.state === "waiting" || silent) && can("sap.create") ? (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              data-testid="robot-cancel"
              onClick={() => onRobotCancel()}
            >
              <Icon name="close" size={14} />
              {t(robot?.state === "running" ? "monitor.robotGiveUp" : "monitor.robotCancel")}
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            title={`${t("monitor.fileAgain")}: ${r.file}`}
            onClick={() => onDownload()}
          >
            <Icon name="download" size={14} />
            {t("monitor.file")}
          </button>
          {can("sap.import_results") && !robotWorking ? (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onArchive()}>
              <Icon name="archive" size={14} />
              {t(r.archived ? "monitor.restore" : "monitor.archive")}
            </button>
          ) : null}
        </div>
      </div>
      {open ? (
        <div className="panel-body">
          {silent ? (
            <p className="monitor-stopped" role="note" data-testid="robot-silent">
              {t("monitor.robotSilent")}
            </p>
          ) : robot?.state === "waiting" ? (
            <p className="hint" role="note">
              {t("monitor.robotWaitingHint")}
            </p>
          ) : null}
          {robot?.state === "failed" && r.waiting > 0 ? (
            <p className="monitor-stopped" role="note" data-testid="robot-failed">
              {robot.message
                ? t("monitor.robotFailed", { message: robot.message })
                : t("monitor.robotFailedUnknown")}
            </p>
          ) : null}
          {reason ? (
            <p className="monitor-stopped" role="note">
              {r.info?.stoppedAt
                ? t("monitor.stoppedAt", { part: r.info.stoppedAt, reason })
                : t("monitor.stopped", { reason })}
            </p>
          ) : null}
          <RunTable rows={r.rows} info={r.info} parts={parts} onEnter={onEnter} onNotCreated={onNotCreated} />
        </div>
      ) : null}
    </section>
  );
}
