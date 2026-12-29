// @vitest-environment jsdom
// My Ledger: a summary of the month, the statement worked out line by line (what came in, what
// went out, and the net balance it leaves, Credit or Due) beside what today costs, then the
// session's meals — the list the server now sends with the ledger — and deposits, each in its own
// searchable table.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import Ledger from '../pages/Ledger';

const answer = (body, status = 200) => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });

const LEDGER = (net = 185) => ({
  session: { id: 7, month_year: '2026-12', status: 'OPEN' },
  statement: { opening_balance: 50, total_deposits: 500, meal_cost: 315, fixed_cost_share: 100, carry_over_credit: 50, total_payable: 365, net_balance: net, meals_booked: 6 },
  daily_payable: { date: '2026-12-29', meal_cost: 135, fixed_cost_share: 3.33, total_payable: 138.33 },
  bookings: [
    { id: 7, meal_date: '2026-12-28', breakfast_qty: 1, lunch_qty: 2, dinner_qty: 0, status: 'ACCEPTED', meal_cost: 180, carry_over_amount: 0 },
    { id: 8, meal_date: '2026-12-29', breakfast_qty: 0, lunch_qty: 1, dinner_qty: 1, status: 'CANCELLED', meal_cost: 135, carry_over_amount: 50 },
  ],
  deposits: [{ id: 3, amount: 500, method: 'ONLINE_MFS', transaction_ref: 'MFS-77', deposited_at: '2026-12-20T10:00:00+06:00' }],
});

async function open(body) {
  globalThis.fetch = vi.fn(() => answer(body));
  const out = render(h(MemoryRouter, null, h(Ledger)));
  await waitFor(() => expect(out.container.querySelectorAll('tbody tr').length).toBeGreaterThan(1));
  return out;
}

afterEach(() => cleanup());

describe('My Ledger', () => {
  it('lays out a summary, the worked-out statement, then the meals and the deposits', async () => {
    const { container } = await open(LEDGER());
    expect([...container.querySelectorAll('.card > .card-head h2')].map((node) => node.textContent))
      .toEqual(['My Ledger summary', 'How your balance is worked out', 'My records']);
    expect(container.querySelector('.stats').classList.contains('member-stats')).toBe(true);
    expect(container.querySelectorAll('.stats .stat')).toHaveLength(5);
  });

  it('works the balance out line by line and ends on Credit', async () => {
    const { container } = await open(LEDGER());
    const lines = [...container.querySelectorAll('.lg-statement > li')];
    expect(lines.map((line) => line.querySelector('strong').textContent))
      .toEqual(['Opening balance', 'Deposits', 'Carry-over credit', 'Meal cost', 'Fixed share', 'Net balance']);
    expect(lines.slice(0, 3).every((line) => line.classList.contains('is-in')), 'what came in').toBe(true);
    expect(lines.slice(3, 5).every((line) => line.classList.contains('is-out')), 'what went out').toBe(true);
    expect(lines[3].textContent, 'the meals booked are counted').toMatch(/6 meals booked/);
    const total = container.querySelector('.lg-total');
    expect(total.classList.contains('is-credit')).toBe(true);
    expect(within(total).getByText('Credit')).toBeTruthy();
    const today = screen.getByRole('complementary', { name: 'Today' });
    expect(today.textContent).toMatch(/2026-12-29/);
    expect(today.textContent).toMatch(/138\.33/);
  });

  it('says Due when the balance is below nothing', async () => {
    const { container } = await open(LEDGER(-40));
    expect(container.querySelector('.lg-total').classList.contains('is-due')).toBe(true);
    expect(within(container.querySelector('.lg-total')).getByText('Due')).toBeTruthy();
  });

  it('lists the meals the server sends, a cancelled day struck through with its carry-over', async () => {
    const { container } = await open(LEDGER());
    const meals = container.querySelectorAll('.card')[2];
    expect(within(meals).getByRole('tab', { name: /Meals/ }).getAttribute('aria-selected'), 'Meals shows first').toBe('true');
    const rows = [...meals.querySelectorAll('tbody tr')];
    expect(rows.map((row) => row.querySelectorAll('td')[1].textContent)).toEqual(['2026-12-28', '2026-12-29']);
    expect(screen.queryByText('No booking this session.'), 'the meals table is filled').toBeNull();
    expect(rows[0].querySelector('.lg-status.is-accepted').textContent).toBe('Accepted');
    expect(rows[1].querySelector('.lg-struck'), 'a cancelled day costs nothing').not.toBeNull();
    expect(rows[1].querySelectorAll('td')[7].textContent).toMatch(/50/);
    expect(rows[0].querySelectorAll('td')[7].textContent, 'no carry-over is a dash').toBe('—');
    expect(meals.querySelector('.table-tools .table-search input').getAttribute('aria-label'), 'the search at the right end of the pills\' row').toBe('Search meals');
  });

  it('puts Meals and Deposits on two pills over one table, the pill picking what it lists', async () => {
    const { container } = await open(LEDGER());
    const card = container.querySelectorAll('.card')[2];
    const tabs = within(card).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Meals2', 'Deposits1']);
    expect(card.querySelectorAll('table'), 'one table').toHaveLength(1);
    fireEvent.click(tabs[1]);
    expect(within(card).getAllByRole('tab')[1].getAttribute('aria-selected')).toBe('true');
    expect([...card.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual(['Sl', 'Date', 'Amount', 'Method', 'Reference']);
    expect(card.querySelectorAll('table'), 'still one table').toHaveLength(1);
    expect(card.querySelector('.table-search input').getAttribute('aria-label')).toBe('Search deposits');
  });

  it('lists the deposits with the method written out', async () => {
    const { container } = await open(LEDGER());
    const deposits = container.querySelectorAll('.card')[2];
    fireEvent.click(within(deposits).getByRole('tab', { name: /Deposits/ }));
    const cells = [...deposits.querySelectorAll('tbody tr td')].map((cell) => cell.textContent);
    expect(cells[0]).toBe('1');
    expect(cells).toContain('Mobile banking');
    expect(cells).toContain('MFS-77');
  });

  it('keeps the summary put and scrolls all under it in its own box, never the window', async () => {
    const { container } = await open(LEDGER());
    const box = container.querySelector('.lg-scroll');
    expect(box.previousElementSibling.querySelector('h2').textContent, 'the summary stays outside the box').toBe('My Ledger summary');
    expect([...box.children].map((card) => card.querySelector('h2').textContent))
      .toEqual(['How your balance is worked out', 'My records']);
    const css = readFileSync(resolve(process.cwd(), 'src/pages/ledger.css'), 'utf8');
    expect(css).toMatch(/\.content > \.lg-scroll \{[^}]*overflow-y: auto;/);
    expect(css, 'the page is the window\'s height').toMatch(/\.app-light:has\(\.lg-scroll\) \{ height: 100vh;/);
    expect(css).toMatch(/\.content:has\(> \.lg-scroll\) \{[^}]*overflow: hidden;/);
  });
});
