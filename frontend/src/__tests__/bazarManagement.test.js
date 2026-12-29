// @vitest-environment jsdom
// Bazar Management: the Org Admin keeps three lists for the canteen, the bazar items, the bazar
// categories and the measurement units. Each has an Add button on the page that opens an adder
// sheet (the name, and for an item its category; Save closes the sheet). The three Add buttons
// sit side by side. Under them three small pills pick which list the one table shows (Sl, name,
// an edit and a remove icon; the items are grouped under their category); the edit icon opens
// the same form, filled in, in a sheet of its own. Each field's icon opens its hint sheet. A wrong
// name takes a red mark of its own, like the date sheet: nothing is printed under the form.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import BazarManagement from '../pages/BazarManagement';

const SESSION = {
  user: { id: 1, name: 'Ruma Akter', role: 'ORG_ADMIN', canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/admin/bazar',
  subscription: null,
};

const answer = (body, status = 200) => Promise.resolve({
  ok: status < 400,
  status,
  text: () => Promise.resolve(JSON.stringify(body)),
});

let calls;
let lists;

function mockFetch(start) {
  calls = [];
  lists = start;
  let nextId = 100;
  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    calls.push({ path, method, body: options.body });
    if (path.endsWith('/auth/me')) return answer(SESSION);
    const list = path.match(/\/admin\/bazar-(items|units|categories)(?:\/(\d+))?$/);
    if (!list) return answer({});
    const [, kind, id] = list;
    if (method === 'GET') {
      const named = (entry) => (kind === 'items'
        ? { ...entry, category: lists.categories.find((category) => category.id === entry.category_id)?.name ?? null }
        : entry);
      return answer({ entries: [...lists[kind]].map(named).sort((a, b) => a.name.localeCompare(b.name)) });
    }
    if (method === 'POST') {
      const { name, bazar_category_id: categoryId } = JSON.parse(options.body);
      if (lists[kind].some((entry) => entry.name.toLowerCase() === name.toLowerCase())) {
        return answer({ message: 'This name is already on the list.', errors: { name: ['This name is already on the list.'] } }, 422);
      }
      const entry = kind === 'items' ? { id: nextId++, name, category_id: categoryId } : { id: nextId++, name };
      lists[kind] = [...lists[kind], entry];
      return answer({ entry }, 201);
    }
    if (method === 'PUT') {
      const { name, bazar_category_id: categoryId } = JSON.parse(options.body);
      if (lists[kind].some((entry) => entry.id !== Number(id) && entry.name.toLowerCase() === name.toLowerCase())) {
        return answer({ message: 'This name is already on the list.', errors: { name: ['This name is already on the list.'] } }, 422);
      }
      lists[kind] = lists[kind].map((entry) => (entry.id === Number(id) ? { ...entry, name, ...(kind === 'items' ? { category_id: categoryId } : {}) } : entry));
      return answer({ entry: lists[kind].find((entry) => entry.id === Number(id)) });
    }
    if (method === 'DELETE') {
      lists[kind] = lists[kind].filter((entry) => entry.id !== Number(id));
      return answer({ deleted: true });
    }
    return answer({});
  });
}

const FULL = () => ({
  items: [
    { id: 1, name: 'Rice', category_id: 22 },
    { id: 2, name: 'Eggs', category_id: 22 },
    { id: 3, name: 'Potato', category_id: 21 },
  ],
  units: [
    { id: 11, name: 'kg' },
    { id: 12, name: 'hali' },
  ],
  categories: [
    { id: 21, name: 'Vegetables' },
    { id: 22, name: 'Grocery' },
  ],
});

const EMPTY = () => ({ items: [], units: [], categories: [] });

async function open(start = FULL()) {
  mockFetch(start);
  const out = render(h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/bazar'] }, h(BazarManagement))));
  await waitFor(() => expect(calls.filter((call) => call.method === 'GET' && /bazar-(items|units|categories)$/.test(call.path))).toHaveLength(3));
  await new Promise((settle) => setTimeout(settle, 20));
  return out;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const stats = (container) => [...container.querySelectorAll('.stats .stat')]
  .map((card) => [card.querySelector('.stat-label').textContent, card.querySelector('strong').textContent]);
const TABS = { 'Bazar items': /^Bazar items/, 'Bazar categories': /^Categories/, 'Measurement units': /^Units/ };
/** Picks a list with its pill and gives back the one table's card, now showing that list. */
const tableOf = (container, heading) => {
  fireEvent.click(screen.getByRole('tab', { name: TABS[heading] }));
  return screen.getByRole('heading', { name: 'Bazar lists' }).closest('section');
};
const rowsOf = (section) => [...section.querySelectorAll('tbody tr')]
  .map((row) => [...row.querySelectorAll('td')].map((td) => td.textContent.trim()));
const headOf = (section) => [...section.querySelectorAll('thead th')].map((th) => th.textContent);
const posts = (kind) => calls.filter((call) => call.method === 'POST' && call.path.endsWith(`/admin/bazar-${kind}`));
const sheet = () => document.querySelector('.member-modal');
const field = (label) => within(sheet()).getByLabelText(label);
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));
/** Opens a list's adder sheet from its button on the page. */
const adder = (button) => {
  press(button);
  expect(sheet(), `${button} opens its adder sheet`).not.toBeNull();
  return sheet();
};
const save = (name) => fireEvent.click(within(sheet()).getByRole('button', { name }));

describe('the Bazar Management page', () => {
  it('sums up the three lists in five cards, one row', async () => {
    const { container } = await open();
    expect(screen.getByRole('heading', { name: 'Bazar Management summary' })).toBeTruthy();
    expect(container.querySelector('.stats').classList.contains('member-stats'), 'five a row').toBe(true);
    expect(stats(container)).toEqual([
      ['Bazar items', '3'],
      ['Categories', '2'],
      ['Units', '2'],
      ['Last item', 'Potato'],
      ['Last category', 'Grocery'],
    ]);
  });

  it('reads zero and dashes while the lists are empty', async () => {
    const { container } = await open(EMPTY());
    expect(stats(container)).toEqual([
      ['Bazar items', '0'],
      ['Categories', '0'],
      ['Units', '0'],
      ['Last item', '—'],
      ['Last category', '—'],
    ]);
    expect(rowsOf(tableOf(container, 'Bazar items'))).toEqual([['No bazar items yet.']]);
    expect(rowsOf(tableOf(container, 'Bazar categories'))).toEqual([['No bazar categories yet.']]);
    expect(rowsOf(tableOf(container, 'Measurement units'))).toEqual([['No measurement units yet.']]);
  });

  it('puts the three Add buttons side by side, and three pills over one table under them', async () => {
    const { container } = await open();
    const pairs = [...container.querySelectorAll('.bazar-pair')];
    expect(pairs, 'one row of add cards').toHaveLength(1);
    expect([...pairs[0].querySelectorAll(':scope > .card h2')].map((h2) => h2.textContent))
      .toEqual(['Add a bazar item', 'Add a category', 'Add a measurement unit']);
    expect([...pairs[0].querySelectorAll('button')].map((button) => button.textContent))
      .toEqual(['Add Item', 'Add Category', 'Add Unit']);
    expect(pairs[0].querySelectorAll('input, select'), 'no fields on the page: they are in the sheets').toHaveLength(0);
    expect(sheet(), 'no sheet until a button is pressed').toBeNull();

    const box = screen.getByRole('heading', { name: 'Bazar lists' }).closest('section');
    const tabs = within(box).getAllByRole('tab');
    expect(tabs.map((tab) => tab.querySelector('.pill-switch-label').textContent)).toEqual(['Bazar items', 'Categories', 'Units']);
    expect(tabs.map((tab) => tab.querySelector('.pill-switch-count').textContent), 'each pill carries its count').toEqual(['3', '2', '2']);
    expect(tabs.map((tab) => tab.getAttribute('aria-selected')), 'the items first').toEqual(['true', 'false', 'false']);
    expect(container.querySelectorAll('table'), 'one table on the page').toHaveLength(1);
    fireEvent.click(tabs[2]);
    expect(within(box).getAllByRole('tab').map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true']);
    expect(rowsOf(box)).toEqual([['1', 'hali', ''], ['2', 'kg', '']]);
    expect(container.querySelectorAll('table'), 'still one table').toHaveLength(1);

    const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');
    expect(css).toMatch(/\.bazar-pair\s*\{[^}]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
  });

  it('opens each adder as a small sheet with its own fields, and the cross closes it', async () => {
    await open();
    const sheets = [
      ['Add Item', 'Add a bazar item', ['Item name', 'Item category'], 'Save item'],
      ['Add Category', 'Add a category', ['Category name'], 'Save category'],
      ['Add Unit', 'Add a measurement unit', ['Unit name'], 'Save unit'],
    ];
    for (const [button, title, labels, saveLabel] of sheets) {
      const open = adder(button);
      expect(open.querySelector('.member-modal-card').classList.contains('member-modal-wide'), 'the small sheet').toBe(false);
      expect(within(open).getByRole('heading', { name: title })).toBeTruthy();
      expect([...open.querySelectorAll('input, select')].map((input) => input.getAttribute('aria-label'))).toEqual(labels);
      expect(within(open).getByRole('button', { name: saveLabel })).toBeTruthy();
      fireEvent.click(open.querySelector('.member-modal-close'));
      expect(sheet(), 'the cross closes the sheet').toBeNull();
    }
  });

  it('opens each field hint from its icon in the sheet, and the hint closes alone', async () => {
    await open();
    const hints = [
      ['Add Item', ['HINT FOR ITEM NAME help', 'HINT FOR ITEM CATEGORY help']],
      ['Add Category', ['HINT FOR CATEGORY NAME help']],
      ['Add Unit', ['HINT FOR UNIT NAME help']],
    ];
    for (const [button, labels] of hints) {
      const open = adder(button);
      const icons = [...open.querySelectorAll('.field-icon')];
      expect(icons.map((icon) => icon.getAttribute('aria-label'))).toEqual(labels);
      for (const icon of icons) {
        expect(icon.getAttribute('role')).toBe('button');
        fireEvent.click(icon);
        const hint = document.querySelector('.auth-overlay');
        const title = icon.getAttribute('aria-label').replace(/ help$/, '');
        expect(within(hint).getByRole('heading', { name: title })).toBeTruthy();
        expect(hint.querySelectorAll('li').length).toBeGreaterThan(0);
        fireEvent.click(hint.querySelector('.auth-overlay-close'));
        expect(document.querySelector('.auth-overlay')).toBeNull();
        expect(sheet(), 'the adder stays up behind the hint').not.toBeNull();
      }
      fireEvent.keyDown(icons[0], { key: 'Enter' });
      expect(document.querySelector('.auth-overlay'), 'the keyboard opens a hint too').not.toBeNull();
      fireEvent.click(document.querySelector('.auth-overlay .auth-overlay-close'));
      fireEvent.click(open.querySelector('.member-modal-close'));
    }
  });

  it('spreads the one table across its card and scrolls it inside, never the page', async () => {
    const { container } = await open();
    expect(container.querySelector('.bazar-tables'), 'the tables row is marked').not.toBeNull();
    const wraps = [...container.querySelector('.bazar-tables').querySelectorAll('.table-wrap')];
    expect(wraps, 'and holds the one table').toHaveLength(1);
    expect(wraps[0].classList.contains('table-scroll'), 'the table scrolls in its own box').toBe(true);
    expect(wraps[0].classList.contains('bazar-table'), 'with the bazar table sizing').toBe(true);

    const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');
    const rule = (selector) => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return css.match(new RegExp(`(?:^|[{}])\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm'))?.[1] ?? '';
    };
    // no guessed height: the window is the page's height, the tables row takes the room the cards
    // above it leave, and each table scrolls inside its card, so the window itself stays still
    expect(rule('.bazar-table'), 'no fixed height guess on the table').not.toMatch(/max-height/);
    expect(rule('.app-light:has(.bazar-tables)')).toMatch(/height:\s*100vh/);
    expect(rule('.content:has(> .bazar-tables)')).toMatch(/flex-direction:\s*column/);
    expect(rule('.content:has(> .bazar-tables)')).toMatch(/overflow:\s*hidden/);
    expect(rule('.content > .bazar-tables')).toMatch(/flex:\s*1/);
    expect(rule('.content > .bazar-tables')).toMatch(/min-height:\s*0/);
    expect(rule('.bazar-tables > .card')).toMatch(/flex-direction:\s*column/);
    expect(rule('.bazar-tables .bazar-table')).toMatch(/flex:\s*1/);
    expect(rule('.bazar-tables .bazar-table')).toMatch(/max-height:\s*none/);
    expect(rule('.bazar-table')).toMatch(/overflow-y:\s*auto/);
    // the columns run edge to edge: a narrow Sl, the name taking the room, the Action on the far side
    expect(rule('.bazar-table table')).toMatch(/table-layout:\s*fixed/);
    expect(rule('.bazar-table th:first-child, .bazar-table td:first-child')).toMatch(/width:\s*\d+px/);
    expect(rule('.bazar-table th:last-child, .bazar-table td:last-child')).toMatch(/text-align:\s*right/);
  });

  it('lists each list by name, under the same three columns, with an edit and a remove icon', async () => {
    const { container } = await open();
    const items = tableOf(container, 'Bazar items');
    expect(headOf(items)).toEqual(['Sl', 'Name', 'Action']);
    // the items sit under their category, the categories by name, the items by name in each
    expect(rowsOf(items)).toEqual([['Grocery'], ['1', 'Eggs', ''], ['2', 'Rice', ''], ['Vegetables'], ['3', 'Potato', '']]);
    expect(within(items).getByRole('button', { name: 'Edit Rice' })).toBeTruthy();
    expect(within(items).getByRole('button', { name: 'Remove Rice' })).toBeTruthy();
    const units = tableOf(container, 'Measurement units');
    expect(headOf(units)).toEqual(['Sl', 'Name', 'Action']);
    expect(rowsOf(units)).toEqual([['1', 'hali', ''], ['2', 'kg', '']]);
    expect(within(units).getByRole('button', { name: 'Edit kg' })).toBeTruthy();
    expect(within(units).getByRole('button', { name: 'Remove kg' })).toBeTruthy();
    const categories = tableOf(container, 'Bazar categories');
    expect(headOf(categories)).toEqual(['Sl', 'Name', 'Action']);
    expect(rowsOf(categories)).toEqual([['1', 'Grocery', ''], ['2', 'Vegetables', '']]);
    expect(within(categories).getByRole('button', { name: 'Edit Grocery' })).toBeTruthy();
    expect(within(categories).getByRole('button', { name: 'Remove Grocery' })).toBeTruthy();
  });

  it('edits an item in a sheet of its own: its name and category filled in, saved with a PUT', async () => {
    const { container } = await open();
    press('Edit Rice');
    expect(within(sheet()).getByRole('heading', { name: 'Edit the bazar item' })).toBeTruthy();
    expect(field('Item name').value).toBe('Rice');
    expect(field('Item category').value).toBe('22');
    fireEvent.change(field('Item name'), { target: { value: 'eggs' } });
    save('Save changes');
    expect(field('Item name').getAttribute('aria-invalid'), 'a name already on the list').toBe('true');
    fireEvent.change(field('Item name'), { target: { value: ' rice ' } });
    fireEvent.change(field('Item category'), { target: { value: '21' } });
    save('Save changes');
    await waitFor(() => expect(sheet(), 'the sheet closes on success').toBeNull());
    const put = calls.filter((call) => call.method === 'PUT');
    expect(put.map((call) => call.path.replace(/^.*\/api/, ''))).toEqual(['/admin/bazar-items/1']);
    expect(JSON.parse(put[0].body)).toEqual({ name: 'rice', bazar_category_id: 21 });
    await waitFor(() => expect(rowsOf(tableOf(container, 'Bazar items')).slice(-3)).toEqual([['Vegetables'], ['2', 'Potato', ''], ['3', 'rice', '']]));
    expect(posts('items'), 'an edit adds nothing').toHaveLength(0);
  });

  it('edits a unit or a category by its name alone', async () => {
    const { container } = await open();
    tableOf(container, 'Measurement units');
    press('Edit kg');
    expect(within(sheet()).getByRole('heading', { name: 'Edit the unit' })).toBeTruthy();
    expect([...sheet().querySelectorAll('input, select')].map((input) => input.getAttribute('aria-label'))).toEqual(['Unit name']);
    fireEvent.change(field('Unit name'), { target: { value: 'kilogram' } });
    save('Save changes');
    await waitFor(() => expect(rowsOf(tableOf(container, 'Measurement units')).map((row) => row[1])).toEqual(['hali', 'kilogram']));
    tableOf(container, 'Bazar categories');
    press('Edit Grocery');
    expect(field('Category name').value).toBe('Grocery');
    fireEvent.change(field('Category name'), { target: { value: 'Dry goods' } });
    save('Save changes');
    await waitFor(() => expect(rowsOf(tableOf(container, 'Bazar categories')).map((row) => row[1])).toEqual(['Dry goods', 'Vegetables']));
    expect(calls.filter((call) => call.method === 'PUT').map((call) => JSON.parse(call.body))).toEqual([{ name: 'kilogram' }, { name: 'Dry goods' }]);
  });

  it('saves an item from its name and its category, then closes the sheet', async () => {
    const { container } = await open();
    adder('Add Item');
    fireEvent.change(field('Item name'), { target: { value: '  Green chilli ' } });
    fireEvent.change(field('Item category'), { target: { value: '21' } });
    save('Save item');
    await waitFor(() => expect(rowsOf(tableOf(container, 'Bazar items')).map((row) => row[1])).toContain('Green chilli'));
    expect(JSON.parse(posts('items')[0].body)).toEqual({ name: 'Green chilli', bazar_category_id: 21 });
    expect(sheet(), 'the sheet closes on success').toBeNull();
    expect(rowsOf(tableOf(container, 'Bazar items')).slice(-3)).toEqual([['Vegetables'], ['3', 'Green chilli', ''], ['4', 'Potato', '']]);
    expect(posts('units'), 'the unit list is left alone').toHaveLength(0);

    // the next item sheet opens on a blank name, the category still picked
    adder('Add Item');
    expect(field('Item name').value).toBe('');
    expect(field('Item category').value, 'the category stays picked for the next item').toBe('21');
  });

  it('picks the item category from the category list, by name', async () => {
    await open();
    adder('Add Item');
    const picker = field('Item category');
    expect(picker.tagName).toBe('SELECT');
    expect([...picker.options].map((option) => option.textContent)).toEqual(['Pick a category', 'Grocery', 'Vegetables']);
    expect(picker.value).toBe('');
  });

  it('marks the category picker, and sends nothing, when an item has no category', async () => {
    await open();
    adder('Add Item');
    fireEvent.change(field('Item name'), { target: { value: 'Onion' } });
    save('Save item');
    expect(field('Item category').getAttribute('aria-invalid')).toBe('true');
    expect(field('Item name').getAttribute('aria-invalid'), 'the name is fine').toBe('false');
    expect(posts('items')).toHaveLength(0);
    expect(sheet(), 'the sheet stays up').not.toBeNull();
    fireEvent.change(field('Item category'), { target: { value: '22' } });
    expect(field('Item category').getAttribute('aria-invalid'), 'picking lifts the mark').toBe('false');
  });

  it('saves a unit from its name alone, then closes the sheet', async () => {
    const { container } = await open();
    adder('Add Unit');
    fireEvent.change(field('Unit name'), { target: { value: 'litre' } });
    save('Save unit');
    await waitFor(() => expect(rowsOf(tableOf(container, 'Measurement units')).map((row) => row[1])).toContain('litre'));
    expect(JSON.parse(posts('units')[0].body)).toEqual({ name: 'litre' });
    expect(sheet()).toBeNull();
  });

  it('saves a category from its name alone, then closes the sheet', async () => {
    const { container } = await open();
    adder('Add Category');
    fireEvent.change(field('Category name'), { target: { value: ' Spices ' } });
    save('Save category');
    await waitFor(() => expect(rowsOf(tableOf(container, 'Bazar categories')).map((row) => row[1])).toContain('Spices'));
    expect(JSON.parse(posts('categories')[0].body)).toEqual({ name: 'Spices' });
    expect(sheet()).toBeNull();
    expect([posts('items'), posts('units')].map((sent) => sent.length), 'the other lists are left alone').toEqual([0, 0]);
  });

  it('marks a blank name or one already on its list, in each sheet, and sends nothing', async () => {
    await open();
    const cases = [
      ['Add Item', 'Item name', 'Save item', 'rice'],
      ['Add Category', 'Category name', 'Save category', 'grocery'],
      ['Add Unit', 'Unit name', 'Save unit', 'KG'],
    ];
    for (const [button, label, saveLabel, taken] of cases) {
      adder(button);
      const mark = () => field(label).getAttribute('aria-invalid');
      expect(mark(), `${label}: nothing is marked before a try`).toBe('false');
      save(saveLabel);
      expect(mark(), `${label}: a blank name`).toBe('true');
      fireEvent.change(field(label), { target: { value: 'r' } });
      expect(mark(), `${label}: typing lifts the mark`).toBe('false');
      fireEvent.change(field(label), { target: { value: taken } });
      save(saveLabel);
      expect(mark(), `${label}: a name already on its list`).toBe('true');
      expect(sheet().querySelector('[role="alert"]'), 'no message line').toBeNull();
      fireEvent.click(sheet().querySelector('.member-modal-close'));
    }
    expect([posts('items'), posts('units'), posts('categories')].map((sent) => sent.length), 'nothing was sent').toEqual([0, 0, 0]);
  });

  it('opens a sheet clean: no mark and no name left from the last try', async () => {
    await open();
    adder('Add Unit');
    fireEvent.change(field('Unit name'), { target: { value: 'kg' } });
    save('Save unit');
    expect(field('Unit name').getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(sheet().querySelector('.member-modal-close'));
    adder('Add Unit');
    expect(field('Unit name').value).toBe('');
    expect(field('Unit name').getAttribute('aria-invalid')).toBe('false');
  });

  it('marks the name, and keeps the sheet up, when the server refuses it', async () => {
    await open(EMPTY());
    // another admin added it meanwhile: the page only learns from the server's answer
    lists.units = [{ id: 9, name: 'dozen' }];
    adder('Add Unit');
    fireEvent.change(field('Unit name'), { target: { value: 'dozen' } });
    save('Save unit');
    await waitFor(() => expect(field('Unit name').getAttribute('aria-invalid')).toBe('true'));
    expect(sheet()).not.toBeNull();
  });

  it('removes an item or a unit at once from its row icon', async () => {
    const { container } = await open();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Eggs' }));
    await waitFor(() => expect(rowsOf(tableOf(container, 'Bazar items')).map((row) => row[1])).not.toContain('Eggs'));
    tableOf(container, 'Measurement units');
    fireEvent.click(screen.getByRole('button', { name: 'Remove hali' }));
    await waitFor(() => expect(rowsOf(tableOf(container, 'Measurement units')).map((row) => row[1])).not.toContain('hali'));
    tableOf(container, 'Bazar categories');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Grocery' }));
    await waitFor(() => expect(rowsOf(tableOf(container, 'Bazar categories')).map((row) => row[1])).not.toContain('Grocery'));
    // its items stay, now without a category
    await waitFor(() => expect(rowsOf(tableOf(container, 'Bazar items')).slice(-2)).toEqual([['No category'], ['2', 'Rice', '']]));
    expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.path.replace(/^.*\/api/, '')))
      .toEqual(['/admin/bazar-items/2', '/admin/bazar-units/12', '/admin/bazar-categories/22']);
  });

  it('paints a marked name or category like a wrong login field', () => {
    const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');
    const rule = css.match(/\.bazar-name-form \.field input\[aria-invalid='true'\],\s*\.bazar-name-form \.field select\[aria-invalid='true'\]\s*\{([^}]*)\}/);
    expect(rule, 'a rule for a marked bazar name or category').not.toBeNull();
    expect(rule[1]).toContain('border-color: var(--auth-error)');
    expect(rule[1]).toContain('--field-plate: #fdf4f4');
  });
});
