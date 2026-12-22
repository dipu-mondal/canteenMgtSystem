/**
 * BR-21 / BR-22 overlay pop-up delivery: every platform pop-up the Super Admin published
 * queues ahead of the organization pop-ups, then priority decides inside each tier.
 */

export const SCOPE_WEIGHT = {
  PLATFORM: 0,
  ORGANIZATION: 1,
};

export function orderAds(ads = []) {
  return [...ads]
    .sort((a, b) => {
      const tier = (SCOPE_WEIGHT[a.scope] ?? 1) - (SCOPE_WEIGHT[b.scope] ?? 1);
      if (tier !== 0) return tier;

      const priority = (b.priority ?? 0) - (a.priority ?? 0);
      if (priority !== 0) return priority;

      return String(a.starts_at ?? '').localeCompare(String(b.starts_at ?? ''));
    })
    .map((ad, index) => ({ ...ad, queue_position: index + 1 }));
}

/** The pop-up the user should be looking at, skipping the ones already dismissed. */
export function nextAd(queue, dismissed = []) {
  return queue.find((ad) => !dismissed.includes(ad.id)) ?? null;
}

export function remainingAds(queue, dismissed = []) {
  return queue.filter((ad) => !dismissed.includes(ad.id));
}
