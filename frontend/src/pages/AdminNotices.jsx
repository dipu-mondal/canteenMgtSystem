import { useState } from 'react';
import { faAlignLeft, faBullhorn, faCalendarDays, faEye, faHeading, faTrash, faUserGroup, faUserPen } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import { Sheet } from '../components/StaffSheet';
import { Card, ErrorNote, Stat, Table } from '../components/ui';
import { api } from '../lib/api';
import { monthOfNow, shortDate } from '../lib/format';
import { NOTICE_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

const isPlatform = (notice) => notice.scope !== 'CANTEEN_INTERNAL';
const sentTo = (notice) => notice.recipient?.name ?? 'Everyone';
const BLANK = { recipient: '', title: '', body: '' };

/** A field's leading icon: it opens the field's hint sheet. */
function HintIcon({ hint, icon, onHint }) {
  const open = () => onHint(hint);
  return (
    <span
      className="field-icon"
      role="button"
      tabIndex={0}
      aria-label={`${NOTICE_HINTS[hint].title} help`}
      onClick={open}
      onKeyDown={activate(open)}
    >
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );
}

/** A row's icon button: read a notice, or remove one. */
function RowIcon({ label, icon, onPress }) {
  return (
    <span className="row-icon" role="button" tabIndex={0} aria-label={label} title={label} onClick={onPress} onKeyDown={activate(onPress)}>
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );
}

/**
 * The notice sheet's form: who the notice goes to (everyone, or one active member or the manager),
 * its title and its message. A blank title or message, or a field the server refuses, takes the red
 * mark instead of a printed message, and loses it as soon as it is changed.
 */
function NoticeForm({ draft, wrong, roster, busy, onChange, onHint, onSubmit }) {
  const set = (key) => (event) => onChange(key, event.target.value);
  return (
    <form className="bazar-name-form notice-form" onSubmit={onSubmit} noValidate>
      <div className="field">
        <div className="field-wrap">
          <HintIcon hint="recipient" icon={faUserGroup} onHint={onHint} />
          <select aria-label="Send to" title="Send to" aria-invalid={Boolean(wrong.recipient)} value={draft.recipient} onChange={set('recipient')}>
            <option value="">Everyone</option>
            {roster.map((user) => (
              <option key={user.id} value={user.id}>{user.role === 'MANAGER' ? `${user.name} (Manager)` : user.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <div className="field-wrap">
          <HintIcon hint="title" icon={faHeading} onHint={onHint} />
          <input type="text" aria-label="Title" title="Title" placeholder="Title" maxLength={160} aria-invalid={Boolean(wrong.title)} value={draft.title} onChange={set('title')} />
        </div>
      </div>
      <div className="field notice-span">
        <div className="field-wrap notice-message">
          <HintIcon hint="body" icon={faAlignLeft} onHint={onHint} />
          <textarea aria-label="Message" title="Message" placeholder="Message" rows={5} maxLength={5000} aria-invalid={Boolean(wrong.body)} value={draft.body} onChange={set('body')} />
        </div>
      </div>
      <button type="submit" className="members-add" disabled={busy}>Publish notice</button>
    </form>
  );
}

/**
 * Who a notice is from, who it went to, and its tag: a platform notice comes from the Super Admin to
 * every canteen or to this one; a canteen notice from whoever posted it to everyone or one person.
 */
function about(notice) {
  if (isPlatform(notice)) {
    return { from: 'Super Admin', to: notice.scope === 'PLATFORM_TARGETED' ? 'This canteen' : 'All canteens', tag: 'Platform' };
  }
  return { from: notice.posted_by ?? '—', to: sentTo(notice), tag: notice.recipient ? `To ${notice.recipient.name}` : 'Everyone' };
}

/**
 * A notice opened to be read, in the wide sheet: its tag, then who it is from, who it went to and
 * when, each in a small box with its icon, and the message in full in a soft panel of its own.
 */
function NoticeView({ notice, onClose }) {
  const { from, to, tag } = about(notice);
  const facts = [
    { label: 'From', value: from, icon: faUserPen },
    { label: 'Sent to', value: to, icon: faBullhorn },
    { label: 'Date', value: shortDate(notice.created_at), icon: faCalendarDays },
  ];
  return (
    <Sheet label="Read notice" title={notice.title} wide onClose={onClose}>
      <span className={`notice-view-tag ${isPlatform(notice) ? 'platform' : ''}`}>{tag}</span>
      <dl className="notice-view-facts">
        {facts.map((fact) => (
          <div key={fact.label}>
            <span className="notice-view-icon" aria-hidden="true"><FontAwesomeIcon icon={fact.icon} /></span>
            <dt>{fact.label}</dt>
            <dd title={fact.value}>{fact.value}</dd>
          </div>
        ))}
      </dl>
      <p className="notice-view-label">Message</p>
      <div className="notice-view-message">{notice.body}</div>
    </Sheet>
  );
}

/** A table of notices: Sl, the title, who it went to (canteen notices), the date, and its icons. */
function NoticeTable({ notices, canteen, empty, onRead, onRemove }) {
  const head = canteen ? ['Sl', 'Title', 'Sent to', 'Date', 'Action'] : ['Sl', 'Title', 'Date', 'Action'];
  return (
    <Table head={head} className="table-scroll notice-table">
      {notices.length === 0 ? (
        <tr>
          <td className="table-empty" colSpan={head.length}>{empty}</td>
        </tr>
      ) : (
        notices.map((notice, index) => (
          <tr key={notice.id}>
            <td>{index + 1}</td>
            <td>{notice.title}</td>
            {canteen && <td>{sentTo(notice)}</td>}
            <td>{shortDate(notice.created_at)}</td>
            <td className="row-actions">
              <RowIcon label={`Read ${notice.title}`} icon={faEye} onPress={() => onRead(notice)} />
              {canteen && <RowIcon label={`Remove ${notice.title}`} icon={faTrash} onPress={() => onRemove(notice)} />}
            </td>
          </tr>
        ))
      )}
    </Table>
  );
}

/**
 * The Org Admin's Notices: the Super Admin's notices, to read, beside the canteen's own notices.
 * A canteen notice goes to everyone in the canteen or to one person on its roster: the members'
 * boards show it to everyone, or to that person only. A section of its own, between the summary
 * and the tables, holds the full-width Publish Notice button that opens the notice sheet; each
 * notice opens to be read in full, and a canteen notice can be removed.
 */
export default function AdminNotices() {
  const action = useAction();
  const { data, error, reload } = useApi('/admin/notices');
  const { data: people } = useApi('/admin/users');
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState(BLANK);
  const [wrong, setWrong] = useState({});
  const [reading, setReading] = useState(null);
  const [help, setHelp] = useState(null);

  const notices = data?.notices ?? [];
  const platform = notices.filter(isPlatform);
  const canteen = notices.filter((notice) => !isPlatform(notice));
  const roster = (people?.users ?? [])
    .filter((user) => ['MEMBER', 'MANAGER'].includes(user.role) && user.status === 'ACTIVE')
    .sort((a, b) => a.name.localeCompare(b.name));
  const count = (list) => (data ? list.length : '—');

  // every notice sheet opens clean: to everyone, nothing written and no mark
  const openWriter = () => {
    setDraft(BLANK);
    setWrong({});
    setWriting(true);
  };

  const change = (key, value) => {
    setDraft((now) => ({ ...now, [key]: value }));
    setWrong((now) => ({ ...now, [key]: false }));
  };

  const publish = async (event) => {
    event.preventDefault();
    const title = draft.title.trim();
    const body = draft.body.trim();
    if (!title || !body) {
      setWrong({ title: !title, body: !body });
      return;
    }
    const payload = { title, body, recipient_user_id: draft.recipient ? Number(draft.recipient) : null };
    const result = await action.run('noticePublish', () => api('/admin/notices', { method: 'POST', body: payload }));
    if (!result.ok) {
      // the server names the field it refused: that field takes the mark
      const errors = result.failure?.payload?.errors ?? {};
      setWrong({ recipient: Boolean(errors.recipient_user_id), title: Boolean(errors.title), body: Boolean(errors.body) });
      return;
    }
    setWriting(false);
    await reload();
  };

  const remove = async (notice) => {
    const result = await action.run('noticeRemove', () => api(`/admin/notices/${notice.id}`, { method: 'DELETE' }));
    if (result.ok) await reload();
  };

  const last = canteen[0];

  return (
    <>
      <Card title="Notices summary" subtitle="What the platform and the canteen have posted.">
        <ErrorNote error={error} />
        <div className="stats member-stats">
          <Stat label="From the platform" value={count(platform)} tone="accent" />
          <Stat label="To everyone" value={count(canteen.filter((notice) => !notice.recipient))} />
          <Stat label="To one person" value={count(canteen.filter((notice) => notice.recipient))} />
          <Stat label="This month" value={count(canteen.filter((notice) => String(notice.created_at).slice(0, 7) === monthOfNow()))} />
          <div className="stat stat-last">
            <span className="stat-label">Last notice</span>
            <strong title={last?.title ?? ''}>{last?.title ?? '—'}</strong>
          </div>
        </div>
      </Card>

      <Card title="Write a notice" subtitle="To everyone in the canteen, or to one person.">
        <button type="button" className="members-add" onClick={openWriter}>Publish Notice</button>
      </Card>

      <div className="notice-pair">
        <Card title="Platform notices" subtitle="From the Super Admin.">
          <NoticeTable notices={platform} empty="No platform notices yet." onRead={setReading} />
        </Card>
        <Card title="Canteen notices" subtitle="To everyone, or to one person.">
          <NoticeTable notices={canteen} canteen empty="No canteen notices yet." onRead={setReading} onRemove={remove} />
        </Card>
      </div>

      {writing && (
        <Sheet label="Publish notice" title="Publish a notice" wide onClose={() => setWriting(false)}>
          <NoticeForm draft={draft} wrong={wrong} roster={roster} busy={action.busy} onChange={change} onHint={setHelp} onSubmit={publish} />
        </Sheet>
      )}

      {reading && <NoticeView notice={reading} onClose={() => setReading(null)} />}

      {help !== null && <AuthHintSheet sheet={NOTICE_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Notice" waiting="Saving the notice." />
    </>
  );
}
