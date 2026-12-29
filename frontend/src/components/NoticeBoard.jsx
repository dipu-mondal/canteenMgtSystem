import { useState } from 'react';

import { useOptionalAuth } from '../auth/AuthContext';
import { api } from '../lib/api';
import { shortDate } from '../lib/format';
import { noticeFrom } from '../lib/noticeFrom';
import NoticeSheet from './NoticeSheet';

/**
 * Who a notice went to, as its tag on the board: the platform's notices, a canteen notice to
 * everyone, or one sent to a single person (that person reads "Only you", anyone else its name).
 */
function audience(notice, viewerId) {
  if (notice.scope !== 'CANTEEN_INTERNAL') return 'Platform';
  if (!notice.recipient) return 'Everyone';
  return notice.recipient.id === viewerId ? 'Only you' : `To ${notice.recipient.name}`;
}

/** Who posted it: the poster's role in capitals, never a login name. */
const poster = (notice) => noticeFrom(notice);

/**
 * BR-13 / BR-18: one board for platform-wide and canteen-internal notices. The reader is the
 * signed-in user unless `viewerId` names one. A notice on the board opens, on a click, in the
 * same NOTICE sheet every reader sees, and opening it marks it seen for that reader.
 */
export default function NoticeBoard({ notices, limit, viewerId }) {
  const auth = useOptionalAuth();
  const viewer = viewerId ?? auth?.session?.user?.id;
  const list = (notices ?? []).slice(0, limit ?? undefined);
  const [reading, setReading] = useState(null);

  const open = (notice) => {
    setReading(notice);
    if (notice.seen === false) api(`/notices/${notice.id}/seen`, { method: 'POST' }).catch(() => {});
  };
  const onKey = (notice) => (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      open(notice);
    }
  };

  return (
    <div className="notices">
      {list.length === 0 && <p className="muted">No notices yet.</p>}
      {list.map((notice) => (
        <article
          key={notice.id}
          className={`notice notice-openable ${notice.scope === 'CANTEEN_INTERNAL' ? 'internal' : ''}`}
          role="button"
          tabIndex={0}
          aria-label={`Read ${notice.title}`}
          onClick={() => open(notice)}
          onKeyDown={onKey(notice)}
        >
          <header>
            <strong>{notice.title}</strong>
            <span className="badge">{audience(notice, viewer)}</span>
          </header>
          <p>{notice.body}</p>
          <footer className="muted small">
            {poster(notice)} · {shortDate(notice.created_at)}
          </footer>
        </article>
      ))}
      {reading && <NoticeSheet notice={reading} onClose={() => setReading(null)} />}
    </div>
  );
}
