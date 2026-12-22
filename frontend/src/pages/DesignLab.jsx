import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import AdOverlayQueue from '../components/AdOverlayQueue';
import AuthHintSheet from '../components/AuthHintSheet';
import GeneralMessageOverlay from '../components/GeneralMessageOverlay';
import PendingOverlay from '../components/PendingOverlay';
import ResultOverlay from '../components/ResultOverlay';
import { LOGIN_ID_HINT, PASSWORD_HINT } from '../lib/hintSheets';
import { LINKED_PATHS } from '../lib/routing';
import '../lab.css';

/** Every sheet the app can put over a page, so each design can be settled before it ships. */
const SHEETS = [
  { key: 'pending', text: 'Pending overlay', to: '?sheet=pending' },
  { key: 'success', text: 'Success overlay', to: '?sheet=success' },
  { key: 'failure', text: 'Failure overlay', to: '?sheet=failure' },
  { key: 'general-info', text: 'General info', to: '?sheet=general-info' },
  { key: 'hint-user-id', text: 'Hint sheet — user id', to: '?sheet=hint-user-id' },
  { key: 'hint-password', text: 'Hint sheet — password', to: '?sheet=hint-password' },
  { key: 'ad', text: 'Advertisement pop-up', to: '?sheet=ad' },
];

const HINTS = { 'hint-user-id': LOGIN_ID_HINT, 'hint-password': PASSWORD_HINT };

/** One demo advertisement, the shape the queue expects from the api. */
const DEMO_ADS = [
  {
    id: 1,
    scope: 'PLATFORM',
    queue_position: 1,
    title: 'Weekly bazar deal',
    body: 'Fresh vegetables at a lower rate for every canteen this week.',
    image_url: '',
    target_url: '',
  },
];

const OPEN = SHEETS.map(({ key }) => key);

/**
 * The public design lab: every overlay the app shows, opened without a sign-in, so each can be
 * looked at on its own. The query string says which one is up, so the bare page shows none.
 */
export default function DesignLab() {
  const [params, setParams] = useSearchParams();
  const sheet = params.get('sheet');
  const openSheet = OPEN.includes(sheet) ? sheet : null;

  const closeSheet = () => setParams({}, { replace: true });

  useEffect(() => {
    if (!openSheet) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeSheet();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [openSheet]);

  return (
    <div className="auth-page lab">
      <div className="lab-top">
        <div>
          <h1>Design lab</h1>
          <p>Every overlay to try out before it goes into a page. Open without signing in.</p>
        </div>
        <Link className="auth-link" to={LINKED_PATHS.login}>
          Back to sign in
        </Link>
      </div>

      <div className="lab-wrap">
        <aside className="card lab-panel">
          <header className="card-head">
            <div>
              <h2>Overlays</h2>
              <p className="muted">Open one to see it over the page.</p>
            </div>
          </header>

          <div className="lab-sheets">
            {SHEETS.map(({ key, text, to }) => (
              <Link className="ghost" key={key} to={to}>
                {text}
              </Link>
            ))}
          </div>
        </aside>

        {/* the canvas: empty on purpose — whatever goes in here is the app's own element */}
        <div className="lab-canvas" />

        {openSheet === 'pending' && <PendingOverlay label="Pending overlay" />}

        {openSheet === 'success' && (
          <ResultOverlay tone="success" operation="createCanteen" label="Success overlay" onClose={closeSheet} />
        )}

        {openSheet === 'failure' && (
          <ResultOverlay tone="failure" operation="createCanteen" label="Failure overlay" onClose={closeSheet} />
        )}

        {openSheet === 'general-info' && (
          <GeneralMessageOverlay
            tone="info"
            title="Information"
            message="Nothing needs your attention right now."
            onClose={closeSheet}
          />
        )}

        {HINTS[openSheet] && <AuthHintSheet sheet={HINTS[openSheet]} onClose={closeSheet} />}

        {openSheet === 'ad' && <AdOverlayQueue ads={DEMO_ADS} />}
      </div>
    </div>
  );
}
