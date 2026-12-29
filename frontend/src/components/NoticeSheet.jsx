import { faBullhorn, faCalendarDays, faGlobe, faReply, faUserLock } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { Sheet } from './StaffSheet';
import { shortDate } from '../lib/format';
import { noticeFrom } from '../lib/noticeFrom';
import './noticeSheet.css';

/** Each notice is one of three kinds: from the platform, to everyone, or to one person. */
export function noticeKind(notice) {
  if (notice.scope !== 'CANTEEN_INTERNAL') return 'platform';
  return notice.recipient ? 'personal' : 'everyone';
}

const MARKS = { platform: faGlobe, everyone: faBullhorn, personal: faUserLock };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "29 Dec 2026", read off the date the server wrote (never shifted by the browser's zone). */
export function longDate(value) {
  const day = shortDate(value);
  const [y, m, d] = day.split('-');
  return y && m && d ? `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}` : day;
}

/**
 * A notice opened, the same for every reader: the big sheet titled NOTICE, set like a letter —
 * the kind's mark beside the title and its date, then the message, the member's own message when
 * this answers one (`asked`), and who issued it on a signature line at the foot.
 */
export default function NoticeSheet({ notice, asked, onClose }) {
  const kind = noticeKind(notice);
  return (
    <Sheet label="Read notice" title="Notice" wide onClose={onClose}>
      <article className={`nv nv-${kind}`}>
        <header className="nv-head">
          <span className="nv-mark" aria-hidden="true"><FontAwesomeIcon icon={MARKS[kind]} /></span>
          <div className="nv-headline">
            <h3 className="nv-title">{notice.title}</h3>
            <time className="nv-date" dateTime={notice.created_at}>
              <FontAwesomeIcon icon={faCalendarDays} aria-hidden="true" /> {longDate(notice.created_at)}
            </time>
          </div>
        </header>
        <div className="nv-body">{notice.body}</div>
        {asked && (
          <div className="nv-quote">
            <span className="nv-quote-label">
              <FontAwesomeIcon icon={faReply} aria-hidden="true" /> In answer to: {asked.subject}
            </span>
            <p>{asked.body}</p>
          </div>
        )}
        <footer className="nv-sign">
          <span className="nv-sign-by">Issued by</span>
          <strong>{noticeFrom(notice)}</strong>
        </footer>
      </article>
    </Sheet>
  );
}
