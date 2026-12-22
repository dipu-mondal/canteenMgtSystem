import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { useAuth } from '../auth/AuthContext';
import { Card, ErrorNote, Field, Stat } from '../components/ui';
import { api } from '../lib/api';
import { money } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-18 / BR-20: platform overview, organization creation and cash settlement. */
export default function SuperAdminDashboard() {
  const { session } = useAuth();
  const { data, error, reload } = useApi('/dashboard');
  const [form, setForm] = useState({
    name: '',
    address: '',
    admin_login_id: '',
    admin_password: '',
  });
  const action = useAction();

  const stats = data?.stats ?? {};
  const revenue = stats.platform_revenue ?? 0;

  const create = async (event) => {
    event.preventDefault();
    const result = await action.run('orgCreate', () => api('/super-admin/canteens', { method: 'POST', body: form }));
    if (!result.ok) return;
    setForm({ name: '', address: '', admin_login_id: '', admin_password: '' });
    await reload();
  };

  return (
    <>
      <Card title="Platform overview" subtitle={`Signed in as ${session?.user?.name ?? 'super admin'}`}>
        <ErrorNote error={error} />
        <div className="stats">
          <Stat label="Organizations" value={stats.organizations ?? 0} />
          <Stat label="Active" value={stats.active ?? 0} />
          <Stat label="Revenue balance" value={money(revenue)} tone="accent" />
        </div>
      </Card>

      <Card title="Create an organization" subtitle="A new organization starts inside the one-year free window.">
        <form className="form" onSubmit={create}>
          <div className="grid two">
            <Field label="Organization name">
              <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
            </Field>
            <Field label="Address">
              <input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
            </Field>
          </div>
          <div className="grid two">
            <Field label="Org admin login id">
              <input value={form.admin_login_id} onChange={(event) => setForm({ ...form, admin_login_id: event.target.value })} required />
            </Field>
            <Field label="Temporary password">
              <input value={form.admin_password} onChange={(event) => setForm({ ...form, admin_password: event.target.value })} required />
            </Field>
          </div>
          <button type="submit" disabled={action.busy}>
            Create organization
          </button>
        </form>
      </Card>

      <ActionOverlays action={action} label="Organization" waiting="Creating the organization." />
    </>
  );
}
