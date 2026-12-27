// @vitest-environment jsdom
// The manager's Bazar page records an expense from the canteen's two bazar lists, kept by the Org
// Admin on Bazar Management: the item and the unit are each picked from a dropdown, the quantity is
// typed, and the server writes the line ("Rice 5 kg"). With either list empty there is nothing to
// pick, so the page says who adds them and the Add button stays off.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Bazar from '../pages/Bazar';

const SESSION = {
  user: { id: 2, name: 'Karim Uddin', role: 'MANAGER', canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/manager/bazar',
  subscription: null,
};

const ITEMS = [
  { id: 1, name: 'Eggs' },
  { id: 2, name: 'Rice' },
];
const UNITS = [
  { id: 11, name: 'hali' },
  { id: 12, name: 'kg' },
];

const answer = (body, status = 200) => Promise.resolve({
  ok: status < 400,
  status,
  text: () => Promise.resolve(JSON.stringify(body)),
});

let calls;

function mockFetch(items, units = UNITS) {
  calls = [];
  const expenses = [];
  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    calls.push({ path, method, body: options.body });
    if (path.endsWith('/auth/me')) return answer(SESSION);
    if (path.endsWith('/manager/bazar') && method === 'GET') return answer({ expenses, items, units, total_bazar: 0 });
    if (path.endsWith('/manager/bazar') && method === 'POST') {
      const body = JSON.parse(options.body);
      const item = items.find((entry) => entry.id === body.bazar_item_id);
      const unit = units.find((entry) => entry.id === body.bazar_unit_id);
      const expense = { id: 7, expense_date: body.expense_date, items_summary: `${item.name} ${body.quantity} ${unit.name}`, total_amount: body.total_amount };
      expenses.push(expense);
      return answer({ expense }, 201);
    }
    return answer({});
  });
}

async function open(items, units) {
  mockFetch(items, units);
  const out = render(h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/manager/bazar'] }, h(Bazar))));
  await waitFor(() => expect(calls.some((call) => call.path.endsWith('/manager/bazar'))).toBe(true));
  await new Promise((settle) => setTimeout(settle, 20));
  return out;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const optionsOf = (label) => [...screen.getByLabelText(label).querySelectorAll('option')]
  .map((option) => [option.value, option.textContent]);

describe('the manager Bazar page', () => {
  it('picks the item and the unit each from its own list', async () => {
    await open(ITEMS);
    expect(optionsOf('Item')).toEqual([['', 'Pick an item'], ['1', 'Eggs'], ['2', 'Rice']]);
    expect(optionsOf('Unit')).toEqual([['', 'Pick a unit'], ['11', 'hali'], ['12', 'kg']]);
    expect(screen.getByLabelText('Quantity')).toBeTruthy();
    expect(screen.queryByLabelText('Items'), 'no free-text items box any more').toBeNull();
  });

  it('sends the picked item, unit, quantity and amount, and lists the written line', async () => {
    const { container } = await open(ITEMS);
    fireEvent.change(screen.getByLabelText('Item'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Total amount'), { target: { value: '400' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    const sent = JSON.parse(calls.find((call) => call.method === 'POST').body);
    expect(sent).toMatchObject({ bazar_item_id: 2, bazar_unit_id: 12, quantity: 5, total_amount: 400 });
    expect(sent).not.toHaveProperty('items_summary');
    await waitFor(() => expect(container.textContent).toContain('Rice 5 kg'));
  });

  it('says who adds items and keeps Add off while the item list is empty', async () => {
    await open([]);
    expect(screen.getByText('No bazar items or units yet. Ask the Org Admin to add them on Bazar Management.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add expense' }).disabled).toBe(true);
  });

  it('keeps Add off while the unit list is empty', async () => {
    await open(ITEMS, []);
    expect(screen.getByText('No bazar items or units yet. Ask the Org Admin to add them on Bazar Management.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add expense' }).disabled).toBe(true);
  });
});
