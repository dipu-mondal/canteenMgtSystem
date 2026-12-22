import { Link, useLocation } from 'react-router-dom';

import { money, shortDate } from '../lib/format';

/** BR-17 phase 4 / BR-20: the payment notice stands in for every module. */
export default function Suspended() {
  const { state } = useLocation();
  const notice = state?.notice ?? null;

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Suspension &amp; payment notice</h1>
        <p className="muted">
          {notice?.message ??
            'This organization is suspended. All modules stay locked until a Super Admin records the subscription payment.'}
        </p>

        {notice && (
          <dl className="facts">
            <div>
              <dt>Status</dt>
              <dd>{notice.subscription_status ?? notice.account_state}</dd>
            </div>
            <div>
              <dt>Paid so far</dt>
              <dd>{money(notice.billing?.paid_amount)}</dd>
            </div>
            <div>
              <dt>Last payment</dt>
              <dd>{shortDate(notice.billing?.last_paid_at)}</dd>
            </div>
            <div>
              <dt>Covered until</dt>
              <dd>{shortDate(notice.billing?.expires_at)}</dd>
            </div>
          </dl>
        )}

        <p className="muted">
          Pay the yearly subscription to the platform administrator, then ask them to record the payment. Access returns
          immediately.
        </p>

        <Link className="button" to="/login">
          Back to the sign-in portal
        </Link>
      </div>
    </div>
  );
}
