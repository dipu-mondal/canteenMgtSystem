// @vitest-environment jsdom
// The Org Admin's Overview: the canteen at a glance in five cards, then four charts in place of the
// old detail lists (members by status, staff by job, bazar items by category and the
// days left of the subscription period as a ring), then the shortcuts. Each muted line is one short
// sentence; there is no month money or notices section, and on a desktop the page fits the window.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import AdminDashboard from '../pages/AdminDashboard';

const SESSION = (setup = true) => ({
  user: { id: 1, name: 'Ruma Akter', role: 'ORG_ADMIN', canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: setup,
  dashboard: '/admin/dashboard',
  subscription: null,
});

const DASHBOARD = () => ({
  stats: { members: 2, managers: 1, session: { month_year: '2026-12', total_deposits: 5000 } },
  overview: {
    members: { active: 3, inactive: 1 },
    manager: { name: 'Karim Mia', since: '2026-12-01', until: '2027-03-31' },
    staff: {
      active: 4,
      inactive: 1,
      jobs: [{ label: 'Main chef', count: 1 }, { label: 'Cleaner', count: 2 }, { label: 'Guard', count: 1 }],
    },
    bazar: {
      items: 12,
      categories: 3,
      units: 4,
      by_category: [{ label: 'Grocery', count: 7 }, { label: 'Fish', count: 3 }, { label: 'No category', count: 2 }],
    },
    subscription: { starts_on: '2026-01-01', ends_on: '2027-01-01' },
  },
  billing: {
    subscription_status: 'FREE_WINDOW',
    paid_amount: 0,
    last_paid_at: null,
    last_paid_amount: null,
    expires_at: null,
    free_until: '2027-01-01T00:00:00+00:00',
  },
  notices: [],
});

const answer = (body) => Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(body)) });

let calls;

async function open({ dashboard = DASHBOARD(), setup = true } = {}) {
  calls = [];
  window.localStorage.setItem('canteen.token', 'test-token');
  globalThis.fetch = vi.fn((url) => {
    const path = String(url);
    calls.push(path);
    if (path.endsWith('/auth/me')) return answer(SESSION(setup));
    if (path.endsWith('/dashboard')) return answer(dashboard);
    return answer({});
  });
  const out = render(h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/dashboard'] }, h(AdminDashboard))));
  await waitFor(() => expect(calls.some((path) => path.endsWith('/dashboard'))).toBe(true));
  await new Promise((settle) => setTimeout(settle, 20));
  return out;
}

beforeEach(() => {
  // 2026-12-27: 360 of the free year's 365 days are gone
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-27T08:00:00Z'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.removeItem('canteen.token');
  vi.restoreAllMocks();
});

const section = (heading) => screen.getByRole('heading', { name: heading }).closest('section');
const stats = (element) => [...element.querySelectorAll('.stat')]
  .map((card) => [card.querySelector('.stat-label').textContent, card.querySelector('strong').textContent]);
const legend = (element) => [...element.querySelectorAll('.pie-legend li')]
  .map((row) => [row.querySelector('.pie-legend-label').textContent, row.querySelector('.pie-legend-value').textContent]);
const slices = (element) => [...element.querySelectorAll('svg .pie-slice')];
const centre = (element) => [element.querySelector('.pie-centre-value').textContent, element.querySelector('.pie-centre-label').textContent];

describe('the Org Admin Overview', () => {
  it('opens on the canteen at a glance, in five cards', async () => {
    await open();
    const glance = section('Canteen at a glance');
    expect(glance.querySelector('.stats').classList.contains('member-stats'), 'five a row').toBe(true);
    expect(stats(glance)).toEqual([
      ['Active members', '3'],
      ['Manager', 'Karim Mia'],
      ['Active staff', '4'],
      ['Bazar items', '12'],
      ['Subscription', 'Free window'],
    ]);
  });

  it('has no month money section and no detail lists', async () => {
    const { container } = await open();
    expect(screen.queryByRole('heading', { name: 'This month' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Team and lists' })).toBeNull();
    expect(container.querySelector('.facts'), 'the detail lists are charts now').toBeNull();
    expect(container.querySelector('table')).toBeNull();
  });

  it('draws the members as a donut, active against inactive, with the manager term under it', async () => {
    await open();
    const members = section('Members');
    expect(members.closest('.overview-charts'), 'in the charts row').not.toBeNull();
    expect(members.querySelector('.card-head p').textContent).toBe('Manager until 2027-03-31.');
    expect(slices(members)).toHaveLength(2);
    expect(centre(members)).toEqual(['4', 'Total']);
    expect(legend(members)).toEqual([['Active', '3'], ['Inactive', '1']]);
    expect(members.querySelector('svg').getAttribute('aria-label')).toBe('Members: Active 3, Inactive 1.');
  });

  it('draws the active staff by job and the bazar items by category', async () => {
    await open();
    const staff = section('Staff by job');
    expect(legend(staff)).toEqual([['Main chef', '1'], ['Cleaner', '2'], ['Guard', '1']]);
    expect(centre(staff)).toEqual(['4', 'Active']);
    const items = section('Items by category');
    expect(legend(items)).toEqual([['Grocery', '7'], ['Fish', '3'], ['No category', '2']]);
    expect(centre(items)).toEqual(['12', 'Items']);
  });

  it('gives each slice its own colour in a fixed order, its legend swatch matching', async () => {
    await open();
    const items = section('Items by category');
    const tones = slices(items).map((slice) => slice.getAttribute('stroke'));
    expect(tones).toEqual(['var(--series-1)', 'var(--series-2)', 'var(--series-3)']);
    const swatches = [...items.querySelectorAll('.pie-swatch')].map((swatch) => swatch.style.background);
    expect(swatches, 'the legend swatch matches its slice').toEqual(tones);
    for (const slice of slices(items)) {
      const [drawn] = slice.getAttribute('stroke-dasharray').split(' ').map(Number);
      expect(drawn, 'every slice draws something').toBeGreaterThan(0);
    }
  });

  it('folds anything past five slices into Other', async () => {
    const dashboard = DASHBOARD();
    dashboard.overview.bazar.by_category = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((label, index) => ({ label, count: 10 - index }));
    await open({ dashboard });
    const items = section('Items by category');
    expect(legend(items)).toEqual([['A', '10'], ['B', '9'], ['C', '8'], ['D', '7'], ['E', '6'], ['Other', '9']]);
    expect(slices(items).at(-1).getAttribute('stroke')).toBe('var(--series-other)');
  });

  it('shows a slice by its name and count in the centre while it is hovered', async () => {
    await open();
    const staff = section('Staff by job');
    fireEvent.mouseEnter(slices(staff)[1]);
    expect(centre(staff)).toEqual(['2', 'Cleaner']);
    expect(staff.querySelectorAll('.pie-legend li')[1].classList.contains('active'), 'its legend row lights up').toBe(true);
    fireEvent.mouseLeave(slices(staff)[1]);
    expect(centre(staff)).toEqual(['4', 'Active']);
    fireEvent.mouseEnter(staff.querySelectorAll('.pie-legend li')[2]);
    expect(centre(staff), 'hovering a legend row does the same').toEqual(['1', 'Guard']);
  });

  it('draws an empty ring and says so when there is nothing to count', async () => {
    const dashboard = DASHBOARD();
    dashboard.overview.staff = { active: 0, inactive: 0, jobs: [] };
    await open({ dashboard });
    const staff = section('Staff by job');
    expect(slices(staff)).toHaveLength(0);
    expect(staff.querySelector('svg .pie-track')).not.toBeNull();
    expect(centre(staff)).toEqual(['0', 'Active']);
    expect(staff.querySelector('.pie-empty').textContent).toBe('No active staff yet.');
  });

  it('draws the days left of the subscription period as a ring, and nothing under it', async () => {
    await open();
    const subscription = section('Subscription');
    expect(subscription.querySelector('.card-head p').textContent).toBe('Until 2027-01-01.');
    expect(subscription.querySelector('[role="meter"]'), 'no bar any more').toBeNull();
    expect(slices(subscription)).toHaveLength(2);
    expect(slices(subscription).map((slice) => slice.getAttribute('stroke'))).toEqual(['var(--auth-accent)', 'var(--series-other)']);
    expect(centre(subscription)).toEqual(['5', 'Days left']);
    expect(legend(subscription)).toEqual([['Left', '5'], ['Used', '360']]);
    expect(subscription.querySelector('svg').getAttribute('aria-label')).toBe('Subscription: Left 5, Used 360.');
    expect(subscription.querySelector('dl'), 'no paid lines under the ring').toBeNull();
    expect(subscription.textContent).not.toMatch(/Paid so far|Last payment/);
  });

  it('says so in the ring when there is no subscription period', async () => {
    const dashboard = DASHBOARD();
    dashboard.overview.subscription = { starts_on: null, ends_on: null };
    await open({ dashboard });
    const subscription = section('Subscription');
    expect(slices(subscription)).toHaveLength(0);
    expect(centre(subscription)).toEqual(['0', 'Days left']);
    expect(subscription.querySelector('.pie-empty').textContent).toBe('No subscription period yet.');
  });

  it('keeps every muted line under a heading to one short sentence', async () => {
    const { container } = await open({ setup: false });
    const lines = [...container.querySelectorAll('.card-head p')].map((line) => line.textContent);
    expect(lines).toEqual([
      'Setup is not finished yet.',
      'The canteen in five numbers.',
      'Manager until 2027-03-31.',
      'Active staff by job.',
      'Bazar items by category.',
      'Until 2027-01-01.',
      'Open any admin page.',
    ]);
    for (const line of lines) {
      expect(line.match(/[.!?](\s|$)/g), `"${line}" is one sentence`).toHaveLength(1);
      expect(line.length, `"${line}" fits one line`).toBeLessThanOrEqual(28);
    }
  });

  it('reads a dash for the manager and no term when the canteen has none', async () => {
    const dashboard = DASHBOARD();
    dashboard.overview.manager = null;
    await open({ dashboard });
    expect(stats(section('Canteen at a glance'))[1]).toEqual(['Manager', '—']);
    expect(section('Members').querySelector('.card-head p').textContent).toBe('No manager yet.');
  });

  it('reads only since when the manager term has no end date', async () => {
    const dashboard = DASHBOARD();
    dashboard.overview.manager.until = null;
    await open({ dashboard });
    expect(section('Members').querySelector('.card-head p').textContent).toBe('Manager since 2026-12-01.');
  });

  it('has no notices section; the shortcuts close the page, never linking to Monthly Sessions', async () => {
    const { container } = await open();
    expect(screen.queryByRole('heading', { name: 'Latest notices' })).toBeNull();
    expect(container.querySelector('.notices')).toBeNull();
    const shortcuts = section('Go to');
    expect(shortcuts.parentElement.lastElementChild).toBe(shortcuts);
    const links = [...shortcuts.querySelectorAll('a.overview-link')].map((link) => [link.querySelector('strong').textContent, link.getAttribute('href')]);
    expect(links).toEqual([
      ['Members Management', '/admin/members'],
      ['Role Delegation', '/admin/role-delegation'],
      ['Staff Management', '/admin/staff'],
      ['Bazar Management', '/admin/bazar'],
      ['Meal Management', '/admin/meals'],
      ['Notices', '/admin/notices'],
      ['Reports', '/reports'],
    ]);
    for (const link of shortcuts.querySelectorAll('a.overview-link')) {
      expect(link.querySelector('svg'), 'each shortcut has its icon').not.toBeNull();
      expect(link.querySelector('span.muted').textContent.length, 'and one line on what it is for').toBeGreaterThan(0);
    }
    expect(container.querySelector('a[href="/admin/sessions"]')).toBeNull();
  });

  it('asks to finish the setup only while it is not done', async () => {
    await open({ setup: false });
    expect(screen.getByRole('link', { name: 'Go to setup' }).getAttribute('href')).toBe('/admin/setup');
    cleanup();
    await open();
    expect(screen.queryByRole('link', { name: 'Go to setup' })).toBeNull();
  });
});

describe('the Overview fits the window', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

  it('holds the desktop page to the window height, so the window never scrolls', () => {
    const at = css.indexOf('/* the Overview fills the window');
    expect(at, 'the fill-window block exists').toBeGreaterThan(-1);
    const desktop = css.slice(at);
    expect(desktop).toMatch(/\.app-light:has\(\.overview-board\)\s*\{[^}]*height:\s*100vh/);
    expect(desktop).toMatch(/\.content:has\(> \.overview-board\)\s*\{[^}]*overflow:\s*hidden/);
  });

  it('keeps each muted line on one line, cut short rather than wrapped', () => {
    expect(css).toMatch(/\.overview-board \.card-head p\s*\{[^}]*white-space:\s*nowrap/);
  });
});
