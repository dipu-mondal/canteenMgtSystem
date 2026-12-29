// @vitest-environment jsdom
// Message Manager, in the member's menu: a member writes to the manager (a subject and the
// message, in a sheet), and every message sent is a row of a searchable table — the subject,
// when it went, Answered or Waiting — that opens the thread with the manager's answer. The
// manager has nothing to send there and is pointed to the Message Box.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import MemberMessages from '../pages/MemberMessages';

const SESSION = (role) => ({
  user: { id: 4, name: 'Nusrat Jahan', role, canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  must_change_credentials: false,
  profile_completed: true,
  allowed_modules: ['MEMBER'],
  setup_completed: true,
  dashboard: '/member/dashboard',
  subscription: null,
});

const answer = (body, status = 200) => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });

let calls;
let messages;

function mockFetch(role = 'MEMBER') {
  calls = [];
  messages = [
    { id: 2, subject: 'Less oil please', body: 'The curry is oily.', created_at: '2026-12-27T10:00:00+06:00', reply: { id: 9, title: 'About the oil', body: 'Less oil from Sunday.', created_at: '2026-12-28T09:00:00+06:00' } },
    { id: 1, subject: 'Water filter', body: 'The filter leaks.', created_at: '2026-12-20T10:00:00+06:00', reply: null },
  ];
  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    calls.push({ path, method, body: options.body });
    if (path.endsWith('/auth/me')) return answer(SESSION(role));
    if (path.endsWith('/member/messages') && method === 'GET') return answer({ messages });
    if (path.endsWith('/member/messages') && method === 'POST') {
      const { subject, body } = JSON.parse(options.body);
      const item = { id: 3, subject, body, created_at: '2026-12-29T10:00:00+06:00', reply: null };
      messages = [item, ...messages];
      return answer({ message: 'Message sent to the manager.', item }, 201);
    }
    return answer({});
  });
}

async function open(role) {
  mockFetch(role);
  window.localStorage.setItem('canteen.token', 'test-token');
  const out = render(h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/member/messages'] }, h(MemberMessages))));
  await waitFor(() => expect(calls.some((call) => call.path.endsWith('/auth/me'))).toBe(true));
  await new Promise((settle) => setTimeout(settle, 30));
  return out;
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

const section = (name) => screen.getByRole('heading', { name }).closest('section');
const rows = (box) => [...box.querySelectorAll('tbody tr')].map((row) => [...row.querySelectorAll('td')].map((td) => td.textContent.trim()));
const sheet = () => document.querySelector('.member-modal');

describe('Message Manager', () => {
  it('lists the messages sent, newest first, in a searchable table', async () => {
    await open();
    const box = section('My messages');
    expect([...box.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual(['Sl', 'Subject', 'Sent on', 'Status', 'Action']);
    expect(rows(box)).toEqual([
      ['1', 'Less oil please', '2026-12-27', 'Answered', ''],
      ['2', 'Water filter', '2026-12-20', 'Waiting', ''],
    ]);
    expect(within(box.querySelector('.card-head')).getByRole('searchbox', { name: 'Search messages' }), 'the search sits in the card head').toBeTruthy();
    const stats = [...document.querySelectorAll('.stats .stat')].slice(0, 3).map((stat) => stat.querySelector('strong').textContent);
    expect(stats, 'sent, answered, waiting').toEqual(['2', '1', '1']);
  });

  it('writes to the manager from the sheet, and the new message joins the table', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: /Write to Manager/ }));
    const form = sheet();
    expect(within(form).getByRole('heading', { name: 'Write to the manager' })).toBeTruthy();
    fireEvent.click(within(form).getByRole('button', { name: /Send to manager/ }));
    expect(within(form).getByLabelText('Subject').getAttribute('aria-invalid'), 'a blank subject is marked').toBe('true');
    expect(calls.filter((call) => call.method === 'POST'), 'nothing sent yet').toHaveLength(0);
    fireEvent.change(within(form).getByLabelText('Subject'), { target: { value: ' Rice is cold ' } });
    fireEvent.change(within(form).getByLabelText('Your message'), { target: { value: 'Lunch rice was cold today.' } });
    fireEvent.click(within(form).getByRole('button', { name: /Send to manager/ }));
    await waitFor(() => expect(rows(section('My messages'))[0][1]).toBe('Rice is cold'));
    const post = calls.find((call) => call.method === 'POST');
    expect(JSON.parse(post.body)).toEqual({ subject: 'Rice is cold', body: 'Lunch rice was cold today.' });
    expect(sheet(), 'the sheet closes once sent').toBeNull();
  });

  it('opens a message with the manager\'s answer', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Open Less oil please' }));
    expect(sheet().textContent).toContain('The curry is oily.');
    expect(sheet().textContent).toContain('Less oil from Sunday.');
  });

  it('points the manager to the Message Box instead', async () => {
    await open('MANAGER');
    expect(screen.getByRole('link', { name: 'Message Box' }).getAttribute('href')).toBe('/manager/messages');
    expect(screen.queryByRole('button', { name: /Write to Manager/ })).toBeNull();
    expect(calls.some((call) => call.path.endsWith('/member/messages')), 'the manager has no messages to fetch').toBe(false);
  });
});
