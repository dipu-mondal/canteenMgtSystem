// @vitest-environment jsdom
// Deposits, in the member's menu: a summary of the month; the top-up in one row (the amount, the
// bKash / Nagad transaction id, Pay now) with quick amounts under it, the amount owed first; a
// wrong amount is marked on its field and nothing is sent; then every deposit in a table.
// Also: every summary card is two columns, its icon first, its label over its value centred beside it.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Stat } from '../components/ui';
import { statIcon } from '../lib/statIcons';
import MemberDeposits from '../pages/MemberDeposits';

const answer = (body, status = 200) => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });

let calls;

function mockFetch(net = -40) {
  calls = [];
  const deposits = [
    { id: 3, amount: 300, method: 'ONLINE_MFS', transaction_ref: 'MFS-77', deposited_at: '2026-12-20T10:00:00+06:00' },
    { id: 2, amount: 200, method: 'CASH', transaction_ref: null, deposited_at: '2026-12-05T10:00:00+06:00' },
  ];
  globalThis.fetch = vi.fn((url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ path: String(url), method, body: options.body });
    if (method === 'POST') return answer({ deposit: { id: 4 } }, 201);
    return answer({ session: { month_year: '2026-12' }, deposits, statement: { total_deposits: 500, total_payable: 540, net_balance: net } });
  });
}

async function open(net) {
  mockFetch(net);
  const out = render(h(MemoryRouter, null, h(MemberDeposits)));
  await waitFor(() => expect(out.container.querySelectorAll('tbody tr')).toHaveLength(2));
  return out;
}

afterEach(() => cleanup());

describe('Deposits', () => {
  it('lays out a summary, the top-up, then the deposits', async () => {
    const { container } = await open();
    expect([...container.querySelectorAll('.card > .card-head h2')].map((node) => node.textContent))
      .toEqual(['Deposits summary', 'Top up online', 'My deposits']);
    expect(container.querySelectorAll('.stats.member-stats .stat')).toHaveLength(5);
    expect(container.querySelector('.stat-last strong').textContent, 'the last deposit, newest first').toBe('2026-12-20');
    expect(container.querySelector('.stat-last strong').getAttribute('title'), 'its amount on hover').toMatch(/300/);
    const row = container.querySelector('.dp-row');
    expect([...row.children].map((child) => child.tagName), 'the amount, the id, then Pay now in one row').toEqual(['DIV', 'DIV', 'BUTTON']);
    expect(container.querySelectorAll('.dp-form label'), 'no labels: the fields name themselves').toHaveLength(0);
    expect(screen.getByRole('button', { name: 'HINT FOR DEPOSIT AMOUNT help' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'HINT FOR TRANSACTION ID help' })).toBeTruthy();
  });

  it('offers the amount owed first, and a tap fills the amount', async () => {
    await open(-40);
    const chips = [...screen.getByRole('group', { name: 'Quick amounts' }).children];
    expect(chips[0].textContent).toMatch(/Pay the due.*40/);
    fireEvent.click(chips[0]);
    expect(screen.getByLabelText('Amount').value).toBe('40');
    fireEvent.click(chips[2]);
    expect(screen.getByLabelText('Amount').value).toBe('500');
    expect(chips[2].classList.contains('is-on')).toBe(true);
  });

  it('has no due chip while the balance is in credit', async () => {
    await open(120);
    expect(screen.queryByText(/Pay the due/)).toBeNull();
  });

  it('marks a missing amount on its field and sends nothing', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Pay now' }));
    expect(screen.getByLabelText('Amount').getAttribute('aria-invalid')).toBe('true');
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '250' } });
    expect(screen.getByLabelText('Amount').getAttribute('aria-invalid'), 'the mark goes as it is changed').toBe('false');
  });

  it('sends the amount and the trimmed transaction id', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '250' } });
    fireEvent.change(screen.getByLabelText('Transaction id'), { target: { value: '  TRX9  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pay now' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    expect(JSON.parse(calls.find((call) => call.method === 'POST').body)).toEqual({ amount: 250, transaction_ref: 'TRX9' });
  });

  it('writes the method out in the table', async () => {
    const { container } = await open();
    expect([...container.querySelectorAll('.dp-method')].map((chip) => chip.textContent)).toEqual(['Mobile banking', 'Cash']);
  });
});

describe('summary card icons', () => {
  it('splits the card in two: the icon in the first column, the label over the value in the second', () => {
    const { container } = render(h('div', { className: 'stats' }, h(Stat, { label: 'Total Members', value: '3' })));
    const stat = container.querySelector('.stat');
    expect([...stat.children].map((node) => node.className)).toEqual(['stat-mark', 'stat-text']);
    expect(stat.querySelector('.stat-mark .stat-icon'), 'the icon in the first column').not.toBeNull();
    expect(stat.querySelector('.stat-text .stat-label').textContent).toBe('Total Members');
    expect(stat.querySelector('.stat-text strong').textContent, 'the value holds no icon now').toBe('3');
  });

  it('gives the hand-built cards the same two columns', () => {
    for (const page of ['AdminDashboard', 'AdminNotices', 'AdminPopups', 'BazarManagement', 'Bookings', 'MemberDeposits', 'MemberMessages', 'Members', 'MessageBox', 'StaffManagement']) {
      const source = readFileSync(resolve(process.cwd(), `src/pages/${page}.jsx`), 'utf8');
      expect(source, `${page}: its hand-built card uses StatBody`).toMatch(/<StatBody label=/);
      expect(source, `${page}: no bare label or icon left`).not.toMatch(/<StatLabel |<StatIcon /);
    }
  });

  it('picks an icon for every label the pages use, the same label the same icon', () => {
    const pages = ['AdminDashboard', 'AdminNotices', 'AdminPopups', 'BazarManagement', 'Bookings', 'Ledger', 'MemberDeposits', 'MemberMessages', 'Members', 'MessageBox', 'StaffManagement'];
    for (const page of pages) {
      const source = readFileSync(resolve(process.cwd(), `src/pages/${page}.jsx`), 'utf8');
      expect(source, `${page} has no bare stat label`).not.toMatch(/className="stat-label"/);
    }
    expect(statIcon('Net balance')).toBe(statIcon('net balance'));
    expect(statIcon('Last member')).toBe(statIcon('Last deposit'));
    expect(statIcon('Cash in hand')).not.toBe(statIcon('Something new'));
  });

  it('adds no height: the icon round is no taller than the two lines beside it, and centred', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/components/stats.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const mark = css.match(/\.stat-mark \{([^}]*)\}/)[1];
    expect(Number(mark.match(/height:\s*(\d+)px/)[1]), 'no taller than the label and value lines (about 40px), so the card keeps its height').toBeLessThanOrEqual(36);
    expect(css).toMatch(/\.stat-text \{[^}]*align-items: center;[^}]*text-align: center;/);
    expect(css, 'no padding added top or bottom').not.toMatch(/padding(-top|-bottom)?:\s*\d+px \d/);
  });
});
