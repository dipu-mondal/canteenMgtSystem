// @vitest-environment jsdom
// Only the Org Admin changes the canteen logo. A Manager or a Member sees the logo in the sidebar
// with neither the camera that uploads a new one nor the info icon that explains the rules.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import SidebarBrand from '../components/SidebarBrand';

function renderAs(role) {
  window.localStorage.setItem('canteen.token', 'token');
  globalThis.fetch = vi.fn(() => Promise.resolve({
    ok: true,
    status: 200,
    text: () => Promise.resolve(JSON.stringify({
      user: { id: 1, name: 'Someone', role, canteen_name: 'Rupa canteen', canteen_initial: 'R' },
      profile_completed: true,
      allowed_modules: [role],
      setup_completed: true,
      subscription: null,
    })),
  }));
  return render(h(AuthProvider, null, h(MemoryRouter, null, h(SidebarBrand, { logo: null, initial: 'R', name: 'Rupa canteen' }))));
}

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the sidebar logo', () => {
  it('lets the Org Admin change it', async () => {
    const { container } = renderAs('ORG_ADMIN');
    expect(await screen.findByRole('button', { name: 'Change canteen logo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Logo rules' })).toBeTruthy();
    expect(container.querySelector('.tenant-file')).not.toBeNull();
  });

  for (const role of ['MANAGER', 'MEMBER']) {
    it(`shows a ${role} the logo alone, with no way to change it`, async () => {
      const { container } = renderAs(role);
      await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
      // let the session settle before reading
      await screen.findByRole('img', { name: 'Rupa canteen logo' });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(screen.queryByRole('button', { name: 'Change canteen logo' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Logo rules' })).toBeNull();
      expect(container.querySelector('.tenant-file'), 'no file box to pick a logo with').toBeNull();
    });
  }
});
