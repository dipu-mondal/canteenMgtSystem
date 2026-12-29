// @vitest-environment jsdom
// Meal Management: the Org Admin predefines the booking rules - max meals per slot per day, each
// slot's cut-off, and how many days ahead members may book (0 = today only). The member's Meal
// Bookings page then offers only what those rules allow.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

  it('keeps at least one meal on: Save stays locked, with no line that flashes in and out', async () => {
    await openPage(MealManagement, '/admin/meals', SETTINGS());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Offer Breakfast 🍳' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Offer Lunch 🍛' }));
    expect(screen.queryByText(/Keep at least one meal on/), 'no note under the slots').toBeNull();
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
    expect(rows.map((row) => row.querySelectorAll('td')[1].textContent)).toEqual(['2026-12-28', '2026-12-29']);
    expect(screen.queryByText('No booking yet.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel the booking for 2026-12-28' }), 'the ban icon cancels a pending booking').toBeTruthy();
    expect(screen.getByTitle('Locked by the manager'), 'an accepted one shows the lock').toBeTruthy();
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

  it('shows each meal as a tile with its limit and a stepper that stays within it', async () => {
    const { container } = await openPage(Bookings, '/member/bookings', SETTINGS(), { ...MEMBER_SESSION, enabled_slots: ['breakfast', 'lunch'] });
    const tiles = [...container.querySelectorAll('.bk-meal')];
    expect(tiles.map((tile) => tile.querySelector('.bk-meal-text').textContent)).toEqual(['BreakfastUp to 1 a day', 'LunchUp to 4 a day', 'DinnerNot offered']);
    expect(tiles[2].classList.contains('is-off'), 'a meal not offered is greyed').toBe(true);
    expect(screen.getByLabelText('Dinner 🍽').disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'One more breakfast' }));
    fireEvent.click(screen.getByRole('button', { name: 'One more breakfast' }));
    expect(screen.getByLabelText('Breakfast 🍳').value, 'the stepper stops at the limit').toBe('1');
    expect(tiles[0].classList.contains('is-on'), 'a picked meal takes the green edge').toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'One less breakfast' }));
    fireEvent.click(screen.getByRole('button', { name: 'One less breakfast' }));
    expect(screen.getByLabelText('Breakfast 🍳').value, 'and never goes below none').toBe('0');
  });

  it('keeps the tiles to the meals: one day and one Save sit side by side under them', async () => {
    const { container } = await openPage(Bookings, '/member/bookings', SETTINGS(), MEMBER_SESSION, {
      bookings: [{ id: 7, meal_date: '2026-12-28', breakfast_qty: 1, lunch_qty: 2, dinner_qty: 0, status: 'PENDING', meal_cost: 180 }],
      statement: {},
    });
    const tiles = [...container.querySelectorAll('.bk-meals > .bk-meal')];
    expect(tiles).toHaveLength(3);
    tiles.forEach((tile) => {
      expect(tile.querySelector('input[type="date"], button'), 'no day or Save inside a tile').toBeNull();
    });
    const row = container.querySelector('.bk-meals + .bk-when');
    expect(row, 'the row right under the tiles').not.toBeNull();
    expect([...row.children].map((child) => child.tagName), 'the day, then Save beside it').toEqual(['DIV', 'BUTTON']);
    expect(row.querySelector('input[type="date"]')).not.toBeNull();
    expect(container.querySelectorAll('input[type="date"]'), 'one day for the three meals').toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Meal date'), { target: { value: '2026-12-28' } });
    expect(screen.getByLabelText('Lunch 🍛').value, 'a booked day shows what is booked').toBe('2');
    fireEvent.click(screen.getByRole('button', { name: 'One more dinner' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save booking' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    const body = JSON.parse(calls.find((call) => call.method === 'POST').body);
    expect(body).toEqual({ meal_date: '2026-12-28', breakfast: 1, lunch: 2, dinner: 1 });
  });

  it('shows each offered meal\'s cut-off under the Book a meal line, still, and says when one is closed for today', async () => {
    const { container } = await openPage(Bookings, '/member/bookings', SETTINGS(), {
      ...MEMBER_SESSION,
      enabled_slots: ['breakfast', 'lunch'],
      session: { month_year: '2026-12', cutoffs_json: { breakfast: { time: '21:00', offset_days: -1 }, lunch: { time: '10:30', offset_days: 0 }, dinner: { time: '16:00', offset_days: 0 } } },
      cutoff_status: [
        { slot: 'breakfast', meal_date: '2026-12-27', locked: true },
        { slot: 'lunch', meal_date: '2026-12-27', locked: false },
      ],
    });
    const line = screen.getByLabelText('Cut-off times');
    const card = line.closest('.card');
    expect(card.querySelector('h2').textContent).toBe('Book a meal');
    expect(line.previousElementSibling.classList.contains('card-head'), 'right under the card\'s line').toBe(true);
    const items = [...line.querySelectorAll('.bk-cutoff')].map((item) => item.textContent);
    expect(items, 'only the meals the canteen offers').toEqual(['Breakfast by 9:00 PM the day before · closed for today', 'Lunch by 10:30 AM']);
    expect(line.querySelector('.bk-cutoff').classList.contains('is-closed')).toBe(true);
    const css = readFileSync(resolve(process.cwd(), 'src/pages/bookings.css'), 'utf8');
    expect(css, 'the strip stays still: no blink').not.toMatch(/bk-blink|animation/);
    expect(container.querySelector('.bk-cutoffs + .bk-form'), 'the form follows the times').not.toBeNull();
  });

  it('shows no cut-off line while the canteen has set none', async () => {
    await openPage(Bookings, '/member/bookings', SETTINGS(), MEMBER_SESSION);
    expect(screen.queryByLabelText('Cut-off times')).toBeNull();
  });

  it('lays the page out as the other pages: a summary, the booking form, then the searchable table', async () => {
    const { container } = await openPage(Bookings, '/member/bookings', SETTINGS(), MEMBER_SESSION);
    expect([...container.querySelectorAll('.card > .card-head h2')].map((h2) => h2.textContent))
      .toEqual(['Meal Bookings summary', 'Book a meal', 'My bookings this session']);
    expect(container.querySelector('.stats').classList.contains('member-stats'), 'five stats a row').toBe(true);
    expect(container.querySelectorAll('.bk-form label'), 'no labels: the fields name themselves').toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'HINT FOR MEAL DATE help' }));
    expect(document.querySelector('.auth-overlay')).not.toBeNull();
  });

  it('says today only when the admin allows no days ahead', async () => {
    await openPage(Bookings, '/member/bookings', SETTINGS(), {
      ...MEMBER_SESSION,
      rules: { ...MEMBER_SESSION.rules, advance_booking_days: 0, last_bookable_date: '2026-12-27' },
    });
    expect(screen.getByText(/Booking is open for today only\./)).toBeTruthy();
  });
});
