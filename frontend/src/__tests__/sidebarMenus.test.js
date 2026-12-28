// @vitest-environment jsdom
// The sidebar: every menu entry reads in Title Case (each word starts with a capital), for every
// role's menu. The Org Admin's Management group carries two more entries, Staff Management and
// Bazar Management, each with its own route behind the Org Admin module and a page of its own.
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import BazarManagement from '../pages/BazarManagement';
import MealManagement from '../pages/MealManagement';
import StaffManagement from '../pages/StaffManagement';

const source = (path) => readFileSync(resolve(process.cwd(), path), 'utf8');
const layout = () => source('src/components/Layout.jsx');
const entries = (text) => [...text.matchAll(/\{ to: '([^']+)', label: '([^']+)'/g)].map((m) => ({ to: m[1], label: m[2] }));

afterEach(cleanup);

describe('the sidebar menus', () => {
  it('writes every menu entry in Title Case', () => {
    const all = entries(layout());
    expect(all.length, 'the menus were read').toBeGreaterThan(20);
    for (const { label } of all) {
      const words = label.split(/[\s-]+/);
      expect(words.every((word) => /^[A-Z]/.test(word)), `"${label}" starts every word with a capital`).toBe(true);
    }
    const labels = all.map((entry) => entry.label);
    expect(labels, 'Canteen Setup moved to the account menu').not.toContain('Canteen Setup');
    expect(source('src/components/Ribbon.jsx'), 'the account menu opens Canteen Setup').toContain("navigate('/admin/setup')");
    expect(labels, 'the Monthly Sessions page is gone').not.toContain('Monthly Sessions');
    expect(labels).toContain('Role Delegation');
    expect(labels).toContain('Pop-Ups');
    expect(labels).toContain('Meal Register');
    expect(labels).toContain('My Ledger');
  });

  it('adds Staff, Bazar and Meal Management to the Org Admin Management group', () => {
    const text = layout();
    const management = text.slice(text.indexOf("label: 'Management'"), text.indexOf("label: 'Billing'"));
    expect(entries(management).map((entry) => entry.label), 'the Management group in order').toEqual([
      'Overview', 'Members Management', 'Role Delegation', 'Staff Management', 'Bazar Management', 'Meal Management',
    ]);
    expect(entries(management).slice(-3).map((entry) => entry.to)).toEqual(['/admin/staff', '/admin/bazar', '/admin/meals']);
  });

  it('gives the manager Staff Salary last in Daily Operations: the admin adds the staff, the manager pays them', () => {
    const text = layout();
    const daily = text.slice(text.indexOf("label: 'Daily Operations'"), text.indexOf("label: 'Communication'", text.indexOf("label: 'Daily Operations'")));
    expect(entries(daily).map((entry) => entry.label)).toEqual(['Overview', 'Meal Register', 'Bazar', 'Deposits', 'Fixed Costs', 'Staff Salary']);
    expect(entries(daily).at(-1).to).toBe('/manager/staff');
  });

  it('opens each new entry on its own page behind the Org Admin module', () => {
    const app = source('src/App.jsx');
    expect(app).toMatch(/import StaffManagement from '\.\/pages\/StaffManagement';/);
    expect(app).toMatch(/import BazarManagement from '\.\/pages\/BazarManagement';/);
    expect(app).toContain('<Route path="/admin/staff" element={<Module module="ORG_ADMIN"><StaffManagement /></Module>} />');
    expect(app).toContain('<Route path="/admin/bazar" element={<Module module="ORG_ADMIN"><BazarManagement /></Module>} />');
    expect(app).toContain('<Route path="/admin/meals" element={<Module module="ORG_ADMIN"><MealManagement /></Module>} />');
  });

  it('titles each new page after its menu entry', () => {
    render(h(MemoryRouter, null, h(StaffManagement)));
    expect(screen.getByRole('heading', { name: 'Staff Management summary' })).toBeTruthy();
    cleanup();
    render(h(MemoryRouter, null, h(BazarManagement)));
    expect(screen.getByRole('heading', { name: 'Bazar Management summary' })).toBeTruthy();
    cleanup();
    render(h(MemoryRouter, null, h(MealManagement)));
    expect(screen.getByRole('heading', { name: 'Meal Management summary' })).toBeTruthy();
  });
});
