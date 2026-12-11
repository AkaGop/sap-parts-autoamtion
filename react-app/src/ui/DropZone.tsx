/** A box to drop files on, with a "Choose" button (file input) - used for quotes and SAP results files. */
import { useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

export function DropZone({
  id,
  testId,
  title,
  hint,
  chooseLabel,
  accept,
  multiple,
  busy,
  onFiles,
}: {
  /** id of the file input (tests and the label use it) */
  id: string;
  testId: string;
  title: ReactNode;
  hint?: ReactNode;
  chooseLabel: string;
  accept: string;
  multiple?: boolean;
  busy?: boolean;
  onFiles: (files: File[]) => void | Promise<void>;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  /** Files that arrive while the previous ones are still being read wait here instead of being dropped. */
  const queue = useRef<File[][]>([]);
  const working = useRef(false);
  const take = async (files: File[]) => {
    if (!files.length) return;
    if (input.current) input.current.value = "";
    queue.current.push(multiple ? files : files.slice(0, 1));
    if (working.current) return;
    working.current = true;
    try {
      for (let next = queue.current.shift(); next; next = queue.current.shift()) await onFiles(next);
    } finally {
      working.current = false;
    }
  };
  return (
    <div
      className={`drop-zone${over ? " over" : ""}`}
      data-testid={testId}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void take(Array.from(e.dataTransfer.files));
      }}
    >
      <Icon name="download" size={28} />
      <div>
        <strong>{title}</strong>
        {hint ? <p className="hint">{hint}</p> : null}
      </div>
      <label className="btn btn-primary" htmlFor={id} aria-disabled={busy ? true : undefined}>
        <Icon name="plus" size={14} />
        {chooseLabel}
      </label>
      <input
        ref={input}
        id={id}
        className="sr-only"
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={busy}
        onChange={(e) => void take(Array.from(e.target.files ?? []))}
      />
    </div>
  );
}
