// @vitest-environment jsdom
// The manager's fixed costs: a cost marked as the subscription share is split across the members like
// the others, and its amount goes into the Org Admin's subscription fund.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import FixedCosts from '../pages/FixedCosts';

const SESSION = {
  user: { id: 2, name: 'Karim', role: 'MANAGER', canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  role: 'MANAGER',
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/manager/dashboard',
  subscription: null,
};

const reply = (status, body) => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });

let calls;
let costs;

function serve() {
  calls = [];
  globalThis.fetch = vi.fn((url, init = {}) => {
    const path = String(url).replace(/^.*\/api/, '');
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ path, method, body });
    if (path === '/auth/me') return reply(200, SESSION);
    if (path === '/fixed-costs' && method === 'GET') {
      return reply(200, {
        session: { id: 9, month_year: '2026-12', status: 'OPEN', days_in_session: 31 },
        fixed_costs: costs,
        total_monthly_fixed_costs: costs.reduce((sum, cost) => sum + cost.monthly_amount, 0),
        active_members: 4,
      });
    }
    if (path === '/fixed-costs' && method === 'POST') {
      costs = [...costs, { id: costs.length + 10, title: body.title, monthly_amount: body.monthly_amount, is_subscription: Boolean(body.is_subscription), daily_per_member_share: 1 }];
      return reply(201, { fixed_cost: costs.at(-1) });
    }
    return reply(404, { message: 'Not found' });
  });
}

const settle = () => new Promise((done) => setTimeout(done, 0));

beforeEach(() => {
  costs = [
    { id: 1, title: 'Cook salary', monthly_amount: 3100, is_subscription: false, daily_per_member_share: 25 },
    { id: 2, title: 'Software subscription', monthly_amount: 1000, is_subscription: true, daily_per_member_share: 8.06 },
  ];
  window.localStorage.setItem('canteen.token', 'test-token');
  serve();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function open() {
  render(h(MemoryRouter, null, h(AuthProvider, null, h(FixedCosts))));
  await waitFor(() => expect(screen.getByText('Cook salary')).toBeTruthy());
}

describe('the manager fixed costs page', () => {
  it('tags the subscription share in the list, and only that row', async () => {
    await open();
    const rows = [...document.querySelectorAll('tbody tr')];
    expect(rows[0].querySelector('.cost-tag')).toBeNull();
    expect(rows[1].querySelector('.cost-tag').textContent).toBe('Subscription');
  });

  it('reads the total and the session days the api sends', async () => {
    await open();
    // 4100 ÷ 4 members ÷ 31 days
    expect(screen.getByText(/Total ৳ 4,100\.00 ÷ 4 active members ÷ 31 days = ৳ 33\.06 per member per day/)).toBeTruthy();
  });

  it('sends a cost marked as the subscription share, and a plain one unmarked', async () => {
    await open();
    const box = screen.getByLabelText("Subscription share — goes to the Org Admin's fund");
    expect(box.getAttribute('type')).toBe('checkbox');

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'January subscription' } });
    fireEvent.change(screen.getByLabelText('Monthly amount'), { target: { value: '1000' } });
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Add fixed cost' }));
    await act(settle);
    await act(settle);
    expect(calls.find((call) => call.method === 'POST').body).toEqual({ title: 'January subscription', monthly_amount: 1000, is_subscription: true });
    expect(screen.getByLabelText("Subscription share — goes to the Org Admin's fund").checked, 'the box clears after adding').toBe(false);

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Gas' } });
    fireEvent.change(screen.getByLabelText('Monthly amount'), { target: { value: '800' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add fixed cost' }));
    await act(settle);
    expect(calls.filter((call) => call.method === 'POST')[1].body.is_subscription).toBe(false);
  });
});
