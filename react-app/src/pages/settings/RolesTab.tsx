/** Rights matrix (M1.3): rows = rights by area, columns = roles. Save changes many roles at once. */
import { useCallback, useEffect, useState } from "react";
import { useConfirm } from "../../ui/Confirm";
import { useApp } from "../../app/AppContext";
import { PERMISSION_AREAS, permissionLabel, usersWithRole } from "../../domain/access-rules";
import { ALL_PERMISSIONS, isAdminRole } from "../../domain/permissions";
import type { Role, User } from "../../domain/types";
import { t, type TextKey } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import { createRole, deleteRole, renameRole, saveRolePermissions } from "../../services/users-service";
import { Dialog, Field } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { SaveBar } from "../../ui/SaveBar";
import { useToast } from "../../ui/Toasts";

const errText = (e: unknown) =>
  e instanceof ValidationError
    ? e.issues.map((i) => i.message).join(" ")
    : e instanceof Error
      ? e.message
      : String(e);

export function RolesTab() {
  const { ds, can, refreshAccess } = useApp();
  const toast = useToast();
  const editable = can("users.manage");
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [draft, setDraft] = useState<Record<string, Set<string>>>({});
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<{ kind: "add" } | { kind: "edit"; role: Role } | null>(null);

  const reload = useCallback(async () => {
    const [r, u] = await Promise.all([ds.repo("roles").all(), ds.repo("users").all()]);
    r.sort((a, b) => b.permissions.length - a.permissions.length || a.name.localeCompare(b.name));
    setRoles(r);
    setUsers(u);
    setDraft(
      Object.fromEntries(
        r.map((x) => [x.id, new Set<string>(isAdminRole(x.name) ? ALL_PERMISSIONS : x.permissions)]),
      ),
    );
  }, [ds]);
  useEffect(() => {
    void reload();
  }, [reload]);

  if (!roles) return <p className="hint">{t("common.loading")}</p>;

  const changed = roles.filter((r) => {
    const d = draft[r.id];
    return (
      d && !isAdminRole(r.name) && (d.size !== r.permissions.length || r.permissions.some((p) => !d.has(p)))
    );
  });

  async function save() {
    setBusy(true);
    try {
      const order = PERMISSION_AREAS.flatMap((a) => a.keys) as string[];
      await saveRolePermissions(
        ds,
        changed.map((role) => ({ role, permissions: order.filter((p) => draft[role.id]!.has(p)) })),
      );
      toast("success", t("roles.saved", { count: changed.length }));
      await reload();
      await refreshAccess();
    } catch (e) {
      toast(
        e instanceof ConflictError ? "warning" : "error",
        e instanceof ConflictError ? t("common.conflict") : errText(e),
      );
      if (e instanceof ConflictError) await reload();
    } finally {
      setBusy(false);
    }
  }

  const toggle = (role: Role, p: string, on: boolean) =>
    setDraft((d) => {
      const s = new Set(d[role.id]);
      if (on) s.add(p);
      else s.delete(p);
      return { ...d, [role.id]: s };
    });

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (changed.length && !busy) void save();
        }}
      >
        <Panel
          title={t("roles.title")}
          icon="lock"
          actions={
            editable ? (
              <button type="button" className="btn-primary btn-sm" onClick={() => setDialog({ kind: "add" })}>
                <Icon name="plus" size={14} />
                {t("roles.add")}
              </button>
            ) : null
          }
        >
          <p className="hint group-sub">{t("roles.sub")}</p>
          {!editable ? <p className="notice">{t("users.readOnly")}</p> : null}
          <div className="table-wrap">
            <table className="grid rights-grid">
              <thead>
                <tr>
                  <th scope="col">{t("roles.right")}</th>
                  {roles.map((r) => (
                    <th scope="col" key={r.id} className="role-col">
                      <span className="role-name">{r.name}</span>
                      <span className="hint">
                        {t("roles.users", { count: usersWithRole(users, r.name).length })}
                      </span>
                      {isAdminRole(r.name) ? (
                        <span className="hint">{t("roles.adminAll")}</span>
                      ) : editable ? (
                        <button
                          type="button"
                          className="btn-ghost btn-sm"
                          aria-label={`${t("common.edit")} ${r.name}`}
                          onClick={() => setDialog({ kind: "edit", role: r })}
                        >
                          <Icon name="edit" size={13} />
                        </button>
                      ) : null}
                    </th>
                  ))}
                </tr>
              </thead>
              {PERMISSION_AREAS.map((area) => (
                <tbody key={area.id}>
                  <tr className="area-row">
                    <th scope="rowgroup" colSpan={roles.length + 1}>
                      {t(`roles.area.${area.id}` as TextKey)}
                    </th>
                  </tr>
                  {area.keys.map((p) => (
                    <tr key={p} data-right={p}>
                      <th scope="row" className="right-name">
                        {permissionLabel(p)}
                        <span className="mono hint">{p}</span>
                      </th>
                      {roles.map((r) => {
                        const on = draft[r.id]?.has(p) ?? false;
                        const fixed = isAdminRole(r.name);
                        const was = fixed || r.permissions.includes(p);
                        return (
                          <td key={r.id} className={`cell-check${on !== was ? " cell-changed" : ""}`}>
                            <label className="check">
                              <input
                                type="checkbox"
                                checked={on}
                                disabled={!editable || busy || fixed}
                                aria-label={t("roles.cell", { right: permissionLabel(p), role: r.name })}
                                onChange={(e) => toggle(r, p, e.target.checked)}
                              />
                            </label>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          <p className="hint">{t("roles.fieldRights")}</p>
        </Panel>
        {editable ? (
          <SaveBar
            count={changed.length}
            busy={busy}
            canSave={changed.length > 0 && !busy}
            onDiscard={() => void reload()}
          />
        ) : null}
      </form>
      {dialog?.kind === "add" ? (
        <AddRoleDialog
          roles={roles}
          onClose={() => setDialog(null)}
          onSave={async (name, copy) => {
            await createRole(ds, name, copy);
            toast("success", t("roles.added", { name: name.trim() }));
            await reload();
          }}
        />
      ) : null}
      {dialog?.kind === "edit" ? (
        <EditRoleDialog
          role={dialog.role}
          onClose={() => setDialog(null)}
          onRename={async (name) => {
            await renameRole(ds, dialog.role, name);
            toast("success", t("roles.renamed", { name: name.trim() }));
            await reload();
            await refreshAccess();
          }}
          onDelete={async () => {
            await deleteRole(ds, dialog.role);
            toast("success", t("roles.deleted", { name: dialog.role.name }));
            await reload();
          }}
        />
      ) : null}
    </>
  );
}

function AddRoleDialog({
  roles,
  onClose,
  onSave,
}: {
  roles: Role[];
  onClose: () => void;
  onSave: (name: string, copy?: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [copy, setCopy] = useState("");
  return (
    <Dialog
      title={t("roles.addTitle")}
      submitLabel={t("common.add")}
      onClose={onClose}
      onSubmit={async () => {
        try {
          await onSave(name, copy || undefined);
        } catch (e) {
          return errText(e);
        }
      }}
    >
      <Field label={t("roles.name")} htmlFor="role-name">
        <input id="role-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t("roles.copyFrom")} htmlFor="role-copy">
        <select id="role-copy" value={copy} onChange={(e) => setCopy(e.target.value)}>
          <option value="">{t("roles.copyNone")}</option>
          {roles.map((r) => (
            <option key={r.id} value={r.name}>
              {r.name}
            </option>
          ))}
        </select>
      </Field>
    </Dialog>
  );
}

function EditRoleDialog({
  role,
  onClose,
  onRename,
  onDelete,
}: {
  role: Role;
  onClose: () => void;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [name, setName] = useState(role.name);
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      title={t("roles.editTitle", { name: role.name })}
      onClose={onClose}
      onSubmit={async () => {
        if (name.trim() === role.name) return;
        try {
          await onRename(name);
        } catch (e) {
          return errText(e);
        }
      }}
    >
      <Field label={t("roles.name")} hint={t("roles.renameHint")} htmlFor="role-rename">
        <input id="role-rename" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <button
        type="button"
        className="btn-ghost danger-text"
        onClick={async () => {
          const msg = t("roles.deleteConfirm", { name: role.name });
          if (!(await confirm({ message: msg, action: t("common.delete"), danger: true }))) return;
          try {
            await onDelete();
            onClose();
          } catch (e) {
            setError(errText(e));
          }
        }}
      >
        <Icon name="trash" size={14} />
        {t("roles.deleteRole")}
      </button>
      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}
    </Dialog>
  );
}
