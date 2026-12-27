// @vitest-environment jsdom
// One-shot smoke run: every page mounts without throwing, with the api answering with empty data.
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Advertisements from '../pages/Advertisements';
import AdminDashboard from '../pages/AdminDashboard';
import AdminSetup from '../pages/AdminSetup';
import Bazar from '../pages/Bazar';
import Billing from '../pages/Billing';
import Bookings from '../pages/Bookings';
import Canteens from '../pages/Canteens';
import CreateCanteen from '../pages/CreateCanteen';
import Deposits from '../pages/Deposits';
import DesignLab from '../pages/DesignLab';
import FirstLoginSetup from '../pages/FirstLoginSetup';
import FixedCosts from '../pages/FixedCosts';
import Ledger from '../pages/Ledger';
import Login from '../pages/Login';
import MealManagement from '../pages/MealManagement';
import Meals from '../pages/Meals';
import MemberDeposits from '../pages/MemberDeposits';
import Members from '../pages/Members';
import Notices from '../pages/Notices';
import Reports from '../pages/Reports';
import Revenue from '../pages/Revenue';
import SuperAdminDashboard from '../pages/SuperAdminDashboard';

/** Every response is a shape each page reads without a key of its own missing. */
const ANSWERS = {
  '/api/auth/me': { user: { name: 'Smoke', canteen_name: 'Smoke canteen' }, role: 'SUPER_ADMIN' },
  '/api/admin/setup': { canteen: {} },
  dashboard: { stats: {}, billing: {}, notices: [] },
  canteens: { canteens: [] },
  revenue: { revenue: {} },
  advertisements: { advertisements: [] },
  notices: { notices: [] },
  'meal-settings': { slots: {}, advance_booking_days: 7, session: null },
  sessions: { sessions: [] },
  users: { users: [] },
  bazar: { expenses: [] },
  deposits: { deposits: [] },
  members: { members: [] },
  'fixed-costs': { fixed_costs: [] },
  meals: { bookings: [], summary: {}, session: {} },
  'member/session': { session: {}, enabled_slots: [], bookings: [], statement: {} },
  'member/deposits': { deposits: [], statement: {} },
  'member/ledger': { statement: {}, bookings: [], deposits: [] },
  billing: { billing: {}, subscription: {} },
  reports: { summary: {}, bazar: [], statements: [] },
};

const answerFor = (url) => {
  const key = Object.keys(ANSWERS).find((name) => url.includes(name));
  return ANSWERS[key] ?? {};
};

afterEach(cleanup);

describe('every page mounts', () => {
  const PAGES = [
    ['Login', Login, '/login'],
    ['CreateCanteen', CreateCanteen, '/create-canteen'],
    ['FirstLoginSetup', FirstLoginSetup, '/first-login-setup'],
    ['DesignLab', DesignLab, '/design-lab'],
    ['AdminDashboard', AdminDashboard, '/admin/dashboard'],
    ['AdminSetup', AdminSetup, '/admin/setup'],
    ['Members', Members, '/admin/members'],
    ['Billing', Billing, '/admin/billing'],
    ['Advertisements', Advertisements, '/admin/advertisements'],
    ['Notices', Notices, '/admin/notices'],
    ['MealManagement', MealManagement, '/admin/meals'],
    ['Meals', Meals, '/manager/meals'],
    ['Bazar', Bazar, '/manager/bazar'],
    ['Deposits', Deposits, '/manager/deposits'],
    ['FixedCosts', FixedCosts, '/manager/fixed-costs'],
    ['Bookings', Bookings, '/member/bookings'],
    ['Ledger', Ledger, '/member/ledger'],
    ['MemberDeposits', MemberDeposits, '/member/deposits'],
    ['Reports', Reports, '/reports'],
    ['SuperAdminDashboard', SuperAdminDashboard, '/super-admin/dashboard'],
    ['Canteens', Canteens, '/super-admin/canteens'],
    ['Revenue', Revenue, '/super-admin/revenue'],
  ];

  for (const [name, Page, path] of PAGES) {
    it(name, async () => {
      globalThis.fetch = vi.fn((url) => {
        const body = answerFor(String(url));
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(body)) });
      });

      const { container } = render(
        h(AuthProvider, null, h(MemoryRouter, { initialEntries: [path] }, h(Page, { scope: 'PLATFORM', kind: 'canteen' }))),
      );

      await new Promise((settle) => setTimeout(settle, 30));
      expect(container.childElementCount, `${name} rendered something`).toBeGreaterThan(0);
      expect(screen, `${name} did not fall into an error page`).toBeTruthy();
    });
  }
});
