// @vitest-environment jsdom
// The member's Notices page: the notices are rows of one table, with a Status column that reads
// Unseen or Seen, the unseen ones on top. The eye in each row opens the notice in the big NOTICE
// sheet and makes it seen, which moves it down among the seen ones. Pills over the table pick the
// kind, and the search sits at the right end of the pills' row.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import MemberNotices, { unseenFirst } from '../pages/MemberNotices';

const SESSION = {
  user: { id: 4, name: 'Nusrat Jahan', role: 'MEMBER', canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  must_change_credentials: false,
  profile_completed: true,
  allowed_modules: ['MEMBER'],
  setup_completed: true,
  dashboard: '/member/dashboard',
  subscription: null,
};

// newest first, as the server sends them
const NOTICES = [
  { id: 9, scope: 'CANTEEN_INTERNAL', poster_role: 'MANAGER', title: 'Fish on Friday', body: 'Fish curry for lunch.', recipient: null, seen: true, created_at: '2026-12-28T10:00:00+06:00' },
  { id: 8, scope: 'CANTEEN_INTERNAL', poster_role: 'MANAGER', title: 'About the oil', body: 'Less oil from Sunday.', recipient: { id: 4 }, in_reply_to: { id: 2, subject: 'Less oil please' }, seen: false, created_at: '2026-12-27T10:00:00+06:00' },
  { id: 7, scope: 'PLATFORM_WIDE', poster_role: null, title: 'Maintenance', body: 'Down on Friday night.', recipient: null, seen: false, created_at: '2026-12-20T10:00:00+06:00' },
  { id: 6, scope: 'CANTEEN_INTERNAL', poster_role: 'ORG_ADMIN', title: 'New rates', body: 'Lunch is 70 now.', recipient: null, seen: true, created_at: '2026-12-10T10:00:00+06:00' },
];

const answer = (body, status = 200) => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });

let calls;

async function open() {
  calls = [];
  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    calls.push({ path, method });
    if (path.endsWith('/auth/me')) return answer(SESSION);
    if (path.endsWith('/notices') && method === 'GET') return answer({ notices: NOTICES.map((n) => ({ ...n })) });
    if (path.endsWith('/member/messages')) return answer({ messages: [] });
    if (path.endsWith('/seen')) return answer({ seen: true });
    return answer({});
  });
  window.localStorage.setItem('canteen.token', 'test-token');
  const out = render(h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/member/notices'] }, h(MemberNotices))));
  await waitFor(() => expect(calls.some((call) => call.path.endsWith('/notices'))).toBe(true));
  await new Promise((settle) => setTimeout(settle, 30));
  return out;
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

const board = () => screen.getByRole('heading', { name: 'Notice board' }).closest('section');
const rows = () => [...board().querySelectorAll('tbody tr')].map((row) => [...row.querySelectorAll('td')].map((td) => td.textContent.trim()));
const titles = () => rows().map((row) => row[1]);
const statuses = () => rows().map((row) => row[5]);

describe('Member notices table', () => {
  it('lists the notices as rows of one table with a Status column', async () => {
    await open();
    expect(board().querySelectorAll('table')).toHaveLength(1);
    expect([...board().querySelectorAll('thead th')].map((th) => th.textContent)).toEqual(['Sl', 'Title', 'From', 'Type', 'Date', 'Status', 'Action']);
    expect(board().querySelector('.mn-notice'), 'no notice cards any more').toBeNull();
    expect(rows()[0][0]).toBe('1');
  });

  it('puts the unseen notices on top and the seen ones under them, each newest first', async () => {
    await open();
    expect(titles()).toEqual(['About the oil Re: Less oil please', 'Maintenance', 'Fish on Friday', 'New rates']);
    expect(statuses()).toEqual(['Unseen', 'Unseen', 'Seen', 'Seen']);
    expect(unseenFirst([{ id: 1, seen: true }, { id: 2, seen: false }]).map((n) => n.id)).toEqual([2, 1]);
  });

  it('opens a notice from the eye in the big NOTICE sheet, marks it seen and moves it down', async () => {
    await open();
    fireEvent.click(within(board()).getByRole('button', { name: 'View Maintenance' }));
    const sheet = document.querySelector('.member-modal-card');
    expect(sheet.classList.contains('member-modal-wide')).toBe(true);
    expect(within(sheet).getByText('Down on Friday night.')).toBeTruthy();
    await waitFor(() => expect(calls.some((call) => call.path.endsWith('/notices/7/seen') && call.method === 'POST')).toBe(true));
    expect(statuses()).toEqual(['Unseen', 'Seen', 'Seen', 'Seen']);
    expect(titles()[0]).toBe('About the oil Re: Less oil please');
    expect(titles().indexOf('Maintenance'), 'among the seen ones now').toBeGreaterThan(0);
  });

  it('opens a seen notice without telling the server again', async () => {
    await open();
    fireEvent.click(within(board()).getByRole('button', { name: 'View New rates' }));
    expect(document.querySelector('.member-modal-card')).not.toBeNull();
    await new Promise((settle) => setTimeout(settle, 20));
    expect(calls.some((call) => call.path.endsWith('/seen'))).toBe(false);
  });

  it('keeps the kind pills over the table with the search at the right end of their row', async () => {
    await open();
    const tools = board().querySelector('.table-tools');
    expect(tools.firstElementChild.classList.contains('pill-switch')).toBe(true);
    expect(tools.lastElementChild.classList.contains('table-search')).toBe(true);
    expect(tools.querySelector('input').getAttribute('aria-label')).toBe('Search notices');
    expect(board().querySelector('.card-head-search input'), 'not in the card head').toBeNull();
    const tabs = within(tools).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['All4', 'For me1', 'Everyone2', 'Platform1']);
    fireEvent.click(tabs[2]);
    expect(titles(), 'the unseen first within a kind too').toEqual(['Fish on Friday', 'New rates']);
  });

  it('narrows the rows by the search, the status included', async () => {
    await open();
    fireEvent.change(within(board()).getByRole('searchbox', { name: 'Search notices' }), { target: { value: 'unseen' } });
    const visible = [...board().querySelectorAll('tbody tr')].filter((row) => !row.hidden && row.style.display !== 'none');
    expect(visible.map((row) => row.querySelectorAll('td')[1].textContent.trim())).toEqual(['About the oil Re: Less oil please', 'Maintenance']);
  });

  it('writes each status as a chip: amber Unseen, green Seen with the double tick', async () => {
    await open();
    const chips = [...board().querySelectorAll('.mn-seen-chip')];
    expect(chips.map((chip) => chip.className)).toEqual(['mn-seen-chip is-unseen', 'mn-seen-chip is-unseen', 'mn-seen-chip is-seen', 'mn-seen-chip is-seen']);
    expect(chips[2].querySelector('svg').getAttribute('data-icon')).toBe('check-double');
  });
});
