import { describe, expect, it } from 'vitest';

import { nextAd, orderAds, remainingAds } from '../lib/ads';

const platformLate = { id: 1, scope: 'PLATFORM', priority: 0, starts_at: '2026-02-01T00:00:00Z' };
const platformHot = { id: 2, scope: 'PLATFORM', priority: 9, starts_at: '2026-02-01T00:00:00Z' };
const orgLow = { id: 3, scope: 'ORGANIZATION', priority: 1, starts_at: '2026-02-01T00:00:00Z' };
const orgHigh = { id: 4, scope: 'ORGANIZATION', priority: 50, starts_at: '2026-02-01T00:00:00Z' };

describe('BR-22 platform pop-ups queue first', () => {
  it('puts every platform pop-up ahead of every organization pop-up', () => {
    const queue = orderAds([orgHigh, platformLate, orgLow, platformHot]);

    expect(queue.map((ad) => ad.id)).toEqual([2, 1, 4, 3]);
    expect(queue.map((ad) => ad.scope)).toEqual(['PLATFORM', 'PLATFORM', 'ORGANIZATION', 'ORGANIZATION']);
  });

  it('numbers the queue from one so the overlay can walk it', () => {
    const queue = orderAds([platformLate, orgHigh]);

    expect(queue.map((ad) => ad.queue_position)).toEqual([1, 2]);
  });

  it('keeps priority order inside each tier', () => {
    const queue = orderAds([orgLow, orgHigh]);

    expect(queue.map((ad) => ad.id)).toEqual([4, 3]);
  });

  it('handles an empty or missing list without breaking', () => {
    expect(orderAds([])).toEqual([]);
    expect(orderAds()).toEqual([]);
  });

  it('does not mutate the array it was given', () => {
    const input = [orgHigh, platformLate];
    orderAds(input);

    expect(input.map((ad) => ad.id)).toEqual([4, 1]);
  });
});

describe('overlay delivery', () => {
  const queue = orderAds([orgHigh, platformLate, platformHot]);

  it('shows the first pop-up of the queue', () => {
    expect(nextAd(queue).id).toBe(2);
  });

  it('moves on once a pop-up is dismissed', () => {
    expect(nextAd(queue, [2]).id).toBe(1);
    expect(nextAd(queue, [2, 1]).id).toBe(4);
  });

  it('stops when every pop-up has been seen', () => {
    expect(nextAd(queue, [2, 1, 4, 3])).toBeNull();
  });

  it('counts what is still queued', () => {
    expect(remainingAds(queue, [2])).toHaveLength(2);
    expect(remainingAds(queue, [2, 1, 4, 3])).toHaveLength(0);
  });
});
