import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { useAuth } from '../auth/AuthContext';
import { Card, ErrorNote, Field, Table } from '../components/ui';
import { api } from '../lib/api';
import { shortDate } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/**
 * BR-21 / BR-22: the super admin publishes platform pop-ups, the org admin organization ones.
 * Platform pop-ups always queue ahead of the organization ones in the overlay.
 */
export default function Advertisements({ scope }) {
  const { refresh } = useAuth();
  const base = scope === 'PLATFORM' ? '/super-admin/advertisements' : '/admin/advertisements';
  const { data, error, reload } = useApi(base);
  const [form, setForm] = useState({ title: '', body: '', image_url: '', target_url: '', priority: 0 });
  const action = useAction();

  const ads = data?.advertisements ?? [];

  const create = async (event) => {
    event.preventDefault();
    const result = await action.run('adPublish', () =>
      api(base, {
        method: 'POST',
        body: { ...form, priority: Number(form.priority) },
      }),
    );
    if (!result.ok) return;
    setForm({ title: '', body: '', image_url: '', target_url: '', priority: 0 });
    await reload();
    await refresh();
  };

  const toggle = async (ad) => {
    const result = await action.run('adToggle', () =>
      api(`${base}/${ad.id}`, { method: 'PATCH', body: { is_active: !ad.is_active } }),
    );
    if (!result.ok) return;
    await reload();
    await refresh();
  };

  const remove = async (ad) => {
    const result = await action.run('adRemove', () => api(`${base}/${ad.id}`, { method: 'DELETE' }));
    if (!result.ok) return;
    await reload();
    await refresh();
  };

  return (
    <>
      <Card
        title={scope === 'PLATFORM' ? 'Platform pop-ups' : 'Organization pop-ups'}
        subtitle={
          scope === 'PLATFORM'
            ? 'Delivered to every signed-in user before any organization pop-up.'
            : 'Delivered to the members of this organization only, after the platform pop-ups.'
        }
      >
        <ErrorNote error={error} />
        <Table head={['Title', 'Priority', 'Live window', 'Active', 'Actions']} search="Search pop-ups" empty="No pop-up yet.">
          {ads.map((ad) => (
            <tr key={ad.id}>
              <td>{ad.title}</td>
              <td>{ad.priority}</td>
              <td className="small">
                {shortDate(ad.starts_at)} → {shortDate(ad.ends_at)}
              </td>
              <td>
                <span className={`badge ${ad.is_active ? 'ok' : ''}`}>{ad.is_active ? 'active' : 'paused'}</span>
              </td>
              <td className="row">
                <button type="button" className="ghost" onClick={() => toggle(ad)}>
                  {ad.is_active ? 'Pause' : 'Activate'}
                </button>
                <button type="button" className="ghost danger" onClick={() => remove(ad)}>
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Publish a pop-up">
        <form className="form" onSubmit={create}>
          <div className="grid two">
            <Field label="Title">
              <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
            </Field>
            <Field label="Priority (higher shows first in its tier)">
              <input type="number" value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} />
            </Field>
          </div>
          <Field label="Short text">
            <input value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} />
          </Field>
          <div className="grid two">
            <Field label="Image URL">
              <input value={form.image_url} onChange={(event) => setForm({ ...form, image_url: event.target.value })} />
            </Field>
            <Field label="Target URL">
              <input value={form.target_url} onChange={(event) => setForm({ ...form, target_url: event.target.value })} />
            </Field>
          </div>
          <button type="submit" disabled={action.busy}>
            Publish pop-up
          </button>
        </form>
      </Card>

      <ActionOverlays action={action} label="Pop-up" waiting="Publishing the pop-up." />
    </>
  );
}
