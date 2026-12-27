// @vitest-environment jsdom
// Pop-up ads. The Org Admin uploads an image ad on the Pop-Ups page and sees every ad in a list;
// one ad at a time is active, and any older ad can be made the active one again or switched off.
// The active ad pops up on the dashboard at 500 × 500 with a cross at its top right; once closed it
// stays closed for the rest of the sign-in.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import DashboardAd from '../components/DashboardAd';
import AdminPopups from '../pages/AdminPopups';

const SESSION = {
  user: { id: 1, name: 'Ruma Akter', role: 'ORG_ADMIN', canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  role: 'ORG_ADMIN',
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/admin/dashboard',
  subscription: null,
};

const ADS = () => [
  { id: 6, scope: 'ORGANIZATION', title: 'Eid menu', image_url: '/storage/ads/3/eid.png', is_active: true, created_at: '2026-12-26T10:00:00+00:00' },
  { id: 5, scope: 'ORGANIZATION', title: 'Iftar offer', image_url: '/storage/ads/3/iftar.png', is_active: false, created_at: '2026-12-20T10:00:00+00:00' },
  { id: 4, scope: 'ORGANIZATION', title: 'Winter soup', image_url: '/storage/ads/3/soup.png', is_active: false, created_at: '2026-11-30T10:00:00+00:00' },
];

const reply = (status, body) => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });

let calls;
let ads;
let refuse;
let queue;

function serve() {
  calls = [];
  globalThis.fetch = vi.fn((url, init = {}) => {
    const path = String(url).replace(/^.*\/api/, '');
    const method = init.method ?? 'GET';
    const body = init.body instanceof FormData ? Object.fromEntries(init.body.entries()) : init.body ? JSON.parse(init.body) : null;
    calls.push({ path, method, body });
    if (path === '/auth/me') return reply(200, SESSION);
    if (path === '/advertisements/active') return reply(200, { queue });
    // the server lists the oldest first; the page puts the newest on top
    if (path === '/admin/advertisements' && method === 'GET') return reply(200, { advertisements: [...ads].reverse() });
    if (path === '/admin/advertisements/upload') {
      if (refuse) return reply(422, { message: 'Invalid', errors: refuse });
      ads = [{ id: 7, scope: 'ORGANIZATION', title: body.title, image_url: '/storage/ads/3/new.png', is_active: true, created_at: '2026-12-27T08:00:00+00:00' }, ...ads.map((ad) => ({ ...ad, is_active: false }))];
      return reply(201, { advertisement: ads[0] });
    }
    const activate = path.match(/^\/admin\/advertisements\/(\d+)\/activate$/);
    if (activate) {
      ads = ads.map((ad) => ({ ...ad, is_active: ad.id === Number(activate[1]) }));
      return reply(200, { advertisement: ads.find((ad) => ad.is_active) });
    }
    const one = path.match(/^\/admin\/advertisements\/(\d+)$/);
    if (one && method === 'PATCH') {
      ads = ads.map((ad) => (ad.id === Number(one[1]) ? { ...ad, is_active: body.is_active } : ad));
      return reply(200, { advertisement: ads.find((ad) => ad.id === Number(one[1])) });
    }
    if (one && method === 'DELETE') {
      ads = ads.filter((ad) => ad.id !== Number(one[1]));
      return reply(200, { deleted: true });
    }
    return reply(404, { message: 'Not found' });
  });
}

const settle = () => new Promise((done) => setTimeout(done, 0));

async function open() {
  ads = ADS();
  serve();
  const view = render(h(MemoryRouter, null, h(AuthProvider, null, h(AdminPopups))));
  await waitFor(() => expect(screen.getAllByText('Eid menu').length).toBeGreaterThan(0));
  return view;
}

const section = (title) => screen.getByRole('heading', { name: title }).closest('section');
const sheet = () => document.querySelector('.member-modal');
const field = (label) => within(sheet()).getByLabelText(label);
const stats = (card) => [...card.querySelectorAll('.stat')].map((stat) => [stat.querySelector('.stat-label').textContent, stat.querySelector('strong').textContent]);
const rows = () => [...section('Pop-up ads').querySelectorAll('tbody tr')].map((row) => [...row.cells].slice(0, 5).map((cell, index) => (index === 1 ? cell.querySelector('img')?.getAttribute('src') : cell.textContent)));
const picture = (name = 'ad.png', type = 'image/png') => new File(['x'], name, { type });

async function upload({ title, file } = {}) {
  fireEvent.click(within(section('Upload an ad')).getByRole('button', { name: 'Upload Ad' }));
  if (title !== undefined) fireEvent.change(field('Title'), { target: { value: title } });
  if (file) fireEvent.change(field('Image'), { target: { files: [file] } });
  fireEvent.click(within(sheet()).getByRole('button', { name: 'Upload ad' }));
  await act(settle);
  await act(settle);
}

beforeEach(() => {
  // jsdom cannot hand a picked file to node's object URLs, so the preview gets a stand-in address
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  refuse = null;
  queue = [];
  window.localStorage.setItem('canteen.token', 'test-token');
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the Org Admin Pop-Ups page', () => {
  it('sums the ads up in five cards', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-27T09:00:00'));
    await open();
    expect(stats(section('Pop-up ads summary'))).toEqual([
      ['All ads', '3'],
      ['Active', '1'],
      ['Inactive', '2'],
      ['This month', '2'],
      ['Showing now', 'Eid menu'],
    ]);
    vi.useRealTimers();
  });

  it('lists every ad with its picture, its upload date and whether it is active', async () => {
    await open();
    expect([...section('Pop-up ads').querySelectorAll('thead th')].map((cell) => cell.textContent)).toEqual(['Sl', 'Ad', 'Title', 'Uploaded', 'Status', 'Action']);
    expect(rows()).toEqual([
      ['1', '/storage/ads/3/eid.png', 'Eid menu', '2026-12-26', 'Active'],
      ['2', '/storage/ads/3/iftar.png', 'Iftar offer', '2026-12-20', 'Inactive'],
      ['3', '/storage/ads/3/soup.png', 'Winter soup', '2026-11-30', 'Inactive'],
    ]);
  });

  it('opens a small sheet from the full-width Upload Ad button: a title and an image', async () => {
    await open();
    const button = within(section('Upload an ad')).getByRole('button', { name: 'Upload Ad' });
    expect(button.classList.contains('members-add')).toBe(true);
    fireEvent.click(button);
    expect(sheet().querySelector('.member-modal-wide'), 'the small sheet').toBeNull();
    expect(within(sheet()).getByRole('heading', { name: 'Upload an ad' })).toBeTruthy();
    expect(field('Title').tagName).toBe('INPUT');
    expect(field('Image').getAttribute('type')).toBe('file');
    expect(field('Image').getAttribute('accept')).toContain('image/png');
  });

  it('uploads the image with its title, closes the sheet and lists the new ad as the active one', async () => {
    await open();
    await upload({ title: 'Pitha festival', file: picture('pitha.png') });
    const post = calls.find((call) => call.path === '/admin/advertisements/upload');
    expect(post.method).toBe('POST');
    expect(post.body.title).toBe('Pitha festival');
    expect(post.body.image.name).toBe('pitha.png');
    expect(sheet()).toBeNull();
    expect(rows().map((row) => [row[2], row[4]])).toEqual([
      ['Pitha festival', 'Active'],
      ['Eid menu', 'Inactive'],
      ['Iftar offer', 'Inactive'],
      ['Winter soup', 'Inactive'],
    ]);
  });

  it('marks a blank title or a missing image, sends nothing, and clears the mark on change', async () => {
    await open();
    await upload({ title: '  ' });
    expect(calls.some((call) => call.path === '/admin/advertisements/upload')).toBe(false);
    expect(field('Title').getAttribute('aria-invalid')).toBe('true');
    expect(field('Image').getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field('Image'), { target: { files: [picture()] } });
    expect(field('Image').getAttribute('aria-invalid')).toBe('false');
    expect(sheet().querySelector('.ad-preview').getAttribute('src'), 'the picked picture is previewed').toBe('blob:preview');
    expect(field('Title').getAttribute('aria-invalid')).toBe('true');
  });

  it('holds a picture over 500 KB back: red mark, its size in red beside the cap, nothing sent', async () => {
    await open();
    const big = new File([new Uint8Array(500 * 1024 + 1)], 'big.png', { type: 'image/png' });
    await upload({ title: 'Menu', file: big });
    expect(calls.some((call) => call.path === '/admin/advertisements/upload')).toBe(false);
    expect(field('Image').getAttribute('aria-invalid')).toBe('true');
    const size = sheet().querySelector('.file-pick-size');
    expect(size.classList.contains('over')).toBe(true);
    expect(size.textContent).toBe('500 KB · max 500 KB');
    // a picture right at the cap is fine
    fireEvent.change(field('Image'), { target: { files: [new File([new Uint8Array(500 * 1024)], 'ok.png', { type: 'image/png' })] } });
    expect(field('Image').getAttribute('aria-invalid')).toBe('false');
    expect(sheet().querySelector('.file-pick-size').classList.contains('over')).toBe(false);
  });

  it('puts the Choose image pill first in the picture box, then the name', async () => {
    await open();
    fireEvent.click(within(section('Upload an ad')).getByRole('button', { name: 'Upload Ad' }));
    const parts = [...sheet().querySelector('.file-pick').children].map((child) => child.className || child.tagName);
    expect(parts).toEqual(['INPUT', 'file-pick-pill', 'file-pick-name']);
    expect(sheet().querySelector('.file-pick-pill').textContent).toBe('Choose image');
  });

  it('marks the image the server refuses and keeps the sheet open', async () => {
    await open();
    refuse = { image: ['The image must be a picture.'] };
    await upload({ title: 'Menu', file: picture('menu.png') });
    expect(sheet()).not.toBeNull();
    expect(field('Image').getAttribute('aria-invalid')).toBe('true');
    expect(field('Title').getAttribute('aria-invalid')).toBe('false');
  });

  it('opens a hint from each field icon, inside the sheet, and closes it alone', async () => {
    await open();
    fireEvent.click(within(section('Upload an ad')).getByRole('button', { name: 'Upload Ad' }));
    for (const hint of ['HINT FOR AD TITLE', 'HINT FOR AD IMAGE']) {
      fireEvent.click(within(sheet()).getByRole('button', { name: `${hint} help` }));
      const hintSheet = screen.getByRole('dialog', { name: hint });
      fireEvent.click(within(hintSheet).getAllByRole('button')[0]);
      expect(screen.queryByRole('dialog', { name: hint })).toBeNull();
      expect(sheet(), 'the upload sheet stays').not.toBeNull();
    }
  });

  it('makes an older ad the active one; the one shown before goes off', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Activate Iftar offer' }));
    await act(settle);
    await act(settle);
    expect(calls.find((call) => call.path === '/admin/advertisements/5/activate').method).toBe('POST');
    expect(rows().map((row) => row[4])).toEqual(['Inactive', 'Active', 'Inactive']);
    expect(screen.queryByRole('button', { name: 'Activate Eid menu' })).toBeTruthy();
  });

  it('switches the active ad off, so none is shown', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate Eid menu' }));
    await act(settle);
    await act(settle);
    expect(calls.find((call) => call.method === 'PATCH').body).toEqual({ is_active: false });
    expect(rows().map((row) => row[4])).toEqual(['Inactive', 'Inactive', 'Inactive']);
  });

  it('removes an ad from its row', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Winter soup' }));
    await act(settle);
    await act(settle);
    expect(calls.find((call) => call.method === 'DELETE').path).toBe('/admin/advertisements/4');
    expect(rows().map((row) => row[2])).toEqual(['Eid menu', 'Iftar offer']);
  });

  it('shows any ad as it pops up, from the eye icon', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'View Iftar offer' }));
    const ad = screen.getByRole('dialog', { name: 'Ad: Iftar offer' });
    expect(ad.querySelector('img').getAttribute('src')).toBe('/storage/ads/3/iftar.png');
    fireEvent.click(within(ad).getByRole('button', { name: 'Close the ad' }));
    expect(screen.queryByRole('dialog', { name: 'Ad: Iftar offer' })).toBeNull();
  });
});

describe('the ad on a dashboard', () => {
  async function dashboard() {
    serve();
    render(h(DashboardAd));
    await act(settle);
    await act(settle);
  }

  it('pops up the active ad with a cross at its top right, and stays closed once closed', async () => {
    queue = [{ id: 6, title: 'Eid menu', image_url: '/storage/ads/3/eid.png' }];
    await dashboard();
    const ad = screen.getByRole('dialog', { name: 'Ad: Eid menu' });
    expect(ad.querySelector('img').getAttribute('src')).toBe('/storage/ads/3/eid.png');
    fireEvent.click(within(ad).getByRole('button', { name: 'Close the ad' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    cleanup();
    await dashboard();
    expect(screen.queryByRole('dialog'), 'closed for the rest of the sign-in').toBeNull();
  });

  it('shows the next ad in the queue after one is closed, and nothing when there is none', async () => {
    queue = [
      { id: 2, title: 'Platform news', image_url: '/storage/ads/p.png' },
      { id: 6, title: 'Eid menu', image_url: '/storage/ads/3/eid.png' },
    ];
    await dashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Close the ad' }));
    expect(screen.getByRole('dialog', { name: 'Ad: Eid menu' })).toBeTruthy();

    cleanup();
    queue = [];
    window.sessionStorage.clear();
    await dashboard();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes with the Escape key too', async () => {
    queue = [{ id: 6, title: 'Eid menu', image_url: '/storage/ads/3/eid.png' }];
    await dashboard();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sits on every dashboard', () => {
    for (const page of ['AdminDashboard', 'ManagerDashboard', 'MemberDashboard']) {
      const source = readFileSync(resolve(process.cwd(), `src/pages/${page}.jsx`), 'utf8');
      expect(source, page).toMatch(/<DashboardAd \/>/);
    }
  });

  it('is 500 by 500 at most, the cross at the top right', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toMatch(/\.ad-popup\s*\{[^}]*width:\s*min\(500px/);
    expect(css).toMatch(/\.ad-popup\s*\{[^}]*aspect-ratio:\s*1\s*\/\s*1/);
    expect(css).toMatch(/\.ad-popup-close\s*\{[^}]*top:\s*10px;[^}]*right:\s*10px/);
  });
});
