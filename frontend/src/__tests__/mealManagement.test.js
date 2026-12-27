// @vitest-environment jsdom
// Meal Management: the Org Admin predefines the booking rules - max meals per slot per day, each
// slot's cut-off, and how many days ahead members may book (0 = today only). The member's Meal
// Bookings page then offers only what those rules allow.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Bookings from '../pages/Bookings';
import MealManagement from '../pages/MealManagement';

const ADMIN = {
  user: { id: 1, name: 'Ruma Akter', role: 'ORG_ADMIN', canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/admin/meals',
  subscription: null,
};

const SETTINGS = (overrides = {}) => ({
  advance_booking_days: 7,
  session: { id: 5, month_year: '2026-12' },
  slots: {
    breakfast: { enabled: true, max_meals: 3, cutoff: { time: '22:00', offset_days: -1 } },
    lunch: { enabled: true, max_meals: 3, cutoff: { time: '09:00', offset_days: 0 } },
    dinner: { enabled: false, max_meals: 3, cutoff: { time: '15:00', offset_days: 0 } },
  },
  ...overrides,
});

const answer = (body, status = 200) => Promise.resolve({
  ok: status < 400,
  status,
  text: () => Promise.resolve(JSON.stringify(body)),
});

let calls;

function mockFetch(settings, memberSession = {}, memberBookings = { bookings: [], statement: {} }) {
  calls = [];
  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    calls.push({ path, method, body: options.body });
    if (path.endsWith('/auth/me')) return answer(ADMIN);
    if (path.endsWith('/admin/meal-settings')) return answer(settings);
    if (path.endsWith('/member/session')) return answer(memberSession);
    if (path.endsWith('/member/bookings') && method === 'GET') return answer(memberBookings);
    return answer({});
  });
}

async function openPage(Page, path, settings, memberSession, memberBookings) {
  mockFetch(settings, memberSession, memberBookings);
  const out = render(h(AuthProvider, null, h(MemoryRouter, { initialEntries: [path] }, h(Page))));
  await waitFor(() => expect(calls.length).toBeGreaterThan(0));
  await new Promise((settle) => setTimeout(settle, 30));
  return out;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Meal Management page', () => {
  const putBody = async () => {
    await waitFor(() => expect(calls.some((call) => call.method === 'PUT')).toBe(true));
    return JSON.parse(calls.find((call) => call.method === 'PUT').body);
  };

  it('shows every meal with a tick for the ones the canteen offers', async () => {
    await openPage(MealManagement, '/admin/meals', SETTINGS());
    expect(screen.getByRole('heading', { name: 'Meal Management summary' })).toBeTruthy();
    expect(screen.getByLabelText('Days in advance').value).toBe('7');
    expect(screen.getByRole('checkbox', { name: 'Offer Breakfast 🍳' }).checked).toBe(true);
    expect(screen.getByRole('checkbox', { name: 'Offer Lunch 🍛' }).checked).toBe(true);
    expect(screen.getByRole('checkbox', { name: 'Offer Dinner 🍽' }).checked).toBe(false);
    expect(screen.getByLabelText('Breakfast 🍳 · max meals').value).toBe('3');
    expect(screen.getByLabelText('Dinner 🍽 · max meals').disabled, 'a meal not offered is greyed out').toBe(true);
  });

  it('saves the booking window on its own button', async () => {
    await openPage(MealManagement, '/admin/meals', SETTINGS());
    fireEvent.change(screen.getByLabelText('Days in advance'), { target: { value: '0' } });
    expect(screen.getByText(/Members can book for today only\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save booking window' }));

    expect(await putBody()).toEqual({ advance_booking_days: 0 });
  });

  it('saves the meals offered, max meals and cut-offs on the meal slots button', async () => {
    await openPage(MealManagement, '/admin/meals', SETTINGS());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Offer Dinner 🍽' }));
    fireEvent.change(screen.getByLabelText('Lunch 🍛 · max meals'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save meal slots' }));

    expect(await putBody()).toEqual({
      enabled: { breakfast: true, lunch: true, dinner: true },
      max_meals: { breakfast: 3, lunch: 5, dinner: 3 },
      cutoffs: {
        breakfast: { time: '22:00', offset_days: -1 },
        lunch: { time: '09:00', offset_days: 0 },
        dinner: { time: '15:00', offset_days: 0 },
      },
    });
  });

  it('untick a meal: its row greys out and its cut-off is not sent', async () => {
    await openPage(MealManagement, '/admin/meals', SETTINGS());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Offer Breakfast 🍳' }));
    expect(screen.getByLabelText('Breakfast 🍳 · max meals').disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Save meal slots' }));

    const body = await putBody();
    expect(body.enabled).toEqual({ breakfast: false, lunch: true, dinner: false });
    expect(Object.keys(body.cutoffs)).toEqual(['lunch']);
  });

  it('keeps at least one meal on', async () => {
    await openPage(MealManagement, '/admin/meals', SETTINGS());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Offer Breakfast 🍳' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Offer Lunch 🍛' }));
    expect(screen.getByText('Keep at least one meal on: members need something to book.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save meal slots' }).disabled).toBe(true);
  });

  it('without an open month, the cut-offs are locked and not sent', async () => {
    const settings = SETTINGS({ session: null });
    settings.slots.breakfast.cutoff = null;
    settings.slots.lunch.cutoff = null;
    settings.slots.dinner.cutoff = null;
    await openPage(MealManagement, '/admin/meals', settings);
    expect(screen.getAllByLabelText('Cut-off time').every((input) => input.disabled)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Save meal slots' }));

    const body = await putBody();
    expect(body.cutoffs).toBeUndefined();
    expect(body.advance_booking_days).toBeUndefined();
  });
});

describe('Meal Bookings page follows the admin rules', () => {
  const MEMBER_SESSION = {
    session: { month_year: '2026-12' },
    enabled_slots: ['breakfast', 'lunch', 'dinner'],
    bookings: [],
    statement: {},
    today: '2026-12-27',
    rules: { max_meals: { breakfast: 1, lunch: 4, dinner: 2 }, advance_booking_days: 2, last_bookable_date: '2026-12-29' },
  };

  it('caps the date picker to the booking window and each slot to its max', async () => {
    const { container } = await openPage(Bookings, '/member/bookings', SETTINGS(), MEMBER_SESSION);
    const date = container.querySelector('input[type="date"]');
    expect(date.getAttribute('min')).toBe('2026-12-27');
    expect(date.getAttribute('max')).toBe('2026-12-29');
    expect(screen.getByLabelText('Breakfast 🍳').getAttribute('max')).toBe('1');
    expect(screen.getByLabelText('Lunch 🍛').getAttribute('max')).toBe('4');
    expect(screen.getByLabelText('Dinner 🍽').getAttribute('max')).toBe('2');
    expect(screen.getByText(/You can book up to 2 days ahead \(until 2026-12-29\)\./)).toBeTruthy();
  });

  it('still sends a quantity above the cap: the server keeps an unchanged slot of an older booking', async () => {
    await openPage(Bookings, '/member/bookings', SETTINGS(), MEMBER_SESSION);
    fireEvent.change(screen.getByLabelText('Breakfast 🍳'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save booking' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST' && call.path.endsWith('/member/bookings'))).toBe(true));
    const body = JSON.parse(calls.find((call) => call.method === 'POST').body);
    expect(body.breakfast).toBe(3);
  });

  it('lists the member\'s bookings and balance, as /member/bookings returns them', async () => {
    const { container } = await openPage(Bookings, '/member/bookings', SETTINGS(), MEMBER_SESSION, {
      bookings: [
        { id: 7, meal_date: '2026-12-28', breakfast_qty: 1, lunch_qty: 2, dinner_qty: 0, status: 'PENDING', meal_cost: 180 },
        { id: 8, meal_date: '2026-12-29', breakfast_qty: 0, lunch_qty: 1, dinner_qty: 1, status: 'ACCEPTED', meal_cost: 135 },
      ],
      statement: { total_payable: 315, total_deposits: 500, net_balance: 185 },
    });

    const rows = [...container.querySelectorAll('tbody tr')];
    expect(rows.map((row) => row.querySelector('td').textContent)).toEqual(['2026-12-28', '2026-12-29']);
    expect(screen.queryByText('No booking yet.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(screen.getByText('locked by the manager')).toBeTruthy();
    expect(container.querySelector('.stats').textContent).toMatch(/315/);
    expect(container.querySelector('.stats').textContent).toMatch(/185/);
  });

  it('reloads the list after a booking is saved', async () => {
    await openPage(Bookings, '/member/bookings', SETTINGS(), MEMBER_SESSION);
    const before = calls.filter((call) => call.method === 'GET' && call.path.endsWith('/member/bookings')).length;
    fireEvent.change(screen.getByLabelText('Lunch 🍛'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save booking' }));

    await waitFor(() => expect(
      calls.filter((call) => call.method === 'GET' && call.path.endsWith('/member/bookings')).length,
    ).toBeGreaterThan(before));
  });

  it('says today only when the admin allows no days ahead', async () => {
    await openPage(Bookings, '/member/bookings', SETTINGS(), {
      ...MEMBER_SESSION,
      rules: { ...MEMBER_SESSION.rules, advance_booking_days: 0, last_bookable_date: '2026-12-27' },
    });
    expect(screen.getByText(/Booking is open for today only\./)).toBeTruthy();
  });
});
