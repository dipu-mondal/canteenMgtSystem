// @vitest-environment jsdom
// Staff Salary is the manager's side of the staff: the Org Admin adds the staff on Staff
// Management, the manager sets what each active staff member is paid a month. The page opens on
// the pay numbers, then the active staff with their salary and one icon to set it. The salary
// sheet holds one line, the salary, whose icon opens its hint; an empty salary clears it.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import StaffSalary from '../pages/StaffSalary';

const SESSION = {
  user: { id: 2, name: 'Karim Mia', role: 'MANAGER', canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  must_change_credentials: false,
};

const person = (id, name, job, salary) => ({
  id, name, job_label: job, phone: `0171000000${id}`, joined_on: '2026-11-01', monthly_salary: salary,
});

// the active staff only, by name, as the server lists them
const STAFF = () => [
  person(1, 'Abdul Karim', 'Main chef', 15000),
  person(2, 'Jamal Uddin', 'Bazarkari', null),
  person(4, 'Salam Mia', 'Guard', 7000),
];

const answer = (body, status = 200) => Promise.resolve({
  ok: status < 400,
  status,
  text: () => Promise.resolve(JSON.stringify(body)),
});

let calls;
let staff;

function mockFetch(start = STAFF()) {
  calls = [];
  staff = start;
  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    calls.push({ path, method, body: options.body });
    if (path.endsWith('/auth/me')) return answer(SESSION);
    if (path.endsWith('/manager/staff') && method === 'GET') return answer({ staff });
    const update = path.match(/\/manager\/staff\/(\d+)$/);
    if (update && method === 'PATCH') {
      const body = JSON.parse(options.body);
      staff = staff.map((member) => (member.id === Number(update[1]) ? { ...member, ...body } : member));
      return answer({ staff: staff.find((member) => member.id === Number(update[1])) });
    }
    return answer({});
  });
}

async function open(start) {
  mockFetch(start);
  const out = render(h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/manager/staff'] }, h(StaffSalary))));
  await waitFor(() => expect(calls.some((call) => call.path.endsWith('/manager/staff'))).toBe(true));
  await new Promise((settle) => setTimeout(settle, 20));
  return out;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const stats = (container) => [...container.querySelectorAll('.stats .stat')]
  .map((card) => [card.querySelector('.stat-label').textContent, card.querySelector('strong').textContent]);
const rows = (container) => [...container.querySelectorAll('.table-wrap tbody tr')]
  .map((row) => [...row.querySelectorAll('td')].map((td) => td.textContent.trim()));
const sheet = () => document.querySelector('.member-modal');

describe('the Staff Salary page', () => {
  it('sums up the pay: the active staff, how many have a salary, how many not, and the monthly total', async () => {
    const { container } = await open();
    expect(screen.getByRole('heading', { name: 'Staff salary summary' })).toBeTruthy();
    expect(stats(container)).toEqual([
      ['Active staff', '3'],
      ['Salary set', '2'],
      ['Not set', '1'],
      ['Monthly total', '৳ 22,000.00'],
    ]);
  });

  it('lists the active staff with the job, phone, salary and a set-salary icon', async () => {
    const { container } = await open();
    const head = [...container.querySelectorAll('.table-wrap thead th')].map((th) => th.textContent);
    expect(head).toEqual(['Sl', 'Name', 'Job', 'Phone', 'Salary', 'Action']);
    expect(rows(container)).toEqual([
      ['1', 'Abdul Karim', 'Main chef', '01710000001', '৳ 15,000.00', ''],
      ['2', 'Jamal Uddin', 'Bazarkari', '01710000002', 'Not set', ''],
      ['3', 'Salam Mia', 'Guard', '01710000004', '৳ 7,000.00', ''],
    ]);
    expect(screen.getByRole('button', { name: 'Set salary for Jamal Uddin' })).toBeTruthy();
  });

  it('keeps the table header over a nothing-yet row when there is no active staff', async () => {
    const { container } = await open([]);
    expect(container.querySelectorAll('.table-wrap thead th')).toHaveLength(6);
    expect(rows(container)).toEqual([['No active staff yet. The Org Admin adds the staff on Staff Management.']]);
  });

  it('sets a salary from the one-line sheet and shows it on the row', async () => {
    const { container } = await open();
    fireEvent.click(screen.getByRole('button', { name: 'Set salary for Jamal Uddin' }));
    const edit = sheet();
    expect(within(edit).getByRole('heading', { name: 'Salary for Jamal Uddin' })).toBeTruthy();
    expect(edit.querySelectorAll('input, select'), 'one line: the salary').toHaveLength(1);
    fireEvent.change(within(edit).getByLabelText('Monthly salary'), { target: { value: '8000' } });
    fireEvent.click(within(edit).getByRole('button', { name: 'Save salary' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch.path).toMatch(/\/manager\/staff\/2$/);
    expect(JSON.parse(patch.body)).toEqual({ monthly_salary: 8000 });
    await waitFor(() => expect(rows(container)[1][4]).toBe('৳ 8,000.00'));
    expect(sheet(), 'the sheet closes on success').toBeNull();
  });

  it('clears a salary when the line is left empty', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Set salary for Abdul Karim' }));
    const input = within(sheet()).getByLabelText('Monthly salary');
    expect(input.value).toBe('15000');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Save salary' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect(JSON.parse(calls.find((call) => call.method === 'PATCH').body)).toEqual({ monthly_salary: null });
  });

  it('opens the salary hint from the line icon', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Set salary for Abdul Karim' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'HINT FOR SALARY help' }));
    const hint = document.querySelector('.auth-overlay');
    expect(within(hint).getByRole('heading', { name: 'HINT FOR SALARY' })).toBeTruthy();
    fireEvent.click(hint.querySelector('.auth-overlay-close'));
    expect(document.querySelector('.auth-overlay')).toBeNull();
    expect(sheet(), 'the salary sheet stays up').not.toBeNull();
  });
});
