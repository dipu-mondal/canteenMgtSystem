// @vitest-environment jsdom
// Staff Management works like Members Management for the canteen staff (main chef, helper chef,
// bazarkari, cleaner, or another job named in words). The page opens on the staff numbers, then a
// full width Add New Staff button, then the staff list newest first with a view and an update
// icon on each row. The add sheet asks only for the name, the job, the phone, the address and an
// optional NID: the staff member joins active on the day they are added, and the money side is
// the manager's. Every field's leading icon opens that field's hint sheet. The update
// sheet shows the name, NID and joining day locked, and changes the job, phone, address and
// status. Salary is nowhere on this page: the manager sets it on Staff Salary. Staff are records, not sign-in accounts: no user id, no password.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import StaffManagement from '../pages/StaffManagement';

const SESSION = {
  user: { id: 1, name: 'Ruma Akter', role: 'ORG_ADMIN', canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/admin/staff',
  subscription: null,
};

const JOBS = [
  { value: 'MAIN_CHEF', label: 'Main chef' },
  { value: 'HELPER_CHEF', label: 'Helper chef' },
  { value: 'BAZARKARI', label: 'Bazarkari' },
  { value: 'CLEANER', label: 'Cleaner' },
  { value: 'OTHER', label: 'Other' },
];
const LABELS = Object.fromEntries(JOBS.map((job) => [job.value, job.label]));

const person = (id, first, last, job, status = 'ACTIVE', extra = {}) => ({
  id,
  name: `${first} ${last}`,
  first_name: first,
  last_name: last,
  job,
  job_title: null,
  job_label: LABELS[job],
  phone: `0171000000${id}`,
  short_address: `House ${id}, Station Road`,
  nid: null,
  joined_on: '2026-11-01',
  status,
  deactivated_on: status === 'INACTIVE' ? '2026-12-20' : null,
  ...extra,
});

// newest first, as the server lists them
const STAFF = () => [
  person(3, 'Rina', 'Begum', 'CLEANER', 'INACTIVE'),
  person(2, 'Jamal', 'Uddin', 'BAZARKARI', 'ACTIVE'),
  person(1, 'Abdul', 'Karim', 'MAIN_CHEF', 'ACTIVE', { nid: '1990123456789' }),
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
    if (path.endsWith('/admin/staff') && method === 'GET') return answer({ staff, jobs: JOBS });
    if (path.endsWith('/admin/staff') && method === 'POST') {
      const body = JSON.parse(options.body);
      const created = person(9, body.first_name, body.last_name, body.job, 'ACTIVE', {
        job_title: body.job === 'OTHER' ? body.job_title : null,
        job_label: body.job === 'OTHER' ? body.job_title : LABELS[body.job],
        phone: body.phone,
        short_address: body.short_address,
      });
      staff = [created, ...staff];
      return answer({ staff: created }, 201);
    }
    const update = path.match(/\/admin\/staff\/(\d+)$/);
    if (update && method === 'PATCH') {
      const body = JSON.parse(options.body);
      staff = staff.map((member) => (member.id === Number(update[1])
        ? { ...member, ...body, job_label: body.job === 'OTHER' ? body.job_title : LABELS[body.job ?? member.job] }
        : member));
      return answer({ staff: staff.find((member) => member.id === Number(update[1])) });
    }
    return answer({});
  });
}

async function open(start) {
  mockFetch(start);
  const out = render(h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/staff'] }, h(StaffManagement))));
  await waitFor(() => expect(calls.some((call) => call.path.endsWith('/admin/staff'))).toBe(true));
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
const fill = (label, value) => fireEvent.change(within(sheet()).getByLabelText(label), { target: { value } });

async function openAdd() {
  fireEvent.click(screen.getByRole('button', { name: 'Add New Staff' }));
  await waitFor(() => expect(sheet()).not.toBeNull());
  return sheet();
}

describe('the Staff Management page', () => {
  it('sums up the staff: everyone, the active, the inactive, the jobs filled and the last added', async () => {
    const { container } = await open();
    expect(screen.getByRole('heading', { name: 'Staff Management summary' })).toBeTruthy();
    expect(stats(container)).toEqual([
      ['Total staff', '3'],
      ['Active', '2'],
      ['Inactive', '1'],
      ['Jobs filled', '2'],
      ['Last added', 'Rina Begum'],
    ]);
  });

  it('lists the staff newest first with the job, phone, joining day, the left date of the inactive, status and two icons, no pay', async () => {
    const { container } = await open();
    const head = [...container.querySelectorAll('.table-wrap thead th')].map((th) => th.textContent);
    expect(head).toEqual(['Sl', 'Name', 'Job', 'Phone', 'Joined', 'Left date', 'Status', 'Action']);
    expect(rows(container)).toEqual([
      ['1', 'Rina Begum', 'Cleaner', '01710000003', '2026-11-01', '2026-12-20', 'Inactive', ''],
      ['2', 'Jamal Uddin', 'Bazarkari', '01710000002', '2026-11-01', '', 'Active', ''],
      ['3', 'Abdul Karim', 'Main chef', '01710000001', '2026-11-01', '', 'Active', ''],
    ]);
    expect(screen.getByRole('button', { name: 'View Abdul Karim' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update Abdul Karim' })).toBeTruthy();
  });

  it('keeps the table header over a nothing-yet row when there is no staff', async () => {
    const { container } = await open([]);
    expect(rows(container)).toEqual([['No staff yet. Add the first one above.']]);
    expect(stats(container).map(([, value]) => value)).toEqual(['0', '0', '0', '0', '—']);
  });

  it('opens a wide add sheet with the staff fields and no sign-in fields', async () => {
    await open();
    const add = await openAdd();
    expect(add.querySelector('.member-modal-card').classList.contains('member-modal-wide')).toBe(true);
    expect(within(add).getByRole('heading', { name: 'Add new staff' })).toBeTruthy();
    const labels = [...add.querySelectorAll('input, select')].map((control) => control.getAttribute('aria-label'));
    expect(labels).toEqual(['First name', 'Last name', 'Job', 'Phone', 'Short address', 'NID (optional)']);
    expect(within(add).queryByLabelText('Joined on'), 'the joining day is the day of adding').toBeNull();
    expect(within(add).queryByLabelText('Monthly salary (optional)'), 'no salary on the add sheet').toBeNull();
    const job = within(add).getByLabelText('Job');
    expect([...job.options].map((option) => option.textContent))
      .toEqual(['Pick a job', 'Main chef', 'Helper chef', 'Bazarkari', 'Cleaner', 'Other']);
    expect(within(add).queryByLabelText('User id')).toBeNull();
    expect(within(add).queryByLabelText('Password')).toBeNull();
    expect(within(add).queryByLabelText('Status'), 'a new staff member joins active').toBeNull();
  });

  it('asks for the job in words when Other is picked', async () => {
    await open();
    const add = await openAdd();
    expect(within(add).queryByLabelText('Job name')).toBeNull();
    fill('Job', 'OTHER');
    expect(within(add).getByLabelText('Job name').required).toBe(true);
    fill('Job', 'CLEANER');
    expect(within(add).queryByLabelText('Job name')).toBeNull();
  });

  it('opens each field hint from its icon on the add sheet, and the cross closes only the hint', async () => {
    await open();
    const add = await openAdd();
    fill('Job', 'OTHER');
    const titles = [
      'HINT FOR FIRST NAME', 'HINT FOR LAST NAME', 'HINT FOR JOB', 'HINT FOR JOB NAME',
      'HINT FOR PHONE', 'HINT FOR SHORT ADDRESS', 'HINT FOR NID',
    ];
    const icons = [...add.querySelectorAll('.field-icon')];
    expect(icons.map((icon) => icon.getAttribute('aria-label')), 'one hint icon a field')
      .toEqual(titles.map((title) => `${title} help`));
    for (const [index, title] of titles.entries()) {
      expect(icons[index].getAttribute('role'), `${title} is a control`).toBe('button');
      fireEvent.click(icons[index]);
      const hint = document.querySelector('.auth-overlay');
      expect(within(hint).getByRole('heading', { name: title })).toBeTruthy();
      expect(hint.querySelectorAll('li').length, `${title} says something`).toBeGreaterThan(0);
      fireEvent.click(hint.querySelector('.auth-overlay-close'));
      expect(document.querySelector('.auth-overlay'), 'the cross closes the hint').toBeNull();
      expect(sheet(), 'the add sheet stays up behind it').not.toBeNull();
    }
    // the keyboard opens a hint too
    fireEvent.keyDown(icons[0], { key: 'Enter' });
    expect(document.querySelector('.auth-overlay')).not.toBeNull();
  });

  it('opens a hint from every icon on the update sheet too', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Update Jamal Uddin' }));
    const icons = [...sheet().querySelectorAll('.field-icon')].map((icon) => icon.getAttribute('aria-label'));
    expect(icons).toEqual([
      'HINT FOR FIRST NAME help', 'HINT FOR LAST NAME help', 'HINT FOR JOB help', 'HINT FOR PHONE help',
      'HINT FOR SHORT ADDRESS help', 'HINT FOR NID help', 'HINT FOR JOINED ON help',
      'HINT FOR STATUS help',
    ]);
    fireEvent.click(sheet().querySelector('[aria-label="HINT FOR STATUS help"]'));
    expect(within(document.querySelector('.auth-overlay')).getByRole('heading', { name: 'HINT FOR STATUS' })).toBeTruthy();
  });

  it('adds a staff member, closes the sheet and puts them on top of the list', async () => {
    const { container } = await open();
    await openAdd();
    fill('First name', 'Salam');
    fill('Last name', 'Mia');
    fill('Job', 'OTHER');
    fill('Job name', 'Guard');
    fill('Phone', '01755555555');
    fill('Short address', 'Gate house');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Add staff' }));

    await screen.findByText('The staff member is added.');
    const post = JSON.parse(calls.find((call) => call.method === 'POST').body);
    expect(post).toEqual({ first_name: 'Salam', last_name: 'Mia', job: 'OTHER', job_title: 'Guard', phone: '01755555555', short_address: 'Gate house', nid: null });
    expect(sheet(), 'the add sheet closes on success').toBeNull();
    await waitFor(() => expect(rows(container)[0].slice(1, 3)).toEqual(['Salam Mia', 'Guard']));
  });

  it('shows every fact of a staff member on the view sheet', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'View Abdul Karim' }));
    const view = sheet();
    expect(view.querySelector('.member-modal-card').classList.contains('member-modal-wide'), 'a big sheet, as the member view').toBe(true);
    expect(view.querySelector('.vf-hero-wide .vf-who strong').textContent, 'the full name centred under the photo').toBe('Abdul Karim');
    expect(view.querySelector('.vf-hero-wide .vf-who span').textContent, 'the job centred under the name').toBe('Main chef');
    const facts = [...view.querySelectorAll('.vf-grid > .vf-cell')].map((line) => [line.querySelector('dt').textContent, line.querySelector('dd').textContent]);
    expect(facts).toEqual([
      ['Full name', 'Abdul Karim'],
      ['Job', 'Main chef'],
      ['Phone', '01710000001'],
      ['Short address', 'House 1, Station Road'],
      ['NID', '1990123456789'],
      ['Joined on', '2026-11-01'],
      ['Status', 'Active'],
    ]);
    expect(view.querySelectorAll('input, select'), 'nothing on the view sheet is editable').toHaveLength(0);
  });

  it('updates the job and status from the update sheet, the name, NID and joining day locked', async () => {
    const { container } = await open();
    fireEvent.click(screen.getByRole('button', { name: 'Update Jamal Uddin' }));
    const edit = sheet();
    for (const label of ['First name', 'Last name', 'NID', 'Joined on']) {
      expect(within(edit).getByLabelText(label).disabled, `${label} is locked`).toBe(true);
    }
    const status = within(edit).getByLabelText('Status');
    expect([...status.options].map((option) => option.textContent)).toEqual(['Active', 'Inactive']);
    expect(status.value).toBe('ACTIVE');
    expect(within(edit).queryByLabelText('Monthly salary (optional)'), 'the salary is the manager\'s').toBeNull();

    fill('Job', 'HELPER_CHEF');
    fill('Status', 'INACTIVE');
    fireEvent.click(within(edit).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch.path).toMatch(/\/admin\/staff\/2$/);
    const body = JSON.parse(patch.body);
    expect(body).toEqual({ job: 'HELPER_CHEF', job_title: null, phone: '01710000002', short_address: 'House 2, Station Road', status: 'INACTIVE' });
    await waitFor(() => expect(rows(container)[1].slice(1, 3)).toEqual(['Jamal Uddin', 'Helper chef']));
    expect(rows(container)[1][6]).toBe('Inactive');
  });
});
