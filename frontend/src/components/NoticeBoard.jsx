import { useOptionalAuth } from '../auth/AuthContext';
import { shortDate } from '../lib/format';

/**
 * Who a notice went to, as its tag on the board: the platform's notices, a canteen notice to
 * everyone, or one sent to a single person (that person reads "Only you", anyone else its name).
 */
function audience(notice, viewerId) {
  if (notice.scope !== 'CANTEEN_INTERNAL') return 'Platform';
  if (!notice.recipient) return 'Everyone';
  return notice.recipient.id === viewerId ? 'Only you' : `To ${notice.recipient.name}`;
}

/** The poster's name: the rows carry it as a string; older ones as { name }. */
const poster = (notice) => notice.poster_name ?? (typeof notice.posted_by === 'string' ? notice.posted_by : notice.posted_by?.name) ?? 'Platform';

/**
 * BR-13 / BR-18: one board for platform-wide and canteen-internal notices. The reader is the
 * signed-in user unless `viewerId` names one.
 */
export default function NoticeBoard({ notices, limit, viewerId }) {
  const auth = useOptionalAuth();
  const viewer = viewerId ?? auth?.session?.user?.id;
  const list = (notices ?? []).slice(0, limit ?? undefined);

  return (
    <div className="notices">
      {list.length === 0 && <p className="muted">No notices yet.</p>}
      {list.map((notice) => (
        <article key={notice.id} className={`notice ${notice.scope === 'CANTEEN_INTERNAL' ? 'internal' : ''}`}>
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
    </div>
  );
}
