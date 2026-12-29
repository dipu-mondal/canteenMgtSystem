import { useState } from 'react';
import {
  faAlignLeft,
  faCalendarDays,
  faCircleCheck,
  faClock,
  faEnvelopeOpen,
  faHeading,
  faInbox,
  faPaperPlane,
  faUser,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import { Sheet } from '../components/StaffSheet';
import { Card, ErrorNote, Stat } from '../components/ui';
import { api } from '../lib/api';
import { shortDate } from '../lib/format';
import { REPLY_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';
import './memberNotices.css';
import './messageBox.css';

const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

const DAY = 24 * 60 * 60 * 1000;

/** "Today", "Yesterday", "3 days ago", then the plain date. */
function when(value) {
  if (!value) return '—';
  const then = new Date(value);
  const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(then)) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return shortDate(value);
}

const isUnread = (message) => !message.read_at;
const isAnswered = (message) => Boolean(message.reply);
const senderName = (message) => message.sender?.name ?? 'A member';

const FILTERS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'unread', label: 'Unread', test: isUnread },
  { key: 'waiting', label: 'Waiting', test: (m) => !isAnswered(m) },
  { key: 'answered', label: 'Answered', test: isAnswered },
];

/** The member's photo in a circle, or the first letter of the name while there is none. */
function Avatar({ sender }) {
  const name = sender?.name ?? '?';
  return (
    <span className="mb-avatar" aria-hidden="true">
      {sender?.photo ? <img src={sender.photo} alt="" /> : name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** One message in the box: who wrote it, the subject, a line or two, when, and where it stands. */
function MessageItem({ message, onOpen }) {
  const open = () => onOpen(message);
  const classes = ['mb-item', isUnread(message) ? 'is-unread' : '', isAnswered(message) ? 'is-answered' : 'is-waiting'];
  return (
    <li className={classes.join(' ')} role="button" tabIndex={0} aria-label={`Open ${message.subject} from ${senderName(message)}`} onClick={open} onKeyDown={activate(open)}>
      <Avatar sender={message.sender} />
      <div className="mb-item-main">
        <div className="mb-item-top">
          <span className="mb-sender">{senderName(message)}</span>
          {isUnread(message) && <span className="mn-new">New</span>}
          <time dateTime={message.created_at}>{when(message.created_at)}</time>
        </div>
        <strong className="mb-subject">{message.subject}</strong>
        <p>{message.body}</p>
      </div>
      <span className="mb-state">
        <FontAwesomeIcon icon={isAnswered(message) ? faCircleCheck : faClock} aria-hidden="true" />
        {isAnswered(message) ? 'Answered' : 'Waiting'}
      </span>
    </li>
  );
}

/** A field's leading icon: it opens the field's hint sheet. */
function HintIcon({ hint, icon, onHint }) {
  const open = () => onHint(hint);
  return (
    <span className="field-icon" role="button" tabIndex={0} aria-label={`${REPLY_HINTS[hint].title} help`} onClick={open} onKeyDown={activate(open)}>
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );
}

/** The answer's form: a title and the message, then Send Reply across the row. */
function ReplyForm({ draft, wrong, busy, onChange, onHint, onSubmit }) {
  const set = (key) => (event) => onChange(key, event.target.value);
  return (
    <form className="bazar-name-form notice-form mn-write-form" onSubmit={onSubmit} noValidate>
      <div className="field notice-span">
        <div className="field-wrap">
          <HintIcon hint="title" icon={faHeading} onHint={onHint} />
          <input type="text" aria-label="Reply title" title="Reply title" placeholder="Reply title" maxLength={160} aria-invalid={Boolean(wrong.title)} value={draft.title} onChange={set('title')} />
        </div>
      </div>
      <div className="field notice-span">
        <div className="field-wrap notice-message">
          <HintIcon hint="body" icon={faAlignLeft} onHint={onHint} />
          <textarea aria-label="Your reply" title="Your reply" placeholder="Your reply" rows={5} maxLength={5000} aria-invalid={Boolean(wrong.body)} value={draft.body} onChange={set('body')} />
        </div>
      </div>
      <button type="submit" className="members-add" disabled={busy}>
        <FontAwesomeIcon icon={faPaperPlane} aria-hidden="true" />&nbsp; Send Reply
      </button>
    </form>
  );
}

/**
 * A message opened: who wrote it, when and where it stands, then the message itself. An answered
 * message shows the answer under it; an open one has the reply form, whose answer goes to that
 * member only, as a personal notice.
 */
function MessageSheet({ message, draft, wrong, busy, onChange, onHint, onSubmit, onClose }) {
  const facts = [
    { label: 'From', value: senderName(message), icon: faUser },
    { label: 'Date', value: shortDate(message.created_at), icon: faCalendarDays },
    { label: 'Status', value: isAnswered(message) ? 'Answered' : 'Waiting', icon: isAnswered(message) ? faCircleCheck : faClock },
  ];
  return (
    <Sheet label="Message" title={message.subject} wide onClose={onClose}>
      <dl className="notice-view-facts">
        {facts.map((fact) => (
          <div key={fact.label}>
            <span className="notice-view-icon" aria-hidden="true"><FontAwesomeIcon icon={fact.icon} /></span>
            <dt>{fact.label}</dt>
            <dd title={fact.value}>{fact.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mn-thread">
        <div className="mn-bubble theirs">
          <span className="mn-bubble-who">{senderName(message)} · {when(message.created_at)}</span>
          <div>{message.body}</div>
        </div>
        {isAnswered(message) && (
          <div className="mn-bubble mine">
            <span className="mn-bubble-who">You · {shortDate(message.reply.created_at)}</span>
            <strong>{message.reply.title}</strong>
            <div>{message.reply.body}</div>
          </div>
        )}
      </div>
      {!isAnswered(message) && (
        <>
          <p className="notice-view-label">Reply to {senderName(message)} · a notice to this member only</p>
          <ReplyForm draft={draft} wrong={wrong} busy={busy} onChange={onChange} onHint={onHint} onSubmit={onSubmit} />
        </>
      )}
    </Sheet>
  );
}

/**
 * The manager's Message Box. Members cannot post notices; they write to the manager instead, and
 * every message lands here. Opening one marks it read; the manager answers it once, and the answer
 * goes to that member's notice board as a notice for them only.
 */
export default function MessageBox() {
  const action = useAction();
  const { data, error, setData } = useApi('/manager/messages');
  const [filter, setFilter] = useState('all');
  const [openId, setOpenId] = useState(null);
  const [draft, setDraft] = useState({ title: '', body: '' });
  const [wrong, setWrong] = useState({});
  const [help, setHelp] = useState(null);

  const messages = data?.messages ?? [];
  const current = FILTERS.find((item) => item.key === filter);
  const shown = messages.filter(current.test);
  const tally = (test) => messages.filter(test).length;
  const count = (value) => (data ? value : '—');
  const opened = messages.find((message) => message.id === openId) ?? null;
  const last = messages[0];

  // one message in the list takes the server's new copy of it
  const put = (item) =>
    setData((now) => (now ? { ...now, messages: now.messages.map((m) => (m.id === item.id ? item : m)) } : now));

  const open = async (message) => {
    setDraft({ title: `Re: ${message.subject}`.slice(0, 160), body: '' });
    setWrong({});
    setOpenId(message.id);
    if (isUnread(message)) {
      try {
        const result = await api(`/manager/messages/${message.id}/read`, { method: 'POST' });
        if (result?.item) put(result.item);
      } catch {
        // the read mark is a courtesy: the message still opens
      }
    }
  };

  const change = (key, value) => {
    setDraft((now) => ({ ...now, [key]: value }));
    setWrong((now) => ({ ...now, [key]: false }));
  };

  const reply = async (event) => {
    event.preventDefault();
    const title = draft.title.trim();
    const body = draft.body.trim();
    if (!title || !body) {
      setWrong({ title: !title, body: !body });
      return;
    }
    const result = await action.run('messageReply', () =>
      api(`/manager/messages/${opened.id}/reply`, { method: 'POST', body: { title, body } }),
    );
    if (!result.ok) {
      const errors = result.failure?.payload?.errors ?? {};
      setWrong({ title: Boolean(errors.title), body: Boolean(errors.body) });
      return;
    }
    if (result.value?.item) put(result.value.item);
    setOpenId(null);
  };

  return (
    <>
      <Card title="Message box summary" subtitle="What the members have written to you.">
        <ErrorNote error={error} />
        <div className="stats member-stats">
          <Stat label="All messages" value={count(messages.length)} tone="accent" />
          <Stat label="Unread" value={count(tally(isUnread))} />
          <Stat label="Waiting reply" value={count(tally((m) => !isAnswered(m)))} />
          <Stat label="Answered" value={count(tally(isAnswered))} />
          <div className="stat stat-last">
            <span className="stat-label">Last message</span>
            <strong title={last?.subject ?? ''}>{last?.subject ?? '—'}</strong>
          </div>
        </div>
      </Card>

      <Card title="Messages" subtitle="Open a message to read it and send your answer.">
        <div className="mn-filters" role="tablist" aria-label="Show messages">
          {FILTERS.map((item) => (
            <span
              key={item.key}
              role="tab"
              tabIndex={0}
              aria-selected={filter === item.key}
              className={filter === item.key ? 'mn-filter is-on' : 'mn-filter'}
              onClick={() => setFilter(item.key)}
              onKeyDown={activate(() => setFilter(item.key))}
            >
              {item.label}
              <span>{tally(item.test)}</span>
            </span>
          ))}
        </div>
        {shown.length === 0 ? (
          <div className="mn-empty">
            <FontAwesomeIcon icon={data && messages.length > 0 ? faEnvelopeOpen : faInbox} aria-hidden="true" />
            <strong>{!data ? 'Loading messages' : messages.length === 0 ? 'The message box is empty' : 'Nothing here'}</strong>
            <span>
              {!data
                ? 'One moment.'
                : messages.length === 0
                  ? 'When a member writes to you, the message shows up here.'
                  : 'No message matches this filter.'}
            </span>
          </div>
        ) : (
          <ul className="mb-list">
            {shown.map((message) => (
              <MessageItem key={message.id} message={message} onOpen={open} />
            ))}
          </ul>
        )}
      </Card>

      {opened && (
        <MessageSheet
          message={opened}
          draft={draft}
          wrong={wrong}
          busy={action.busy}
          onChange={change}
          onHint={setHelp}
          onSubmit={reply}
          onClose={() => setOpenId(null)}
        />
      )}

      {help !== null && <AuthHintSheet sheet={REPLY_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Reply" waiting="Sending your reply." />
    </>
  );
}
