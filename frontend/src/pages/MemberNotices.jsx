import { useMemo, useState } from 'react';
import {
  faAlignLeft,
  faBullhorn,
  faCalendarDays,
  faCircleCheck,
  faClock,
  faEnvelopeOpenText,
  faGlobe,
  faHeading,
  faInbox,
  faPaperPlane,
  faReply,
  faUserLock,
  faUserPen,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import { Sheet } from '../components/StaffSheet';
import { useAuth } from '../auth/AuthContext';
import { Card, ErrorNote, Stat } from '../components/ui';
import { api } from '../lib/api';
import { shortDate } from '../lib/format';
import { MESSAGE_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';
import './memberNotices.css';

const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/** Each notice is one of three kinds: from the platform, to everyone, or to this member only. */
function kindOf(notice) {
  if (notice.scope !== 'CANTEEN_INTERNAL') return 'platform';
  return notice.recipient ? 'personal' : 'everyone';
}

const KINDS = {
  platform: { tag: 'Platform', icon: faGlobe },
  everyone: { tag: 'Everyone', icon: faBullhorn },
  personal: { tag: 'Only you', icon: faUserLock },
};

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'personal', label: 'For me' },
  { key: 'everyone', label: 'Everyone' },
  { key: 'platform', label: 'Platform' },
];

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

const isFresh = (value) => value && Date.now() - new Date(value).getTime() < 3 * DAY;
const from = (notice) => (kindOf(notice) === 'platform' ? 'Super Admin' : notice.posted_by ?? '—');

/** One notice on the board: its kind's mark, tag and date, the title, a few lines, and who sent it. */
function NoticeCard({ notice, onOpen }) {
  const kind = kindOf(notice);
  const { tag, icon } = KINDS[kind];
  const open = () => onOpen(notice);
  return (
    <article
      className={`mn-notice mn-${kind}`}
      role="button"
      tabIndex={0}
      aria-label={`Read ${notice.title}`}
      onClick={open}
      onKeyDown={activate(open)}
    >
      <span className="mn-notice-mark" aria-hidden="true"><FontAwesomeIcon icon={icon} /></span>
      <div className="mn-notice-main">
        <div className="mn-notice-top">
          <span className="mn-pill">{tag}</span>
          {isFresh(notice.created_at) && <span className="mn-new">New</span>}
          <time dateTime={notice.created_at}>{when(notice.created_at)}</time>
        </div>
        <h3>{notice.title}</h3>
        <p>{notice.body}</p>
        <div className="mn-notice-foot">
          <span><FontAwesomeIcon icon={faUserPen} aria-hidden="true" /> {from(notice)}</span>
          {notice.in_reply_to && (
            <span className="mn-reply-chip" title={notice.in_reply_to.subject}>
              <FontAwesomeIcon icon={faReply} aria-hidden="true" /> Re: {notice.in_reply_to.subject}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

/** A notice opened in full: its tag, who sent it and when, and the message; a reply shows what it answers. */
function NoticeView({ notice, asked, onClose }) {
  const kind = kindOf(notice);
  const facts = [
    { label: 'From', value: from(notice), icon: faUserPen },
    { label: 'Sent to', value: kind === 'personal' ? 'Only you' : kind === 'platform' ? 'All canteens' : 'Everyone', icon: faBullhorn },
    { label: 'Date', value: shortDate(notice.created_at), icon: faCalendarDays },
  ];
  return (
    <Sheet label="Read notice" title={notice.title} wide onClose={onClose}>
      <span className={`notice-view-tag ${kind === 'platform' ? 'platform' : ''}`}>{KINDS[kind].tag}</span>
      <dl className="notice-view-facts">
        {facts.map((fact) => (
          <div key={fact.label}>
            <span className="notice-view-icon" aria-hidden="true"><FontAwesomeIcon icon={fact.icon} /></span>
            <dt>{fact.label}</dt>
            <dd title={fact.value}>{fact.value}</dd>
          </div>
        ))}
      </dl>
      {asked && (
        <>
          <p className="notice-view-label">Your message · {asked.subject}</p>
          <div className="mn-quote">{asked.body}</div>
        </>
      )}
      <p className="notice-view-label">{asked ? 'The manager’s answer' : 'Message'}</p>
      <div className="notice-view-message">{notice.body}</div>
    </Sheet>
  );
}

/** One message the member sent: its subject, a line of it, when, and whether it is answered. */
function MessageRow({ message, onOpen }) {
  const answered = Boolean(message.reply);
  const open = () => onOpen(message);
  return (
    <li
      className={`mn-message ${answered ? 'is-answered' : 'is-waiting'}`}
      role="button"
      tabIndex={0}
      aria-label={`Open ${message.subject}`}
      onClick={open}
      onKeyDown={activate(open)}
    >
      <div className="mn-message-top">
        <strong title={message.subject}>{message.subject}</strong>
        <span className="mn-status">
          <FontAwesomeIcon icon={answered ? faCircleCheck : faClock} aria-hidden="true" />
          {answered ? 'Answered' : 'Waiting'}
        </span>
      </div>
      <p>{message.body}</p>
      <time dateTime={message.created_at}>{when(message.created_at)}</time>
    </li>
  );
}

/** A message opened: what the member wrote, then the manager's answer or a note that it is waiting. */
function MessageView({ message, onClose }) {
  return (
    <Sheet label="Your message" title={message.subject} wide onClose={onClose}>
      <div className="mn-thread">
        <div className="mn-bubble mine">
          <span className="mn-bubble-who">You · {shortDate(message.created_at)}</span>
          <div>{message.body}</div>
        </div>
        {message.reply ? (
          <div className="mn-bubble theirs">
            <span className="mn-bubble-who">{message.reply.posted_by ?? 'Manager'} · {shortDate(message.reply.created_at)}</span>
            <strong>{message.reply.title}</strong>
            <div>{message.reply.body}</div>
          </div>
        ) : (
          <p className="mn-waiting-note">
            <FontAwesomeIcon icon={faClock} aria-hidden="true" /> The manager has not answered yet. The answer comes to your notice board, for you only.
          </p>
        )}
      </div>
    </Sheet>
  );
}

/** A field's leading icon: it opens the field's hint sheet. */
function HintIcon({ hint, icon, onHint }) {
  const open = () => onHint(hint);
  return (
    <span className="field-icon" role="button" tabIndex={0} aria-label={`${MESSAGE_HINTS[hint].title} help`} onClick={open} onKeyDown={activate(open)}>
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );
}

/** The sheet's form: a subject and the message, then Send across the row. */
function WriteForm({ draft, wrong, busy, onChange, onHint, onSubmit }) {
  const set = (key) => (event) => onChange(key, event.target.value);
  return (
    <form className="bazar-name-form notice-form mn-write-form" onSubmit={onSubmit} noValidate>
      <div className="field notice-span">
        <div className="field-wrap">
          <HintIcon hint="subject" icon={faHeading} onHint={onHint} />
          <input type="text" aria-label="Subject" title="Subject" placeholder="Subject" maxLength={160} aria-invalid={Boolean(wrong.subject)} value={draft.subject} onChange={set('subject')} />
        </div>
      </div>
      <div className="field notice-span">
        <div className="field-wrap notice-message">
          <HintIcon hint="body" icon={faAlignLeft} onHint={onHint} />
          <textarea aria-label="Your message" title="Your message" placeholder="Your message" rows={5} maxLength={2000} aria-invalid={Boolean(wrong.body)} value={draft.body} onChange={set('body')} />
        </div>
      </div>
      <button type="submit" className="members-add" disabled={busy}>
        <FontAwesomeIcon icon={faPaperPlane} aria-hidden="true" />&nbsp; Send to manager
      </button>
    </form>
  );
}

const BLANK = { subject: '', body: '' };

/**
 * The member's Notices. A member reads notices and cannot post one: the board shows the platform's
 * notices, the canteen's notices to everyone and the ones sent to this member only, each opening in
 * full. A member writes to the manager instead; the message lands in the manager's message box and
 * the answer comes back as a notice to this member only, tied to the message it answers.
 */
export default function MemberNotices() {
  const { session } = useAuth();
  const isManager = session?.user?.role === 'MANAGER';
  const action = useAction();
  const { data, error } = useApi('/notices');
  const { data: sent, reload: reloadSent } = useApi(isManager ? null : '/member/messages');
  const [filter, setFilter] = useState('all');
  const [reading, setReading] = useState(null);
  const [opened, setOpened] = useState(null);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState(BLANK);
  const [wrong, setWrong] = useState({});
  const [help, setHelp] = useState(null);

  const notices = useMemo(() => data?.notices ?? [], [data]);
  const messages = sent?.messages ?? [];
  const shown = filter === 'all' ? notices : notices.filter((notice) => kindOf(notice) === filter);
  const tally = (kind) => notices.filter((notice) => kindOf(notice) === kind).length;
  const count = (value) => (data ? value : '—');
  const asked = reading?.in_reply_to ? messages.find((m) => m.id === reading.in_reply_to.id) : null;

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
    await reloadSent();
  };

  return (
    <>
      <Card title="Notices summary" subtitle="What has been posted for you to read.">
        <ErrorNote error={error} />
        <div className="stats member-stats">
          <Stat label="All notices" value={count(notices.length)} tone="accent" />
          <Stat label="Only for you" value={count(tally('personal'))} />
          <Stat label="To everyone" value={count(tally('everyone'))} />
          <Stat label="Platform" value={count(tally('platform'))} />
          <Stat label={isManager ? 'This week' : 'Messages sent'} value={isManager ? count(notices.filter((n) => isFresh(n.created_at)).length) : sent ? messages.length : '—'} />
        </div>
      </Card>

      {!isManager && (
        <Card title="Write to the manager" subtitle="Only the manager reads it; the answer comes back as a notice to you only.">
          <button type="button" className="members-add" onClick={openWriter}>
            <FontAwesomeIcon icon={faPaperPlane} aria-hidden="true" />&nbsp; Write to Manager
          </button>
        </Card>
      )}

      <div className={isManager ? 'mn-layout mn-layout--single' : 'mn-layout'}>
        <Card title="Notice board" subtitle="Open a notice to read it in full.">
          <div className="mn-filters" role="tablist" aria-label="Show notices">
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
                <span>{item.key === 'all' ? notices.length : tally(item.key)}</span>
              </span>
            ))}
          </div>
          {shown.length === 0 ? (
            <div className="mn-empty">
              <FontAwesomeIcon icon={faEnvelopeOpenText} aria-hidden="true" />
              <strong>{data ? 'No notices here yet' : 'Loading notices'}</strong>
              <span>{data ? 'New notices show up here as soon as they are posted.' : 'One moment.'}</span>
            </div>
          ) : (
            <div className="mn-feed">
              {shown.map((notice) => (
                <NoticeCard key={notice.id} notice={notice} onOpen={setReading} />
              ))}
            </div>
          )}
        </Card>

        {!isManager && (
          <Card title="My messages" subtitle="What you wrote to the manager.">
            {messages.length === 0 ? (
              <div className="mn-empty">
                <FontAwesomeIcon icon={faInbox} aria-hidden="true" />
                <strong>{sent ? 'No messages yet' : 'Loading messages'}</strong>
                <span>{sent ? 'Use Write to Manager to send your first one.' : 'One moment.'}</span>
              </div>
            ) : (
              <ul className="mn-messages">
                {messages.map((message) => (
                  <MessageRow key={message.id} message={message} onOpen={setOpened} />
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      {reading && <NoticeView notice={reading} asked={asked} onClose={() => setReading(null)} />}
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
