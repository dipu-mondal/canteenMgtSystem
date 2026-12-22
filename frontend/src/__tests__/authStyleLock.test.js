// @vitest-environment node
// The look of the sign-in and create-canteen pages is frozen: this test compares every auth
// and signup rule in index.css against the committed lock file, so a rule cannot be changed,
// added or removed by accident. To change the design on purpose, re-run
// `node scripts/lockAuthStyles.mjs` and commit the new lock file with the stylesheet.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { lockableRules } from '../../scripts/lockAuthStyles.mjs';

const at = (path) => ['src', 'frontend/src'].map((dir) => resolve(process.cwd(), dir, path)).find(existsSync);

const css = readFileSync(at('index.css'), 'utf8');
const lock = JSON.parse(readFileSync(at('__tests__/authStyles.lock.json'), 'utf8'));

describe('the sign-in and sign-up pages are locked', () => {
  it('keeps every auth and signup rule exactly as locked', () => {
    const now = lockableRules(css);
    const key = (rule) => rule.selector;

    const live = new Map(now.map((rule) => [key(rule), rule.declarations]));
    const locked = new Map(lock.map((rule) => [key(rule), rule.declarations]));

    const added = [...live.keys()].filter((selector) => !locked.has(selector));
    const removed = [...locked.keys()].filter((selector) => !live.has(selector));
    const changed = [...live.keys()].filter(
      (selector) => locked.has(selector) && JSON.stringify(live.get(selector)) !== JSON.stringify(locked.get(selector)),
    );

    expect({ added, removed, changed }, 'the locked stylesheet moved').toEqual({ added: [], removed: [], changed: [] });
  });

  it('never drops a rule from the lock without saying so', () => {
    expect(lock.length, 'the lock file still holds the sheet').toBeGreaterThan(40);
  });
});
