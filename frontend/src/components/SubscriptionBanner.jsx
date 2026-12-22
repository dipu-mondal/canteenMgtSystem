import { faCircleExclamation } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { subscriptionNotice } from '../lib/routing';

/** BR-17 / BR-19: the phase banner keeps the admin ahead of the lock. */
export default function SubscriptionBanner({ session }) {
  const notice = subscriptionNotice(session);

  if (!notice) return null;

  return (
    <div className={`banner ${notice.tone}`}>
      <FontAwesomeIcon icon={faCircleExclamation} className="banner-blink" aria-hidden="true" />
      <strong>{notice.title}</strong>
      <span>{notice.body}</span>
    </div>
  );
}
