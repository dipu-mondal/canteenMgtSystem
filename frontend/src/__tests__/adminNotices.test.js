// @vitest-environment jsdom
// The Org Admin's Notices page: the Super Admin's notices to read, and the canteen's own notices,
// each sent to everyone or to one person on the roster. A section of its own holds a full-width
// Publish Notice button that opens the notice sheet:
// who it goes to, the title and the message. Each notice opens to be read; a canteen notice can be
// removed, a platform one cannot. Members see a canteen notice to everyone, or to them alone.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import NoticeBoard from '../components/NoticeBoard';
import AdminNotices from '../pages/AdminNotices';
import Notices from '../pages/Notices';

const SESSION = (role = 'ORG_ADMIN', id = 1) => ({
  user: { id, name: 'Ruma Akter', role, canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  role,
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/admin/dashboard',
  subscription: null,
});

const NOTICES = () => [
  { id: 9, scope: 'CANTEEN_INTERNAL', title: 'Your dues', body: 'Please clear your dues by Friday.', posted_by: 'Ruma Akter', poster_role: 'ORG_ADMIN', recipient: { id: 21, name: 'Karim Mia' }, created_at: '2026-12-26T10:00:00+00:00' },
  { id: 8, scope: 'CANTEEN_INTERNAL', title: 'Eid holiday', body: 'No meals on Eid day.', posted_by: 'Ruma Akter', poster_role: 'ORG_ADMIN', recipient: null, created_at: '2026-12-20T10:00:00+00:00' },
  { id: 7, scope: 'PLATFORM_GLOBAL', title: 'Maintenance', body: 'The platform is down on Friday night.', posted_by: 'Platform', poster_role: 'SUPER_ADMIN', recipient: null, created_at: '2026-11-30T10:00:00+00:00' },
];

const USERS = [
  { id: 1, name: 'Ruma Akter', role: 'ORG_ADMIN', status: 'ACTIVE' },
  { id: 21, name: 'Karim Mia', role: 'MEMBER', status: 'ACTIVE' },
  { id: 22, name: 'Sabbir Ahmed', role: 'MANAGER', status: 'ACTIVE' },
  { id: 23, name: 'Alim Uddin', role: 'MEMBER', status: 'INACTIVE' },
  { id: 24, name: 'Bina Das', role: 'MEMBER', status: 'ACTIVE' },
];

const reply = (status, body) => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });

let calls;
let notices;
let refuse;

async function open() {
  calls = [];
  notices = NOTICES();
  window.localStorage.setItem('canteen.token', 'test-token');
  globalThis.fetch = vi.fn((url, init = {}) => {
    const path = String(url).replace(/^.*\/api/, '');
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ path, method, body });
    if (path === '/auth/me') return reply(200, SESSION());
    if (path === '/admin/users') return reply(200, { users: USERS });
    if (path === '/admin/notices' && method === 'GET') return reply(200, { notices });
    if (path === '/admin/notices' && method === 'POST') {
      if (refuse) return reply(422, { message: 'Refused.', errors: refuse });
      const recipient = USERS.find((user) => user.id === body.recipient_user_id);
      notices = [{ id: 10, scope: 'CANTEEN_INTERNAL', title: body.title, body: body.body, posted_by: 'Ruma Akter', poster_role: 'ORG_ADMIN', recipient: recipient ? { id: recipient.id, name: recipient.name } : null, created_at: '2026-12-27T08:00:00+00:00' }, ...notices];
      return reply(201, { notice: notices[0] });
    }
    const removed = path.match(/^\/admin\/notices\/(\d+)$/);
    if (removed && method === 'DELETE') {
      notices = notices.filter((notice) => notice.id !== Number(removed[1]));
      return reply(200, { message: 'Notice removed.' });
    }
    return reply(200, {});
  });
  const out = render(h(AuthProvider, null, h(MemoryRouter, null, h(AdminNotices))));
  await waitFor(() => expect(calls.some((call) => call.path === '/admin/notices')).toBe(true));
  await new Promise((settle) => setTimeout(settle, 30));
  return out;
}

beforeEach(() => {
  refuse = null;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-27T08:00:00Z'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.removeItem('canteen.token');
  vi.restoreAllMocks();
});

const section = (heading) => screen.getByRole('heading', { name: heading }).closest('section');
const stats = (element) => [...element.querySelectorAll('.stat')]
  .map((card) => [card.querySelector('.stat-label').textContent, card.querySelector('strong').textContent]);
const rows = (element) => [...element.querySelectorAll('tbody tr')]
  .map((row) => [...row.querySelectorAll('td')].slice(0, -1).map((cell) => cell.textContent));
const sheet = () => document.querySelector('.member-modal');
const field = (label) => within(sheet()).getByLabelText(label);
const settle = () => new Promise((done) => setTimeout(done, 30));

const writer = () => section('Write a notice');

/** Opens the notice sheet from the Publish Notice button. */
function openSheet() {
  fireEvent.click(within(writer()).getByRole('button', { name: 'Publish Notice' }));
  expect(sheet(), 'the Publish Notice button opens a sheet').not.toBeNull();
}

async function write({ to, title, message } = {}) {
  openSheet();
  if (to !== undefined) fireEvent.change(field('Send to'), { target: { value: String(to) } });
  if (title !== undefined) fireEvent.change(field('Title'), { target: { value: title } });
  if (message !== undefined) fireEvent.change(field('Message'), { target: { value: message } });
  fireEvent.click(within(sheet()).getByRole('button', { name: 'Publish notice' }));
  await settle();
}

describe('the Org Admin Notices page', () => {
  it('sums the notices up in five cards', async () => {
    await open();
    expect(stats(section('Notices summary'))).toEqual([
      ['From the platform', '1'],
      ['To everyone', '1'],
      ['To one person', '1'],
      ['This month', '2'],
      ['Last notice', 'Your dues'],
    ]);
  });

  it('shows two buttons over one table: the canteen notices first, the platform notices on a press', async () => {
    await open();
    const box = section('Notices');
    const tabs = [...box.querySelectorAll('[role="tab"]')];
    expect(tabs.map((tab) => tab.querySelector('.pill-switch-label').textContent)).toEqual(['Canteen notices', 'Platform notices']);
    expect(tabs.map((tab) => tab.querySelector('.pill-switch-count').textContent), 'each button carries its count').toEqual(['2', '1']);
    expect(tabs.map((tab) => tab.getAttribute('aria-selected')), 'the canteen notices are picked first').toEqual(['true', 'false']);
    expect(box.querySelectorAll('table'), 'one table only').toHaveLength(1);
    expect([...box.querySelectorAll('thead th')].map((cell) => cell.textContent)).toEqual(['Sl', 'Title', 'Sent to', 'Date', 'Action']);
    expect(rows(box)).toEqual([
      ['1', 'Your dues', 'Karim Mia', '2026-12-26'],
      ['2', 'Eid holiday', 'Everyone', '2026-12-20'],
    ]);

    fireEvent.click(tabs[1]);
    expect(within(box).getAllByRole('tab').map((tab) => tab.getAttribute('aria-selected')), 'the platform button is picked now').toEqual(['false', 'true']);
    expect(box.querySelectorAll('table'), 'still one table').toHaveLength(1);
    expect([...box.querySelectorAll('thead th')].map((cell) => cell.textContent)).toEqual(['Sl', 'Title', 'Sent to', 'Date', 'Action']);
    expect(rows(box)).toEqual([['1', 'Maintenance', 'All canteens', '2026-11-30']]);
  });


  it('keeps a section of its own with one full-width Publish Notice button, like Add New Member', async () => {
    const { container } = await open();
    const order = [...container.querySelectorAll('section h2')].map((heading) => heading.textContent);
    expect(order).toEqual(['Notices summary', 'Write a notice', 'Notices']);
    const button = within(writer()).getByRole('button', { name: 'Publish Notice' });
    expect(button.classList.contains('members-add'), 'the full-width button of Members').toBe(true);
    expect(writer().querySelectorAll('input, select, textarea'), 'no form on the page').toHaveLength(0);
    expect(sheet()).toBeNull();
  });

  it('opens the notice form in the wide sheet: who it goes to, the title and the message', async () => {
    await open();
    openSheet();
    expect(sheet().querySelector('.member-modal-wide'), 'the wide sheet').not.toBeNull();
    expect(field('Message').closest('.field').classList.contains('notice-span'), 'the message spans both columns').toBe(true);
    expect(within(sheet()).getByRole('heading', { name: 'Publish a notice' })).toBeTruthy();
    const options = [...field('Send to').querySelectorAll('option')].map((option) => [option.value, option.textContent]);
    // everyone first, then the active members and the manager by name; never the admin or an inactive member
    expect(options).toEqual([['', 'Everyone'], ['24', 'Bina Das'], ['21', 'Karim Mia'], ['22', 'Sabbir Ahmed (Manager)']]);
    expect(field('Title').tagName).toBe('INPUT');
    expect(field('Message').tagName).toBe('TEXTAREA');
    fireEvent.click(sheet().querySelector('.member-modal-close'));
    expect(sheet(), 'the cross closes it').toBeNull();
  });

  it('publishes a notice to everyone, closes the sheet and lists it', async () => {
    await open();
    await write({ title: 'Iftar', message: 'Iftar at 6 pm.' });
    expect(calls.find((call) => call.method === 'POST').body).toEqual({ title: 'Iftar', body: 'Iftar at 6 pm.', recipient_user_id: null });
    expect(sheet()).toBeNull();
    expect(rows(section('Notices'))[0]).toEqual(['1', 'Iftar', 'Everyone', '2026-12-27']);
  });

  it('publishes a notice to one person', async () => {
    await open();
    await write({ to: 22, title: 'Cash book', message: 'Please hand over the cash book.' });
    expect(calls.find((call) => call.method === 'POST').body).toEqual({ title: 'Cash book', body: 'Please hand over the cash book.', recipient_user_id: 22 });
    expect(rows(section('Notices'))[0]).toEqual(['1', 'Cash book', 'Sabbir Ahmed', '2026-12-27']);
  });

  it('marks a blank title or message, sends nothing, keeps the sheet and clears the mark on typing', async () => {
    await open();
    await write({ title: '  ', message: '' });
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    expect(sheet(), 'the sheet stays open').not.toBeNull();
    expect(field('Title').getAttribute('aria-invalid')).toBe('true');
    expect(field('Message').getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field('Title'), { target: { value: 'Menu' } });
    expect(field('Title').getAttribute('aria-invalid')).toBe('false');
    expect(field('Message').getAttribute('aria-invalid')).toBe('true');
  });

  it('marks the field the server refuses and keeps the sheet open with what was written', async () => {
    await open();
    refuse = { recipient_user_id: ['Pick a member of this canteen.'] };
    await write({ to: 21, title: 'Dues', message: 'Pay up.' });
    expect(sheet()).not.toBeNull();
    expect(field('Send to').getAttribute('aria-invalid')).toBe('true');
    expect(field('Title').getAttribute('aria-invalid')).toBe('false');
    expect(field('Title').value).toBe('Dues');
  });

  it('opens each sheet clean', async () => {
    await open();
    await write({ to: 21, title: '', message: 'Half written.' });
    fireEvent.click(sheet().querySelector('.member-modal-close'));
    openSheet();
    expect(field('Title').value).toBe('');
    expect(field('Message').value).toBe('');
    expect(field('Send to').value).toBe('');
    expect(field('Message').getAttribute('aria-invalid')).toBe('false');
  });

  it('opens a hint from each field icon, inside the sheet, and closes it alone', async () => {
    await open();
    openSheet();
    for (const hint of ['HINT FOR SEND TO', 'HINT FOR NOTICE TITLE', 'HINT FOR NOTICE MESSAGE']) {
      fireEvent.click(within(sheet()).getByRole('button', { name: `${hint} help` }));
      const hintSheet = screen.getByRole('dialog', { name: hint });
      fireEvent.click(within(hintSheet).getAllByRole('button')[0]);
      expect(screen.queryByRole('dialog', { name: hint })).toBeNull();
      expect(sheet(), 'the notice sheet stays').not.toBeNull();
    }
  });

  it('opens a platform notice in the big NOTICE sheet every reader sees: its title, date, message and issuer', async () => {
    await open();
    fireEvent.click(screen.getByRole('tab', { name: /Platform notices/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Read Maintenance' }));
    const view = sheet();
    expect(view.querySelector('.member-modal-wide'), 'the big sheet, as every notice opens').not.toBeNull();
    expect(within(view).getByRole('heading', { name: 'Notice' })).toBeTruthy();
    expect(view.querySelector('.nv').classList.contains('nv-platform')).toBe(true);
    expect(view.querySelector('.nv-title').textContent).toBe('Maintenance');
    expect(view.querySelector('.nv-date').textContent.trim()).toBe('30 Nov 2026');
    expect(view.querySelector('.nv-body').textContent).toBe('The platform is down on Friday night.');
    expect(view.querySelector('.nv-sign strong').textContent).toBe('SUPER ADMIN');
    expect(view.querySelector('.notice-view-tag, .notice-view-facts'), 'no pill and no fact boxes').toBeNull();
    fireEvent.click(view.querySelector('.member-modal-close'));
    expect(sheet(), 'the cross closes it').toBeNull();
  });

  it('opens a canteen notice in the same sheet, issued by its poster', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Read Your dues' }));
    const view = sheet();
    expect(view.querySelector('.nv').classList.contains('nv-personal')).toBe(true);
    expect(view.querySelector('.nv-sign strong').textContent).toBe('ORG ADMIN');
    expect(view.querySelector('.nv-body').textContent).toBe('Please clear your dues by Friday.');
    fireEvent.click(view.querySelector('.member-modal-close'));
    fireEvent.click(screen.getByRole('button', { name: 'Read Eid holiday' }));
    expect(sheet().querySelector('.nv').classList.contains('nv-everyone')).toBe(true);
  });

  it('names a platform notice aimed at this canteen alone as sent to this canteen', async () => {
    await open();
    notices[2] = { ...notices[2], scope: 'PLATFORM_TARGETED' };
    fireEvent.click(screen.getByRole('button', { name: 'Remove Eid holiday' }));
    await settle();
    fireEvent.click(screen.getByRole('tab', { name: /Platform notices/ }));
    expect(rows(section('Notices'))[0][2]).toBe('This canteen');
  });

  it('removes a canteen notice from its row; a platform notice has no remove icon', async () => {
    await open();
    fireEvent.click(screen.getByRole('tab', { name: /Platform notices/ }));
    expect(within(section('Notices')).queryByRole('button', { name: /^Remove/ }), 'no remove on a platform notice').toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Canteen notices/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Eid holiday' }));
    await settle();
    expect(calls.some((call) => call.method === 'DELETE' && call.path === '/admin/notices/8')).toBe(true);
    expect(rows(section('Notices')).map((row) => row[1])).toEqual(['Your dues']);
  });
});

describe('the notice board a member reads', () => {
  const board = (viewer) => {
    const out = render(h(NoticeBoard, { notices: NOTICES(), viewerId: viewer }));
    return [...out.container.querySelectorAll('article')].map((article) => [
      article.querySelector('strong').textContent,
      article.querySelector('.badge').textContent,
      article.querySelector('footer').textContent,
    ]);
  };

  it('tags each notice by who it went to and names who posted it', () => {
    expect(board(21)).toEqual([
      ['Your dues', 'Only you', 'ORG ADMIN · 2026-12-26'],
      ['Eid holiday', 'Everyone', 'ORG ADMIN · 2026-12-20'],
      ['Maintenance', 'Platform', 'SUPER ADMIN · 2026-11-30'],
    ]);
  });

  it('names the person for anyone else who sees a notice sent to one person', () => {
    expect(board(1)[0][1]).toBe('To Karim Mia');
  });

  it('gives a member the board only, with nothing to write', async () => {
    window.localStorage.setItem('canteen.token', 'test-token');
    globalThis.fetch = vi.fn((url) => {
      const path = String(url).replace(/^.*\/api/, '');
      if (path === '/auth/me') return reply(200, SESSION('MEMBER', 21));
      if (path === '/notices') return reply(200, { notices: NOTICES().slice(0, 2) });
      return reply(200, {});
    });
    const { container } = render(h(AuthProvider, null, h(MemoryRouter, null, h(Notices, { kind: 'canteen' }))));
    await waitFor(() => expect(container.querySelectorAll('article')).toHaveLength(2));
    expect(container.querySelector('form')).toBeNull();
    expect(container.querySelector('article .badge').textContent).toBe('Only you');
  });
});

describe('the notice tables', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

  it('keep every column heading on one line', () => {
    expect(css).toMatch(/\.notice-table th\s*\{[^}]*white-space:\s*nowrap/);
  });
});

describe('the notice table cells', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

  it('stay on one line, all but the notice title', () => {
    expect(css).toMatch(/\.notice-table td:not\(:nth-child\(2\)\)\s*\{[^}]*white-space:\s*nowrap/);
  });
});

describe('the notice sheet form', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

  it('sets who it goes to beside the title, then the message and the button across both columns', () => {
    expect(css).toMatch(/\.notice-form\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(css).toMatch(/\.notice-form \.notice-span,\s*\.notice-form \.members-add\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  });
});
