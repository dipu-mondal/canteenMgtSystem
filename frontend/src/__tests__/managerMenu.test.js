// @vitest-environment jsdom
// Whoever is the canteen's Manager right now holds two modules. The sidebar shows one at a time:
// on a member page the member menu plus one entry, Manager Module, that opens the manager module;
// on a manager page the manager menu plus one entry, User Module, that brings them back.
// A plain member never sees either entry.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import Layout, { navGroups } from '../components/Layout';

const sessionAs = (role, modules) => ({
  user: { id: 5, name: 'Kulsum Akter', role, canteen_name: 'Lake Canteen', canteen_initial: 'L', photo: null },
  allowed_modules: modules,
  profile_completed: true,
  setup_completed: true,
  subscription: null,
});

let current = null;
vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ session: current, logout: vi.fn(), refresh: vi.fn() }),
}));

// the two module homes, each behind its own module, the way App.jsx wires them
function renderAt(path, session) {
  current = session;
  return render(
    h(MemoryRouter, { initialEntries: [path] },
      h(Routes, null,
        h(Route, { path: '/member/*', element: h(Layout, { module: 'MEMBER' }, h('p', null, 'member page')) }),
        h(Route, { path: '/manager/*', element: h(Layout, { module: 'MANAGER' }, h('p', null, 'manager page')) }),
      )),
  );
}

const sidebarLinks = (container) =>
  [...container.querySelectorAll('.sidebar-nav a')].map((link) => link.textContent);

afterEach(() => {
  cleanup();
  current = null;
});

describe('the current Manager', () => {
  const manager = sessionAs('MANAGER', ['MANAGER', 'MEMBER']);

  it('sees the member menu with one Manager Module entry on a member page', () => {
    const { container } = renderAt('/member/dashboard', manager);

    expect(sidebarLinks(container)).toEqual(['Overview', 'Meal Bookings', 'My Ledger', 'Deposits', 'Notices', 'Manager Module']);
    expect(container.querySelector('.sidebar-nav a[href^="/manager/"]:not([href="/manager/dashboard"])'), 'no manager pages listed here').toBeNull();
    expect(screen.getByRole('link', { name: 'Manager Module' }).getAttribute('href')).toBe('/manager/dashboard');
  });

  it('goes to the manager module, and User Module brings them back', () => {
    const { container } = renderAt('/member/dashboard', manager);

    fireEvent.click(screen.getByRole('link', { name: 'Manager Module' }));
    expect(screen.getByText('manager page')).toBeTruthy();
    expect(sidebarLinks(container)).toEqual([
      'Overview', 'Meal Register', 'Bazar', 'Deposits', 'Fixed Costs', 'Staff Salary', 'Notices', 'Message Box', 'Reports', 'User Module',
    ]);

    fireEvent.click(screen.getByRole('link', { name: 'User Module' }));
    expect(screen.getByText('member page')).toBeTruthy();
    expect(sidebarLinks(container).at(-1)).toBe('Manager Module');
  });
});

describe('everyone else', () => {
  it('shows a plain member only the member menu, with no module entry', () => {
    const { container } = renderAt('/member/dashboard', sessionAs('MEMBER', ['MEMBER']));
    expect(sidebarLinks(container)).toEqual(['Overview', 'Meal Bookings', 'My Ledger', 'Deposits', 'Notices', 'Message Manager']);
  });

  it('leaves the Org Admin menu as it is', () => {
    const admin = sessionAs('ORG_ADMIN', ['ORG_ADMIN']);
    expect(navGroups('ORG_ADMIN', admin).map((group) => group.label)).toEqual(['Management', 'Billing', 'Communication', 'Reports']);
  });
});
