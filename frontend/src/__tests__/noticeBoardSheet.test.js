// @vitest-environment jsdom
// The shared notice board (the Manager's Notices page, the dashboards, the Super Admin's board):
// a click on a notice opens it in the same small NOTICE sheet every reader sees, and opening an
// unseen one tells the server it was seen.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import NoticeBoard from '../components/NoticeBoard';

const NOTICES = [
  { id: 7, scope: 'CANTEEN_INTERNAL', poster_role: 'MANAGER', title: 'Water off', body: 'No water on Monday morning.', recipient: null, seen: false, created_at: '2026-12-28T10:00:00+06:00' },
  { id: 3, scope: 'PLATFORM_WIDE', poster_role: null, title: 'Maintenance', body: 'Down on Friday night.', recipient: null, seen: true, created_at: '2026-11-30T10:00:00+06:00' },
];

let calls;
beforeEach(() => {
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
    calls.push([String(url), opts?.method ?? 'GET']);
    return new Response(JSON.stringify({ seen: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sheet = () => document.querySelector('.member-modal-card');

describe('the shared notice board', () => {
  it('opens a notice in the NOTICE sheet, and marks an unseen one seen', async () => {
    render(h(NoticeBoard, { notices: NOTICES, viewerId: 4 }));
    fireEvent.click(screen.getByRole('button', { name: 'Read Water off' }));
    const view = sheet();
    expect(view.classList.contains('member-modal-wide'), 'the big sheet').toBe(true);
    expect(view.querySelector('.nv-title').textContent).toBe('Water off');
    expect(view.querySelector('.nv-date').textContent.trim()).toBe('28 Dec 2026');
    expect(view.querySelector('.nv-body').textContent).toBe('No water on Monday morning.');
    expect(view.querySelector('.nv-sign strong').textContent).toBe('MANAGER');
    await Promise.resolve();
    expect(calls.filter(([url, method]) => url.endsWith('/notices/7/seen') && method === 'POST')).toHaveLength(1);
    fireEvent.click(view.querySelector('.member-modal-close'));
    expect(sheet()).toBeNull();
  });

  it('opens a seen notice without telling the server again', async () => {
    render(h(NoticeBoard, { notices: NOTICES, viewerId: 4 }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Read Maintenance' }), { key: 'Enter' });
    expect(sheet().querySelector('.nv').classList.contains('nv-platform')).toBe(true);
    expect(sheet().querySelector('.nv-sign strong').textContent).toBe('SUPER ADMIN');
    await Promise.resolve();
    expect(calls.filter(([url]) => url.includes('/seen'))).toHaveLength(0);
  });
});
