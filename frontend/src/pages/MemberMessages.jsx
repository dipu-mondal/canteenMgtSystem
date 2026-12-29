import { useState } from 'react';
import { faCircleCheck, faClock, faEye, faPaperPlane } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Link } from 'react-router-dom';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import { Sheet } from '../components/StaffSheet';
import { useAuth } from '../auth/AuthContext';
import { Card, ErrorNote, Stat, StatBody, Table } from '../components/ui';
import { api } from '../lib/api';
import { shortDate } from '../lib/format';
import { MESSAGE_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';
import { BLANK, MessageView, WriteForm } from './MemberNotices';
import './memberNotices.css';

const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/**
 * Message Manager: where a member writes to the manager and keeps track of what was sent. The
 * Write button opens the message sheet (a subject and the message); every message sent is a row
 * of the table — its subject, when it went, whether the manager has answered — and opens the
 * thread: what the member wrote, then the manager's answer, which also comes as a notice to this
 * member only. The manager answers in the Message Box and has nothing to send here.
 */
export default function MemberMessages() {
  const { session } = useAuth();
  const isManager = session?.user?.role === 'MANAGER';
  const action = useAction();
  // only once the session says who this is: the manager has no messages of their own to fetch
  const { data, error, reload } = useApi(session && !isManager ? '/member/messages' : null);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState(BLANK);
  const [wrong, setWrong] = useState({});
  const [help, setHelp] = useState(null);
  const [opened, setOpened] = useState(null);

  if (isManager) {
    return (
      <Card title="Message Manager" subtitle="Members write to you here.">
        <p className="muted">
          You are the manager: the members&apos; messages come to your <Link to="/manager/messages">Message Box</Link>, where you answer them.
        </p>
      </Card>
    );
  }

  const messages = data?.messages ?? [];
  const answered = messages.filter((message) => message.reply).length;
  const count = (value) => (data ? value : '—');

  const openWriter = () => {
    setDraft(BLANK);
    setWrong({});
    setWriting(true);
  };

  const change = (key, value) => {
    setDraft((now) => ({ ...now, [key]: value }));
    setWrong((now) => ({ ...now, [key]: false }));
  };

  const send = async (event) => {
    event.preventDefault();
    const subject = draft.subject.trim();
    const body = draft.body.trim();
    if (!subject || !body) {
      setWrong({ subject: !subject, body: !body });
      return;
    }
    const result = await action.run('messageSend', () => api('/member/messages', { method: 'POST', body: { subject, body } }));
    if (!result.ok) {
      const errors = result.failure?.payload?.errors ?? {};
      setWrong({ subject: Boolean(errors.subject), body: Boolean(errors.body) });
      return;
    }
    setWriting(false);
    await reload();
  };

  return (
    <>
      <Card title="Message Manager summary" subtitle="What you have written to the manager, and what has been answered.">
        <ErrorNote error={error} />
        <div className="stats member-stats">
          <Stat label="Messages sent" value={count(messages.length)} tone="accent" />
          <Stat label="Answered" value={count(answered)} />
          <Stat label="Waiting" value={count(messages.length - answered)} />
          <Stat label="Last sent" value={messages[0] ? shortDate(messages[0].created_at) : '—'} />
          <div className="stat stat-last">
            <StatBody label="Last subject" title={messages[0]?.subject ?? ''}>{messages[0]?.subject ?? '—'}</StatBody>
          </div>
        </div>
      </Card>

      <Card title="Write to the manager" subtitle="Only the manager reads it; the answer comes back as a notice to you only.">
        <button type="button" className="members-add" onClick={openWriter}>
          <FontAwesomeIcon icon={faPaperPlane} aria-hidden="true" />&nbsp; Write to Manager
        </button>
      </Card>

      <Card title="My messages" subtitle="Newest first. The eye opens the message and the manager's answer.">
        <Table head={['Sl', 'Subject', 'Sent on', 'Status', 'Action']} search="Search messages" empty={data ? 'No messages yet. Use Write to Manager to send your first one.' : 'Loading messages.'} className="table-scroll">
          {messages.map((message, index) => (
            <tr key={message.id}>
              <td>{index + 1}</td>
              <td title={message.subject}>{message.subject}</td>
              <td>{shortDate(message.created_at)}</td>
              <td>
                <span className={`mn-status ${message.reply ? 'is-answered' : 'is-waiting'}`}>
                  <FontAwesomeIcon icon={message.reply ? faCircleCheck : faClock} aria-hidden="true" /> {message.reply ? 'Answered' : 'Waiting'}
                </span>
              </td>
              <td className="row-actions">
                <span className="row-icon" role="button" tabIndex={0} aria-label={`Open ${message.subject}`} title={`Open ${message.subject}`} onClick={() => setOpened(message)} onKeyDown={activate(() => setOpened(message))}>
                  <FontAwesomeIcon icon={faEye} aria-hidden="true" />
                </span>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {opened && <MessageView message={opened} onClose={() => setOpened(null)} />}

      {writing && (
        <Sheet label="Write to manager" title="Write to the manager" wide onClose={() => setWriting(false)}>
          <WriteForm draft={draft} wrong={wrong} busy={action.busy} onChange={change} onHint={setHelp} onSubmit={send} />
        </Sheet>
      )}

      {help !== null && <AuthHintSheet sheet={MESSAGE_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Message" waiting="Sending your message." />
    </>
  );
}
