import { useCallback, useEffect, useState } from 'react';

import { api } from '../lib/api';
import AdPopup from './AdPopup';

const CLOSED = 'canteen.closedAds';

const closedAds = () => {
  try {
    return JSON.parse(window.sessionStorage.getItem(CLOSED) ?? '[]');
  } catch {
    return [];
  }
};

/**
 * The pop-up ad on a dashboard: the canteen's active ad (after any platform ad), one at a time.
 * An ad once closed stays closed for the rest of the sign-in, so coming back to the dashboard does
 * not bring it up again; with no ad to show, nothing is drawn.
 */
export default function DashboardAd() {
  const [queue, setQueue] = useState([]);
  const [closed, setClosed] = useState(closedAds);

  useEffect(() => {
    let live = true;
    api('/advertisements/active')
      .then((data) => {
        if (live) setQueue((data?.queue ?? []).filter((ad) => ad.image_url));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const ad = queue.find((item) => !closed.includes(item.id));

  const close = useCallback(() => {
    if (!ad) return;
    const next = [...closed, ad.id];
    window.sessionStorage.setItem(CLOSED, JSON.stringify(next));
    setClosed(next);
  }, [ad, closed]);

  return ad ? <AdPopup ad={ad} onClose={close} /> : null;
}
