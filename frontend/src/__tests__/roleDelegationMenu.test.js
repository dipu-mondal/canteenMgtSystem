// @vitest-environment jsdom
// Role delegation: a new entry in the Org Admin's sidebar, in the Management group straight under
// Members Management, with its own route behind the Org Admin module and a page of its own.
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import RoleDelegation from '../pages/RoleDelegation';

const source = (path) => readFileSync(resolve(process.cwd(), path), 'utf8');

afterEach(cleanup);

describe('the Role delegation menu', () => {
  it('sits in the Management group, straight under Members Management', () => {
    const layout = source('src/components/Layout.jsx');
    const members = "{ to: '/admin/members', label: 'Members Management'";
    const delegation = "{ to: '/admin/role-delegation', label: 'Role Delegation'";

    expect(layout, 'the sidebar carries the new entry').toContain(delegation);
    expect(layout.split(delegation), 'once only').toHaveLength(2);

    // the Org Admin's Management group: the new entry is the one right after Members Management
    const management = layout.slice(layout.indexOf("label: 'Management'"), layout.indexOf("label: 'Billing'"));
    const entries = [...management.matchAll(/\{ to: '([^']+)', label: '([^']+)'/g)].map((m) => m[2]);
    expect(entries, 'the Management group in order')
      .toEqual(['Overview', 'Members Management', 'Role Delegation', 'Staff Management', 'Bazar Management', 'Meal Management']);
    expect(management, 'under the members entry').toContain(members);
  });

  it('opens its own page behind the Org Admin module', () => {
    const app = source('src/App.jsx');
    expect(app, 'the page is imported').toMatch(/import RoleDelegation from '\.\/pages\/RoleDelegation';/);
    expect(app, 'the route is guarded by the Org Admin module').toContain(
      '<Route path="/admin/role-delegation" element={<Module module="ORG_ADMIN"><RoleDelegation /></Module>} />',
    );
  });

  it('titles its summary card Role delegation summary', () => {
    render(h(MemoryRouter, null, h(RoleDelegation)));
    expect(screen.getByRole('heading', { name: 'Role delegation summary' }), 'the summary card title')
      .toBeTruthy();
  });
});
