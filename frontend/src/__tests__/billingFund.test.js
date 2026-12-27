// @vitest-environment jsdom
// The Org Admin's Subscription page is the subscription fund: what the manager sets aside comes in,
// the Org Admin pays the software company out of it, and never more than it holds.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Billing from '../pages/Billing';

const SESSION = {
  user: { id: 1, name: 'Ruma Akter', role: 'ORG_ADMIN', canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  role: 'ORG_ADMIN',
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/admin/dashboard',
  subscription: null,
};

const FUND = () => ({
  received: 2000,
  paid: 500,
  balance: 1500,
  entries: [
    { date: '2026-12-20', kind: 'OUT', label: 'Paid to the software company', amount: 500, balance: 1500 },
    { date: '2026-12-01', kind: 'IN', label: 'Subscription share · 2026-12', amount: 1000, balance: 2000 },
    { date: '2026-11-01', kind: 'IN', label: 'Subscription share · 2026-11', amount: 1000, balance: 1000 },
  ],
});

const reply = (status, body) => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });

let calls;
let fund;
let billing;

function serve() {
  calls = [];
  globalThis.fetch = vi.fn((url, init = {}) => {
    const path = String(url).replace(/^.*\/api/, '');
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ path, method, body });
    if (path === '/auth/me') return reply(200, SESSION);
    if (path === '/admin/billing') {
      return reply(200, {
        billing,
        subscription: { subscription_status: 'FREE', reports_blocked: false },
        fund,
      });
    }
    if (path === '/admin/billing/pay') {
      fund = { ...fund, paid: fund.paid + body.amount, balance: fund.balance - body.amount };
      return reply(201, { fund });
    }
    return reply(404, { message: 'Not found' });
  });
}

const settle = () => new Promise((done) => setTimeout(done, 0));
const section = (title) => screen.getByRole('heading', { name: title }).closest('section');
const stats = () => [...section('Subscription fund').querySelectorAll('.stat')].map((stat) => [stat.querySelector('.stat-label').textContent, stat.querySelector('strong').textContent]);
const posts = () => calls.filter((call) => call.path === '/admin/billing/pay');

beforeEach(() => {
  fund = FUND();
  billing = { expires_at: '2027-12-21T09:32:26+00:00', history: [] };
  window.localStorage.setItem('canteen.token', 'test-token');
  serve();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function open() {
  render(h(MemoryRouter, null, h(AuthProvider, null, h(Billing))));
  await waitFor(() => expect(screen.getByText('Subscription share · 2026-12')).toBeTruthy());
}

const sheet = () => document.querySelector('.member-modal');
const field = (label) => within(sheet()).getByLabelText(label);

function openSheet() {
  fireEvent.click(within(section('Pay the software company')).getByRole('button', { name: 'Pay from fund' }));
}

async function pay(amount) {
  openSheet();
  fireEvent.change(field('Amount'), { target: { value: String(amount) } });
  fireEvent.click(within(sheet()).getByRole('button', { name: 'Pay now' }));
  await act(settle);
  await act(settle);
}

describe('the Org Admin subscription fund', () => {
  it('sums the fund up in four cards', async () => {
    await open();
    expect(stats()).toEqual([
      ['Balance', '৳ 1,500.00'],
      ['Received', '৳ 2,000.00'],
      ['Paid out', '৳ 500.00'],
      ['Covered until', '2027-12-21'],
    ]);
  });

  it('reads a fund below zero as the amount it is short by', async () => {
    fund = { ...FUND(), paid: 2500, balance: -500 };
    await open();
    expect(stats()[0]).toEqual(['Balance', 'Short by ৳ 500.00']);
  });

  it('reads the end of the free year as the cover while nothing has been paid', async () => {
    billing = { expires_at: null, free_until: '2027-06-30T00:00:00+00:00', history: [] };
    await open();
    expect(stats()[3]).toEqual(['Covered until', '2027-06-30']);
  });

  it('lists every entry with its in, out and running balance', async () => {
    await open();
    const table = section('Fund statement');
    expect([...table.querySelectorAll('thead th')].map((cell) => cell.textContent)).toEqual(['Date', 'Entry', 'In', 'Out', 'Balance']);
    expect([...table.querySelectorAll('tbody tr')].map((row) => [...row.cells].map((cell) => cell.textContent))).toEqual([
      ['2026-12-20', 'Paid to the software company', '—', '৳ 500.00', '৳ 1,500.00'],
      ['2026-12-01', 'Subscription share · 2026-12', '৳ 1,000.00', '—', '৳ 2,000.00'],
      ['2026-11-01', 'Subscription share · 2026-11', '৳ 1,000.00', '—', '৳ 1,000.00'],
    ]);
  });

  it('scrolls the statement inside its own card, newest entry first, and keeps no payment history here', async () => {
    await open();
    const wrap = section('Fund statement').querySelector('.table-wrap');
    expect(wrap.classList.contains('table-scroll'), 'the table scrolls, not the page').toBe(true);
    const dates = [...wrap.querySelectorAll('tbody tr')].map((row) => row.cells[0].textContent);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(screen.queryByRole('heading', { name: 'Payment history' })).toBeNull();
  });

  it('keeps only the Pay from fund button on the page, and opens the payment sheet from it', async () => {
    await open();
    const card = section('Pay the software company');
    expect(card.querySelector('form'), 'no form on the page').toBeNull();
    expect(within(card).getByText('Up to ৳ 1,500.00 from the fund.')).toBeTruthy();
    expect(sheet()).toBeNull();
    openSheet();
    expect(sheet().getAttribute('aria-label')).toBe('Payment');
    expect(within(sheet()).getByRole('heading', { name: 'Pay the software company' })).toBeTruthy();
    expect(within(sheet()).getByText('Fund balance: ৳ 1,500.00')).toBeTruthy();
    expect(field('Amount').getAttribute('type')).toBe('number');
    expect(field('Months covered').value).toBe('1');
    expect(field('Gateway reference').tagName).toBe('INPUT');
  });

  it('opens a hint from each field icon, above the sheet, and closes it alone', async () => {
    await open();
    openSheet();
    for (const [icon, title] of [
      ['HINT FOR PAYMENT AMOUNT help', 'HINT FOR PAYMENT AMOUNT'],
      ['HINT FOR MONTHS COVERED help', 'HINT FOR MONTHS COVERED'],
      ['HINT FOR GATEWAY REFERENCE help', 'HINT FOR GATEWAY REFERENCE'],
    ]) {
      fireEvent.click(within(sheet()).getByRole('button', { name: icon }));
      const hint = screen.getByRole('dialog', { name: title });
      expect(hint.querySelectorAll('li').length).toBeGreaterThan(0);
      fireEvent.click(within(hint).getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog', { name: title })).toBeNull();
      expect(sheet(), 'the payment sheet stays open').not.toBeNull();
    }
  });

  it('marks an amount over the balance, sends nothing, and clears the mark on change', async () => {
    await open();
    await pay(1500.01);
    expect(posts()).toEqual([]);
    expect(field('Amount').getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field('Amount'), { target: { value: '1500' } });
    expect(field('Amount').getAttribute('aria-invalid')).toBe('false');
  });

  it('pays up to the balance from the sheet, closes it and shows the new balance', async () => {
    await open();
    await pay(1500);
    expect(posts()).toHaveLength(1);
    expect(posts()[0].body).toEqual({ amount: 1500, months: 1, transaction_ref: null });
    await waitFor(() => expect(stats()[0]).toEqual(['Balance', '৳ 0.00']));
    expect(sheet()).toBeNull();
  });

  it('opens every payment sheet clean', async () => {
    await open();
    openSheet();
    fireEvent.change(field('Amount'), { target: { value: '99999' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Pay now' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Close the payment sheet' }));
    openSheet();
    expect(field('Amount').value).toBe('');
    expect(field('Amount').getAttribute('aria-invalid')).toBe('false');
  });

  it('cannot open the sheet while the fund is empty', async () => {
    fund = { ...FUND(), paid: 2000, balance: 0 };
    await open();
    expect(within(section('Pay the software company')).getByRole('button', { name: 'Pay from fund' }).disabled).toBe(true);
  });
});
