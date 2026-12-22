import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { Card, ErrorNote, Field, Table, TemporaryCredentials } from '../components/ui';
import { api } from '../lib/api';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-02 / BR-25: register the manager and general members, hand over temp credentials. */
export default function Members() {
  const { data, error, reload } = useApi('/admin/users');
  const [form, setForm] = useState({ name: '', role: 'MEMBER', phone: '' });
  const [credentials, setCredentials] = useState(null);
  const action = useAction();

  const users = data?.users ?? [];

  const create = async (event) => {
    event.preventDefault();
    setCredentials(null);
    const result = await action.run('memberCreate', () => api('/admin/users', { method: 'POST', body: form }));
    if (!result.ok) return;
    setCredentials(result.value?.temporary_credentials ?? null);
    setForm({ name: '', role: 'MEMBER', phone: '' });
    await reload();
  };

  const setStatus = async (id, status) => {
    const result = await action.run('memberStatus', () => api(`/admin/users/${id}`, { method: 'PATCH', body: { status } }));
    if (result.ok) await reload();
  };

  return (
    <>
      <Card title="Members and roles" subtitle="Only one manager is designated per monthly session.">
        <ErrorNote error={error} />
        <Table head={['Name', 'Login id', 'Role', 'Status', 'On roster', 'Actions']} empty="No accounts yet.">
          {users.map((user) => (
            <tr key={user.id}>
              <td>{user.name}</td>
              <td className="mono">{user.login_id}</td>
              <td><span className="badge">{user.role}</span></td>
              <td>{user.must_change_credentials ? <span className="badge warning">temp credentials</span> : user.status}</td>
              <td>{user.session_membership ? (user.session_membership.is_active ? 'active' : 'left') : '—'}</td>
              <td>
                {user.role !== 'ORG_ADMIN' && (
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => setStatus(user.id, user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE')}
                  >
                    {user.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Add a manager or member">
        <form className="form" onSubmit={create}>
          <div className="grid three">
            <Field label="Full name">
              <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
            </Field>
            <Field label="Role">
              <select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
                <option value="MEMBER">Member</option>
                <option value="MANAGER">Manager</option>
              </select>
            </Field>
            <Field label="Phone">
              <input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
            </Field>
          </div>
          <button type="submit" disabled={action.busy}>
            Create account
          </button>
        </form>
        <TemporaryCredentials credentials={credentials} />
      </Card>

      <ActionOverlays action={action} label="Member account" waiting="Creating the account." />
    </>
  );
}
