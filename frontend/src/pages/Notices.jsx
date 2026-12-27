import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import NoticeBoard from '../components/NoticeBoard';
import { useAuth } from '../auth/AuthContext';
import { Card, ErrorNote, Field } from '../components/ui';
import { api } from '../lib/api';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-13 / BR-18: platform-wide, targeted and canteen-internal notices on one board. */
export default function Notices({ kind }) {
  const { session } = useAuth();
  const { data, error, reload } = useApi('/notices');
  const [form, setForm] = useState({ title: '', body: '' });
  const action = useAction();

  const notices = data?.notices ?? [];

  const endpoint = () => {
    if (kind === 'platform') return '/super-admin/notices';
    if (session?.role === 'MANAGER') return '/manager/notices';
    return '/admin/notices';
  };

  const publish = async (event) => {
    event.preventDefault();
    const result = await action.run('noticePublish', () => api(endpoint(), { method: 'POST', body: form }));
    if (!result.ok) return;
    setForm({ title: '', body: '' });
    await reload();
  };

  return (
    <>
      <Card
        title="Notice board"
        subtitle={
          kind === 'platform'
            ? 'Platform-wide notices reach every organization; targeted ones reach a single organization.'
            : 'Internal notices stay inside this organization.'
        }
      >
        <ErrorNote error={error} />
        <NoticeBoard notices={notices} />
      </Card>

      {session?.role !== 'MEMBER' && (
        <Card title="Write a notice">
          <form className="form" onSubmit={publish}>
            <Field label="Title">
              <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
            </Field>
            <Field label="Message">
              <textarea rows={3} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} required />
            </Field>
            <button type="submit" disabled={action.busy}>
              Publish notice
            </button>
          </form>
        </Card>
      )}

      <ActionOverlays action={action} label="Notice" waiting="Publishing the notice." />
    </>
  );
}
