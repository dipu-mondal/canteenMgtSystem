import { useState } from 'react';

import { nextAd, orderAds, remainingAds } from '../lib/ads';

/**
 * BR-21 / BR-22: every active pop-up is delivered, platform pop-ups first.
 */
export default function AdOverlayQueue({ ads }) {
  const [dismissed, setDismissed] = useState([]);
  const queue = orderAds(ads ?? []);
  const ad = nextAd(queue, dismissed);

  if (!ad) return null;

  const remaining = remainingAds(queue, dismissed).length;

  const dismiss = () => setDismissed((current) => [...current, ad.id]);
  const open = () => {
    if (ad.target_url) window.open(ad.target_url, '_blank', 'noopener,noreferrer');
    dismiss();
  };

  return (
    <div className="overlay" role="dialog" aria-label="Sponsored pop-up">
      <div className="overlay-card">
        {ad.image_url && <img src={ad.image_url} alt={ad.title} />}
        <div className="overlay-body">
          <span className={`badge ${ad.scope === 'PLATFORM' ? 'ok' : ''}`}>
            {ad.scope === 'PLATFORM' ? 'Platform' : 'Organization'} · {ad.queue_position}/{queue.length}
          </span>
          <h3>{ad.title}</h3>
          {ad.body && <p className="muted small">{ad.body}</p>}
          <div className="row">
            {ad.target_url && (
              <button type="button" onClick={open}>
                Open
              </button>
            )}
            <button type="button" className="ghost" onClick={dismiss}>
              {remaining > 1 ? `Skip (${remaining - 1} more)` : 'Close'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
