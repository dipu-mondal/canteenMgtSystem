// @vitest-environment jsdom
// The Reports page: one tile per report, an options sheet per tile, and a print preview on a page
// of its own. The Org Admin's payments to the software company are one of those reports; the
// manager never sees that tile and their page never asks for the billing.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import ReportPrint from '../pages/ReportPrint';
import Reports from '../pages/Reports';

const session = (role) => ({
  user: { id: 1, name: 'Ruma Akter', role, canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  // the api carries the role only under `user`, as it does here
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/admin/dashboard',
  subscription: null,
});

const reply = (status, body) => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });

let calls;
let history;

const CONTEXT = {
  canteen: { name: 'Green Leaf Canteen', address: '12 Lake Road', area: 'Dhanmondi, Dhaka', phone: '+8801700000000', email: 'info@greenleaf.test', logo: null },
  months: [{ month_year: '2026-12', status: 'OPEN' }, { month_year: '2026-11', status: 'CLOSED' }],
  people: [{ id: 7, name: 'Nadia Islam', role: 'MEMBER', status: 'ACTIVE' }],
};

function serve(role) {
  calls = [];
  globalThis.fetch = vi.fn((url) => {
    const path = String(url).replace(/^.*\/api/, '');
    calls.push(path);
    if (path === '/auth/me') return reply(200, session(role));
    if (path === '/reports/context') return reply(200, CONTEXT);
    if (path.startsWith('/reports/canteen')) {
      return reply(200, {
        summary: { month_year: '2026-11', status: 'CLOSED', members: [
          { user_id: 7, user_name: 'Nadia Islam', opening_balance: 0, total_deposits: 1000, meal_cost: 1200, fixed_cost_share: 100, carry_over_credit: 0, total_payable: 1300, net_balance: -300 },
        ] },
        bazar: [],
      });
    }
    if (path === '/admin/billing') return reply(200, { billing: { history }, subscription: {}, fund: {} });
    return reply(404, { message: 'Not found' });
  });
}

beforeEach(() => {
  history = [
    { id: 3, amount: 500, method: 'CASH', transaction_ref: null, paid_at: '2026-11-30T10:00:00+00:00', period_start: '2027-12-21', period_end: '2028-01-21' },
    { id: 2, amount: 1000, method: 'ONLINE', transaction_ref: 'BKASH-8812', paid_at: '2026-10-31T10:00:00+00:00', period_start: '2027-11-21', period_end: '2027-12-21' },
  ];
  window.localStorage.setItem('canteen.token', 'test-token');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function open(role, path = '/reports') {
  serve(role);
  render(h(AuthProvider, null, h(MemoryRouter, { initialEntries: [path] }, h(Routes, null,
    h(Route, { path: '/reports', element: h(Reports) }),
    h(Route, { path: '/reports/print/:type', element: h(ReportPrint) }),
  ))));
}

const tileNames = () => screen.getAllByRole('button', { name: / report$/ }).map((tile) => tile.getAttribute('aria-label'));

describe('the Reports page', () => {
  it('offers the Org Admin every canteen report as a tile, payments included', async () => {
    open('ORG_ADMIN');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Subscription Payments report' })).toBeTruthy());
    expect(tileNames()).toEqual([
      'Monthly Summary report', 'Member Statements report', 'Deposits report', 'Bazar Expenses report', 'Fixed Costs report',
      'Meals report', 'Member Roster report', 'Staff List report', 'Subscription Payments report',
    ]);
  });

  it('shows the manager no admin-only tile and never asks for the billing', async () => {
    open('MANAGER');
    await waitFor(() => expect(screen.getByRole('button', { name: 'My Statement report' })).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Subscription Payments report' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Staff List report' })).toBeNull();
    expect(calls).not.toContain('/admin/billing');
  });

  it('opens the options sheet on a tile and generates the print preview with the picked options', async () => {
    open('ORG_ADMIN');
    fireEvent.click(await screen.findByRole('button', { name: 'Member Statements report' }));
    const sheet = await screen.findByRole('dialog', { name: 'Member Statements options' });
    await waitFor(() => expect(within(sheet).getByRole('option', { name: 'November 2026 (closed)' })).toBeTruthy());

    fireEvent.change(within(sheet).getByLabelText('Month'), { target: { value: '2026-11' } });
    fireEvent.change(within(sheet).getByLabelText('Balance'), { target: { value: 'DUE' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Generate report' }));

    const paper = await screen.findByRole('article', { name: 'Member Statements report' });
    expect(calls).toContain('/reports/canteen?month=2026-11');
    expect(within(paper).getByText('Green Leaf Canteen')).toBeTruthy();
    expect(within(paper).getByText('November 2026')).toBeTruthy();
    expect(within(paper).getByText('Due only')).toBeTruthy();
    expect(within(paper).getAllByText('Nadia Islam').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Print' })).toBeTruthy();
  });

  it('refuses a day range that runs backwards', async () => {
    open('ORG_ADMIN');
    fireEvent.click(await screen.findByRole('button', { name: 'Bazar Expenses report' }));
    const sheet = await screen.findByRole('dialog', { name: 'Bazar Expenses options' });
    fireEvent.change(within(sheet).getByLabelText('From date'), { target: { value: '2026-12-20' } });
    fireEvent.change(within(sheet).getByLabelText('To date'), { target: { value: '2026-12-05' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Generate report' }));
    expect(within(sheet).getByText('The From date must be on or before the To date.')).toBeTruthy();
  });
});

describe('the subscription payments report', () => {
  it('prints every payment to the software company, newest first, with a total', async () => {
    open('ORG_ADMIN', '/reports/print/payments');
    const paper = await screen.findByRole('article', { name: 'Subscription Payments report' });
    await waitFor(() => expect(paper.querySelectorAll('tbody tr').length).toBe(2));
    expect([...paper.querySelectorAll('thead th')].map((cell) => cell.textContent)).toEqual(['Sl', 'Paid on', 'Method', 'Reference', 'Covers', 'Amount']);
    expect([...paper.querySelectorAll('tbody tr')].map((row) => [...row.cells].map((cell) => cell.textContent))).toEqual([
      ['1', '2026-11-30', 'Cash', '—', '2027-12-21 → 2028-01-21', '৳ 500.00'],
      ['2', '2026-10-31', 'Online', 'BKASH-8812', '2027-11-21 → 2027-12-21', '৳ 1,000.00'],
    ]);
    expect(paper.querySelector('tfoot').textContent).toContain('৳ 1,500.00');
  });

  it('says so when the Org Admin has paid nothing yet', async () => {
    history = [];
    open('ORG_ADMIN', '/reports/print/payments');
    const paper = await screen.findByRole('article', { name: 'Subscription Payments report' });
    await waitFor(() => expect(within(paper).getByText('No payment to the software company yet.')).toBeTruthy());
  });

  it('is not open to the manager', async () => {
    open('MANAGER', '/reports/print/payments');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Not available' })).toBeTruthy());
    expect(calls).not.toContain('/admin/billing');
  });
});
