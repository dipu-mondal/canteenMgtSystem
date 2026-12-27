// @vitest-environment jsdom
// The Reports page: one tile per report, an options sheet per tile, and a print preview on a page
// of its own. The Org Admin's period reports (transactions, subscription payments, manager
// history, user additions and releases, staff tenure) come first, each between a From and a To
// day; the manager never sees them and their page never asks for them.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import { isoDay } from '../lib/reportCatalog';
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
let payments;

const CONTEXT = {
  canteen: { name: 'Green Leaf Canteen', address: '12 Lake Road', area: 'Dhanmondi, Dhaka', phone: '+8801700000000', email: 'info@greenleaf.test', logo: null },
  months: [{ month_year: '2026-12', status: 'OPEN' }, { month_year: '2026-11', status: 'CLOSED' }],
  people: [{ id: 7, name: 'Nadia Islam', role: 'MEMBER', status: 'ACTIVE' }],
  staff: [{ id: 21, name: 'Abdul Karim', job_label: 'Main chef', status: 'ACTIVE' }],
};

const PERIOD = { from: '2026-06-01', to: '2026-06-30' };

const ANSWERS = {
  '/reports/transactions': () => ({
    ...PERIOD,
    rows: [
      { date: '2026-06-01', type: 'RECEIVED', party: 'Sabbir Ahmed', description: 'Share for 2026-06', method: '—', reference: null, in: 100, out: 0, balance: 150 },
      { date: '2026-06-08', type: 'PAID', party: 'Software company', description: 'Covers 2026-06-21 → 2026-07-21', method: 'Online', reference: 'BK-77', in: 0, out: 120, balance: 30 },
    ],
    totals: { count: 2, opening: 50, in: 100, out: 120, closing: 30 },
  }),
  '/reports/payments': () => ({
    ...PERIOD,
    rows: payments,
    totals: { count: payments.length, cash: 500, online: 1000, amount: payments.reduce((total, row) => total + row.amount, 0) },
  }),
  '/reports/managers': () => ({
    ...PERIOD,
    rows: [
      { user_id: 3, name: 'Sabbir Ahmed', phone: '0171', started_on: '2026-01-01', ended_on: '2026-06-14', planned_end_on: null, status: 'ENDED', days_in_period: 14 },
      { user_id: 4, name: 'Nusrat Jahan', phone: '0172', started_on: '2026-06-15', ended_on: null, planned_end_on: null, status: 'CURRENT', days_in_period: 16 },
    ],
    totals: { managers: 2, terms: 2 },
  }),
  '/reports/roster-changes': () => ({
    ...PERIOD,
    rows: [
      { user_id: 9, name: 'Tanvir Islam', login_id: 'tanvir', role: 'MEMBER', phone: '0173', added_on: '2026-06-03', released_on: null },
      { user_id: 7, name: 'Nadia Islam', login_id: 'nadia', role: 'MEMBER', phone: '0174', added_on: '2025-11-02', released_on: '2026-06-20' },
    ],
    totals: { added: 1, released: 1, net: 0 },
  }),
  '/reports/staff-tenure': () => ({
    ...PERIOD,
    rows: [
      { id: 21, name: 'Abdul Karim', job_label: 'Main chef', phone: '0171', joined_on: '2025-03-01', left_on: null, status: 'ACTIVE', tenure: { years: 1, months: 3, days: 9 }, tenure_days: 467, days_in_period: 30, monthly_salary: 12000 },
    ],
    totals: { staff: 1, days_in_period: 30 },
  }),
};

function serve(role) {
  calls = [];
  globalThis.fetch = vi.fn((url) => {
    const path = String(url).replace(/^.*\/api/, '');
    calls.push(path);
    const bare = path.split('?')[0];
    if (path === '/auth/me') return reply(200, session(role));
    if (path === '/reports/context') return reply(200, CONTEXT);
    if (bare === '/reports/canteen') {
      return reply(200, {
        summary: { month_year: '2026-11', status: 'CLOSED', members: [
          { user_id: 7, user_name: 'Nadia Islam', opening_balance: 0, total_deposits: 1000, meal_cost: 1200, fixed_cost_share: 100, carry_over_credit: 0, total_payable: 1300, net_balance: -300 },
        ] },
        bazar: [],
      });
    }
    if (ANSWERS[bare]) return reply(200, ANSWERS[bare]());
    return reply(404, { message: 'Not found' });
  });
}

beforeEach(() => {
  payments = [
    { id: 2, amount: 1000, method: 'ONLINE', transaction_ref: 'BKASH-8812', paid_at: '2026-06-02', period_start: '2027-11-21', period_end: '2027-12-21' },
    { id: 3, amount: 500, method: 'CASH', transaction_ref: null, paid_at: '2026-06-30', period_start: '2027-12-21', period_end: '2028-01-21' },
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
const cells = (paper) => [...paper.querySelectorAll('tbody tr')].map((row) => [...row.cells].map((cell) => cell.textContent));
const heads = (paper) => [...paper.querySelectorAll('thead th')].map((cell) => cell.textContent);

describe('the Reports page', () => {
  it('gives the Org Admin the five period reports and nothing else', async () => {
    open('ORG_ADMIN');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Staff Tenure report' })).toBeTruthy());
    expect(screen.getByRole('heading', { name: 'Period reports' })).toBeTruthy();
    expect(tileNames()).toEqual([
      'Transaction History report', 'Subscription Payments report', 'Manager History report', 'User Addition & Release report', 'Staff Tenure report',
    ]);
    // the monthly financial and operations reports are the manager's
    expect(screen.queryByRole('heading', { name: 'Financial reports' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Operations reports' })).toBeNull();
  });

  it('keeps the monthly financial and operations reports for the manager', async () => {
    open('MANAGER');
    await waitFor(() => expect(screen.getByRole('button', { name: 'My Statement report' })).toBeTruthy());
    expect(tileNames()).toEqual([
      'Monthly Summary report', 'Member Statements report', 'Deposits report', 'Bazar Expenses report', 'Fixed Costs report',
      'My Statement report', 'Meals report',
    ]);
  });

  it('shows the manager no period report and never asks for one', async () => {
    open('MANAGER');
    await waitFor(() => expect(screen.getByRole('button', { name: 'My Statement report' })).toBeTruthy());
    expect(screen.queryByRole('heading', { name: 'Period reports' })).toBeNull();
    for (const name of ['Transaction History', 'Subscription Payments', 'Manager History', 'User Addition & Release', 'Staff Tenure']) {
      expect(screen.queryByRole('button', { name: `${name} report` })).toBeNull();
    }
    expect(calls.some((path) => /^\/(admin|reports\/(transactions|payments|managers|roster-changes|staff-tenure))/.test(path))).toBe(false);
  });

  it('opens the options sheet on a tile and generates the print preview with the picked options', async () => {
    open('MANAGER');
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

  it('opens a period report on this month up to today, with both days required', async () => {
    open('ORG_ADMIN');
    fireEvent.click(await screen.findByRole('button', { name: 'Transaction History report' }));
    const sheet = await screen.findByRole('dialog', { name: 'Transaction History options' });
    const now = new Date();
    const from = within(sheet).getByLabelText('From date');
    const to = within(sheet).getByLabelText('To date');
    expect(from.value).toBe(isoDay(new Date(now.getFullYear(), now.getMonth(), 1)));
    expect(to.value).toBe(isoDay(now));
    expect(from.required && to.required).toBe(true);

    fireEvent.change(from, { target: { value: '2026-06-01' } });
    fireEvent.change(to, { target: { value: '2026-06-30' } });
    fireEvent.change(within(sheet).getByLabelText('Transaction type'), { target: { value: 'PAID' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Generate report' }));

    await screen.findByRole('article', { name: 'Transaction History report' });
    expect(calls).toContain('/reports/transactions?from=2026-06-01&to=2026-06-30&type=PAID');
  });

  it('opens the yearly period reports on 1 January, and lists the staff to pick from', async () => {
    open('ORG_ADMIN');
    fireEvent.click(await screen.findByRole('button', { name: 'Staff Tenure report' }));
    const sheet = await screen.findByRole('dialog', { name: 'Staff Tenure options' });
    expect(within(sheet).getByLabelText('From date').value).toBe(`${new Date().getFullYear()}-01-01`);
    await waitFor(() => expect(within(sheet).getByRole('option', { name: 'Abdul Karim · Main chef' })).toBeTruthy());

    fireEvent.change(within(sheet).getByLabelText('Staff member'), { target: { value: '21' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Generate report' }));
    await screen.findByRole('article', { name: 'Staff Tenure report' });
    expect(calls.some((path) => path.startsWith('/reports/staff-tenure?') && path.endsWith('&staff_id=21'))).toBe(true);
  });

  it('refuses a day range that runs backwards', async () => {
    open('ORG_ADMIN');
    fireEvent.click(await screen.findByRole('button', { name: 'Transaction History report' }));
    const sheet = await screen.findByRole('dialog', { name: 'Transaction History options' });
    fireEvent.change(within(sheet).getByLabelText('From date'), { target: { value: '2026-12-20' } });
    fireEvent.change(within(sheet).getByLabelText('To date'), { target: { value: '2026-12-05' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Generate report' }));
    expect(within(sheet).getByText('The From date must be on or before the To date.')).toBeTruthy();
  });
});

describe('the period reports in print', () => {
  const query = '?from=2026-06-01&to=2026-06-30';

  it('prints the subscription fund as day, from or to whom, in, out and balance, from the opening balance', async () => {
    open('ORG_ADMIN', `/reports/print/transactions${query}`);
    const paper = await screen.findByRole('article', { name: 'Transaction History report' });
    expect(within(paper).getByText('01 Jun 2026 – 30 Jun 2026')).toBeTruthy();
    // no summary cards on any report
    expect(paper.querySelector('.report-figure, .report-figures')).toBeNull();
    expect(heads(paper)).toEqual(['Date', 'From / to', 'In', 'Out', 'Balance']);
    expect(cells(paper)).toEqual([
      ['2026-06-01', 'Opening balance', '', '', '৳ 50.00'],
      ['2026-06-01', 'Sabbir Ahmed', '৳ 100.00', '', '৳ 150.00'],
      ['2026-06-08', 'Software company', '', '৳ 120.00', '৳ 30.00'],
    ]);
    expect([...paper.querySelector('tfoot tr').cells].map((cell) => cell.textContent)).toEqual(['', 'Total', '৳ 100.00', '৳ 120.00', '৳ 30.00']);
  });

  it('prints the subscription payments of the period with a total', async () => {
    open('ORG_ADMIN', `/reports/print/payments${query}`);
    const paper = await screen.findByRole('article', { name: 'Subscription Payments report' });
    expect(calls).toContain('/reports/payments?from=2026-06-01&to=2026-06-30');
    expect(heads(paper)).toEqual(['Sl', 'Paid on', 'Method', 'Reference', 'Covers', 'Amount']);
    expect(cells(paper)).toEqual([
      ['1', '2026-06-02', 'Online', 'BKASH-8812', '2027-11-21 → 2027-12-21', '৳ 1,000.00'],
      ['2', '2026-06-30', 'Cash', '—', '2027-12-21 → 2028-01-21', '৳ 500.00'],
    ]);
    expect(paper.querySelector('tfoot').textContent).toContain('৳ 1,500.00');
  });

  it('says so when nothing was paid in the period', async () => {
    payments = [];
    open('ORG_ADMIN', `/reports/print/payments${query}`);
    const paper = await screen.findByRole('article', { name: 'Subscription Payments report' });
    expect(within(paper).getByText('No payment to the software company in this period.')).toBeTruthy();
  });

  it('prints each manager term, the running one as Present', async () => {
    open('ORG_ADMIN', `/reports/print/managers${query}`);
    const paper = await screen.findByRole('article', { name: 'Manager History report' });
    expect(cells(paper)).toEqual([
      ['1', 'Sabbir Ahmed', '0171', '2026-01-01', '2026-06-14', '14', 'Ended'],
      ['2', 'Nusrat Jahan', '0172', '2026-06-15', 'Present', '16', 'Current'],
    ]);
  });

  it('prints each account once with the day it was added and the day it was released', async () => {
    open('ORG_ADMIN', `/reports/print/roster-changes${query}`);
    const paper = await screen.findByRole('article', { name: 'User Addition & Release report' });
    expect(cells(paper)).toEqual([
      ['1', 'Tanvir Islam', 'tanvir', 'Member', '0173', '2026-06-03', '—'],
      ['2', 'Nadia Islam', 'nadia', 'Member', '0174', '2025-11-02', '2026-06-20'],
    ]);
  });

  it('prints the staff tenure of the picked staff member without a box naming them', async () => {
    open('ORG_ADMIN', `/reports/print/staff-tenure${query}&staff=21`);
    const paper = await screen.findByRole('article', { name: 'Staff Tenure report' });
    expect(within(paper).queryByText('Staff member')).toBeNull();
    expect(paper.querySelector('.report-meta')).toBeNull();
    expect(cells(paper)).toEqual([
      ['1', 'Abdul Karim', 'Main chef', '2025-03-01', 'Working', '1 y 3 m 9 d', '30', '৳ 12,000.00'],
    ]);
  });

  it('does not print a monthly report for the Org Admin', async () => {
    open('ORG_ADMIN', '/reports/print/statements?month=2026-11');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Not available' })).toBeTruthy());
    expect(calls.some((path) => path.startsWith('/reports/canteen'))).toBe(false);
  });

  it('heads every page with the report, when and by whom, and foots it with only the page number', async () => {
    open('ORG_ADMIN', `/reports/print/managers${query}`);
    const paper = await screen.findByRole('article', { name: 'Manager History report' });
    const head = [...paper.querySelectorAll('.report-running-head span')].map((cell) => cell.textContent);
    expect(head[0]).toBe('Manager History Report');
    expect(head[1]).toMatch(/^Generated on \d{2} \w{3} \d{4}, \d{2}:\d{2}$/);
    expect(head[2]).toBe('Generated by ORG ADMIN');
    expect(paper.querySelector('.report-running-foot').textContent).toBe('Page 1');
    // on paper the same three lines and the page number print in the margins of every page
    const page = document.head.querySelector('style[data-report-running-head]').textContent;
    expect(page).toContain('@top-left { content: "Manager History Report"');
    expect(page).toContain('@top-right { content: "Generated by ORG ADMIN"');
    expect(page).toContain('@bottom-center { content: "Page " counter(page) " of " counter(pages)');
    // nothing else in the margins or the body says when or by whom
    expect(within(paper).queryByText('Generated on')).toBeNull();
    expect(paper.querySelector('.report-footline')).toBeNull();
    // and no signature lines at the foot of the sheet
    expect(paper.querySelector('.report-signatures')).toBeNull();
  });

  it('is not open to the manager', async () => {
    open('MANAGER', `/reports/print/payments${query}`);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Not available' })).toBeTruthy());
    expect(calls.some((path) => path.startsWith('/reports/payments'))).toBe(false);
  });
});
