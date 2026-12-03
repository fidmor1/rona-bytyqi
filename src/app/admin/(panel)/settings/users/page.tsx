import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, Field, Notice, PageHeader, StatusBadge, humanize, ui } from "@/components/admin/ui";
import { ActionButton, ActionForm } from "@/lib/admin/b-form";
import { fmtDate } from "@/lib/admin/b-format";
import { SettingsTabs } from "@/components/admin/settings/tabs";
import { addAdmin, changeRole, resetAdminPassword, setAdminActive } from "./actions";

export const metadata = { title: "Team" };

const ROLE_INFO: Record<string, string> = {
  super_admin: "Owner — everything, including settings, tax, payments set-up and the team",
  order_manager: "Orders, payments verification, customers, shipping, returns, discounts",
  product_manager: "Products, categories, stock, content",
  production_manager: "Production schedule, made-to-order jobs, stock",
};

export default async function UsersPage() {
  const session = await requireAdmin("settings");
  const db = await createClient();
  const { data } = await db.from("admin_users").select("*").order("created_at");
  const users = data ?? [];
  const activeSupers = users.filter((u) => u.role === "super_admin" && u.is_active).length;

  return (
    <div className="max-w-5xl">
      <PageHeader title="Settings" />
      <SettingsTabs active="users" />
      <div className="space-y-8">
        <Card title="Team members">
          <ul className="divide-y divide-line">
            {users.map((u) => {
              const self = u.user_id === session.userId;
              const lastOwner = u.role === "super_admin" && u.is_active && activeSupers <= 1;
              return (
                <li key={u.user_id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div>
                    <div className="font-medium">{u.full_name || u.email} {self && <span className="text-xs text-stone">(you)</span>}</div>
                    <div className="text-xs text-stone">{u.email} · added {fmtDate(u.created_at)}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusBadge status={u.is_active ? "active" : "inactive"} label={u.is_active ? "Active" : "No access"} />
                    {self || lastOwner ? (
                      <span className="text-sm">{humanize(u.role)}</span>
                    ) : (
                      <ActionForm action={changeRole} submitLabel="Change" submitClassName={ui.btnSecondary} className="flex items-center gap-2 [&>*]:mt-0!" confirm="Change this person's role?">
                        <input type="hidden" name="userId" value={u.user_id} />
                        <select name="role" defaultValue={u.role} className={ui.select} aria-label="Role">
                          {Object.keys(ROLE_INFO).map((r) => <option key={r} value={r}>{humanize(r)}</option>)}
                        </select>
                      </ActionForm>
                    )}
                    {!self && !lastOwner && (
                      <ActionButton
                        action={setAdminActive}
                        fields={{ userId: u.user_id, active: String(!u.is_active) }}
                        label={u.is_active ? "Remove access" : "Restore access"}
                        className={u.is_active ? ui.btnDanger : ui.btnSecondary}
                        confirm={u.is_active ? `Remove admin access for ${u.email}?` : undefined}
                      />
                    )}
                    {!self && u.is_active && (
                      <ActionForm action={resetAdminPassword} submitLabel="New password" submitClassName={ui.btnSecondary} className="[&>*]:mt-0!" confirm={`Set a new temporary password for ${u.email}? Their current password stops working.`}>
                        <input type="hidden" name="userId" value={u.user_id} />
                      </ActionForm>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs text-stone">The last active owner account and your own account cannot be removed or demoted.</p>
        </Card>

        <Card title="Add a team member">
          <ActionForm action={addAdmin} submitLabel="Add team member" resetOnSuccess>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Name"><input name="fullName" className={ui.input} /></Field>
              <Field label="E-mail"><input name="email" type="email" className={ui.input} /></Field>
              <Field label="Role">
                <select name="role" defaultValue="order_manager" className={ui.select}>
                  {Object.keys(ROLE_INFO).map((r) => <option key={r} value={r}>{humanize(r)}</option>)}
                </select>
              </Field>
            </div>
            <fieldset className="space-y-2 text-sm">
              <label className="flex items-start gap-2"><input type="radio" name="mode" value="password" defaultChecked className="mt-1" /> <span>Create with a temporary password <span className="block text-xs text-stone">Shown once on screen — send it to them privately (e.g. by phone).</span></span></label>
              <label className="flex items-start gap-2"><input type="radio" name="mode" value="invite" className="mt-1" /> <span>Send an invitation e-mail <span className="block text-xs text-stone">Only works once sign-in e-mails are configured for your Supabase project.</span></span></label>
            </fieldset>
          </ActionForm>
          <div className="mt-6">
            <Notice>
              <ul className="space-y-1">
                {Object.entries(ROLE_INFO).map(([r, d]) => <li key={r}><strong>{humanize(r)}</strong> — {d}</li>)}
              </ul>
            </Notice>
          </div>
        </Card>
      </div>
    </div>
  );
}
