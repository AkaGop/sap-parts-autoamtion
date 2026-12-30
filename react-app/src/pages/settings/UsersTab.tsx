/** Users list (M1.3): name, email, roles, active; add/edit dialog; first-time setup banner. */
import { useCallback, useState } from "react";
import { useApp } from "../../app/AppContext";
import type { Role, User } from "../../domain/types";
import { t } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import { saveUser, type UserInput } from "../../services/users-service";
import { Dialog, Field } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { LoadFailed, useFirstLoad } from "../../ui/useLoad";

export function UsersTab() {
  const { ds, can, access, refreshAccess } = useApp();
  const toast = useToast();
  const editable = can("users.manage");
  const [users, setUsers] = useState<User[] | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<User | "new" | null>(null);

  const reload = useCallback(async () => {
    const [u, r] = await Promise.all([ds.repo("users").all(), ds.repo("roles").all()]);
    u.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
    setUsers(u);
    setRoles(r.sort((a, b) => a.name.localeCompare(b.name)));
  }, [ds]);
  const { loadError, again } = useFirstLoad(reload);

  if (loadError) return <LoadFailed error={loadError} retry={again} />;
  if (!users) return <p className="hint">{t("common.loading")}</p>;
  const q = search.trim().toLowerCase();
  const shown = users.filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q));

  return (
    <>
      {access.firstTimeSetup ? (
        <div className="setup-banner" role="status">
          <strong>{t("users.firstSetupTitle")}</strong> {t("users.firstSetup")}
        </div>
      ) : null}
      <Panel
        title={t("users.title")}
        icon="user"
        actions={
          editable ? (
            <button type="button" className="btn-primary btn-sm" onClick={() => setEditing("new")}>
              <Icon name="plus" size={14} />
              {t("users.add")}
            </button>
          ) : null
        }
      >
        <p className="hint group-sub">{t("users.sub")}</p>
        <p className="hint">{t("users.rule")}</p>
        {!editable ? <p className="notice">{t("users.readOnly")}</p> : null}
        <div className="list-tools">
          <input
            type="search"
            className="profile-search"
            aria-label={t("users.search")}
            placeholder={t("users.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <span className="hint">{t("users.count", { count: shown.length, total: users.length })}</span>
        </div>
        <div className="table-wrap">
          <table className="grid">
            <thead>
              <tr>
                <th scope="col">{t("users.colName")}</th>
                <th scope="col">{t("users.colEmail")}</th>
                <th scope="col">{t("users.colRoles")}</th>
                <th scope="col">{t("users.colStatus")}</th>
                {editable ? <th scope="col" aria-label={t("common.edit")} /> : null}
              </tr>
            </thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id} data-user={u.email}>
                  <td>
                    <strong>{u.name}</strong>
                    {u.email.toLowerCase() === access.email.toLowerCase() ? (
                      <span className="chip neutral you-chip">{t("common.you")}</span>
                    ) : null}
                  </td>
                  <td className="mono">{u.email}</td>
                  <td>
                    {u.roles.length ? (
                      <span className="chip-row">
                        {u.roles.map((r) => (
                          <span key={r} className="chip info">
                            {r}
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span className="hint">{t("users.noRoles")}</span>
                    )}
                  </td>
                  <td>
                    <span className={`chip ${u.active ? "ok" : "neutral"}`}>
                      {u.active ? t("common.active") : t("common.inactive")}
                    </span>
                  </td>
                  {editable ? (
                    <td className="row-actions">
                      <button type="button" className="btn btn-sm" onClick={() => setEditing(u)}>
                        {t("common.edit")}
                        <span className="sr-only">{u.name}</span>
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      {editing ? (
        <UserDialog
          user={editing === "new" ? undefined : editing}
          roles={roles}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            const existing = editing === "new" ? undefined : editing;
            try {
              await saveUser(ds, input, existing);
            } catch (e) {
              if (e instanceof ConflictError) {
                await reload();
                return t("common.conflict");
              }
              if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
              throw e;
            }
            toast("success", t("users.saved", { name: input.name.trim() }));
            await reload();
            await refreshAccess();
          }}
        />
      ) : null}
    </>
  );
}

function UserDialog({
  user,
  roles,
  onClose,
  onSave,
}: {
  user?: User;
  roles: Role[];
  onClose: () => void;
  onSave: (u: UserInput) => Promise<string | void>;
}) {
  const [f, setF] = useState<UserInput>({
    name: user?.name ?? "",
    email: user?.email ?? "",
    roles: user?.roles ?? [],
    active: user?.active ?? true,
  });
  return (
    <Dialog
      title={user ? t("users.editTitle", { name: user.name }) : t("users.addTitle")}
      submitLabel={user ? t("common.saveShort") : t("common.add")}
      onClose={onClose}
      onSubmit={() => onSave(f)}
    >
      <Field label={t("users.name")} htmlFor="user-name">
        <input
          id="user-name"
          autoFocus
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
      </Field>
      <Field label={t("users.email")} hint={t("users.emailHint")} htmlFor="user-email">
        <input
          id="user-email"
          type="email"
          className="mono"
          value={f.email}
          onChange={(e) => setF({ ...f, email: e.target.value })}
        />
      </Field>
      <fieldset className="check-list plain-fieldset">
        <legend className="field-legend">{t("users.roles")}</legend>
        {roles.map((r) => (
          <label key={r.id} className="check">
            <input
              type="checkbox"
              checked={f.roles.includes(r.name)}
              onChange={(e) =>
                setF({
                  ...f,
                  roles: e.target.checked ? [...f.roles, r.name] : f.roles.filter((x) => x !== r.name),
                })
              }
            />
            {r.name}
          </label>
        ))}
      </fieldset>
      <label className="check user-active">
        <input
          type="checkbox"
          checked={f.active}
          onChange={(e) => setF({ ...f, active: e.target.checked })}
        />
        {t("users.active")}
      </label>
    </Dialog>
  );
}
