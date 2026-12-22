import { subscriptionNotice } from '../lib/routing';

/** BR-17 / BR-19: the phase banner keeps the admin ahead of the lock. */
export default function SubscriptionBanner({ session }) {
  const notice = subscriptionNotice(session);

  if (!notice) return null;

  return (
    <div className={`banner ${notice.tone}`}>
      <strong>{notice.title}</strong>
      <span>{notice.body}</span>
    </div>
  );
}
