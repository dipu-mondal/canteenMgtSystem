// @vitest-environment jsdom
// Every data table carries its own search bar, on the right of the row over it (a page's tools,
// such as the pills that pick a list, sit on the left of that row). Typing hides the rows that do
// not hold every word, a group heading shows while a row of its group does (and a row answers to
// its group's name), a line says so when nothing matches, and the cross clears the search.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { Card, Table } from '../components/ui';

afterEach(cleanup);

const row = (cells, key) => h('tr', { key }, cells.map((cell, index) => h('td', { key: index }, cell)));
const group = (name) => h('tr', { key: `g-${name}`, className: 'bazar-group' }, h('td', { colSpan: 2 }, name));
const shown = (container) => [...container.querySelectorAll('tbody tr')].filter((tr) => !tr.hidden).map((tr) => tr.textContent);
const type = (value) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } });

describe('the table search bar', () => {
  it('sits over every table, named for it, and hides the rows that do not match', () => {
    const { container } = render(h(Table, { head: ['Name', 'Phone'], search: 'Search members' }, [
      row(['Karim Mia', '01711'], 1), row(['Nadia Islam', '01822'], 2), row(['Karim Uddin', '01933'], 3),
    ]));
    const box = screen.getByRole('searchbox', { name: 'Search members' });
    expect(box.getAttribute('placeholder')).toBe('Search members');
    expect(container.querySelector('.table-tools .table-search'), 'in the row over the table').not.toBeNull();
    type('karim');
    expect(shown(container)).toEqual(['Karim Mia01711', 'Karim Uddin01933']);
    type('karim 019');
    expect(shown(container), 'every word must match').toEqual(['Karim Uddin01933']);
    fireEvent.click(screen.getByRole('button', { name: 'Clear the search' }));
    expect(shown(container)).toHaveLength(3);
    expect(box.value).toBe('');
  });

  it('says so when nothing matches', () => {
    const { container } = render(h(Table, { head: ['Name', 'Phone'] }, [row(['Karim Mia', '01711'], 1)]));
    expect(screen.getByRole('searchbox', { name: 'Search this table' })).toBeTruthy();
    type('zzz');
    expect(shown(container)).toEqual([]);
    expect(container.querySelector('.table-nomatch').textContent).toBe('Nothing matches “zzz”.');
    type('');
    expect(container.querySelector('.table-nomatch')).toBeNull();
  });

  it('keeps a group heading while a row of its group shows, and matches a row by its group', () => {
    const { container } = render(h(Table, { head: ['Sl', 'Name'] }, [
      group('Grocery'), row(['1', 'Rice'], 1), row(['2', 'Eggs'], 2), group('Vegetables'), row(['3', 'Potato'], 3),
    ]));
    type('rice');
    expect(shown(container)).toEqual(['Grocery', '1Rice']);
    type('vegetables');
    expect(shown(container), 'the group name finds its rows').toEqual(['Vegetables', '3Potato']);
  });

  it('puts the page tools on the left of the search, and can be left off', () => {
    const { container, unmount } = render(h(Table, { head: ['Name'], tools: h('div', { className: 'pill-switch' }, 'pills') }, [row(['A'], 1)]));
    const tools = container.querySelector('.table-tools');
    expect([...tools.children].map((child) => child.className)).toEqual(['pill-switch', 'table-search']);
    unmount();
    render(h(Table, { head: ['Name'], search: false }, [row(['A'], 1)]));
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('sits at the right end of the container right above the table: the card head when nothing else is there', () => {
    const { container } = render(h(Card, { title: 'Added members' },
      h(Table, { head: ['Name'], search: 'Search members' }, [row(['A'], 1)])));
    const head = container.querySelector('.card-head');
    expect(head.lastElementChild.className).toBe('card-head-search');
    expect(head.querySelector('.card-head-search input[type="search"]').getAttribute('aria-label')).toBe('Search members');
    expect(container.querySelector('.table-tools'), 'no extra row over the table').toBeNull();
    type('zzz');
    expect(shown(container), 'the bar in the head still searches its table').toEqual([]);
  });

  it('with pills over the table, the search joins the pills\' row at its right end, not the card head', () => {
    const { container } = render(h(Card, { title: 'Bazar lists' },
      h(Table, { head: ['Name'], search: 'Search items', tools: h('div', { className: 'pill-switch' }, 'pills') }, [row(['A'], 1)])));
    expect(container.querySelector('.card-head-search').children, 'the head keeps no search').toHaveLength(0);
    const tools = container.querySelector('.table-tools');
    expect([...tools.children].map((child) => child.className)).toEqual(['pill-switch', 'table-search']);
    expect(tools.nextElementSibling.classList.contains('table-wrap'), 'the row sits right above the table').toBe(true);
  });

  it('marks focus with the border alone, never a glow', () => {
    const css = readFileSync(resolve(__dirname, '../components/tableSearch.css'), 'utf8');
    const focus = css.match(/\.table-search input\[type='search'\]:focus,\s*\.table-search input\[type='search'\]:focus-visible\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(focus).toMatch(/border-color:\s*var\(--auth-accent\)/);
    expect(focus).toMatch(/box-shadow:\s*none/);
    expect(focus).toMatch(/outline:\s*none/);
    expect(css, 'no shadow anywhere on the search bar').not.toMatch(/box-shadow:\s*0 /);
  });

  it('lays the tools left and the search right, in a stylesheet of its own', () => {
    const css = readFileSync(resolve(__dirname, '../components/tableSearch.css'), 'utf8');
    expect(css).toMatch(/\.table-tools\s*\{[^}]*justify-content:\s*flex-end/);
    expect(css).toMatch(/\.table-tools > \.pill-switch\s*\{[^}]*margin:\s*0 auto 0 0/);
    expect(css).toMatch(/\.table-wrap tr\[hidden\]\s*\{\s*display:\s*none/);
  });
});
