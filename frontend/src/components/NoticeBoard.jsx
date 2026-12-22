import { shortDate } from '../lib/format';

/** BR-13 / BR-18: one board for platform-wide and canteen-internal notices. */
export default function NoticeBoard({ notices, limit }) {
  const list = (notices ?? []).slice(0, limit ?? undefined);

  return (
    <div className="notices">
      {list.length === 0 && <p className="muted">No notices yet.</p>}
      {list.map((notice) => (
        <article key={notice.id} className={`notice ${notice.scope === 'CANTEEN_INTERNAL' ? 'internal' : ''}`}>
          <header>
            <strong>{notice.title}</strong>
            <span className="badge">{notice.scope.replaceAll('_', ' ')}</span>
          </header>
          <p>{notice.body}</p>
          <footer className="muted small">
            {notice.poster_name ?? notice.posted_by?.name ?? 'Platform'} · {shortDate(notice.created_at)}
          </footer>
        </article>
      ))}
    </div>
  );
}
