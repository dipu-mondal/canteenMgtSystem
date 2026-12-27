// One type size for every table: the head and body cells of the shared roster table (.table-wrap)
// and of the notices table set 14px on a 1.4 line height, and whatever sits in a cell (a badge, a
// row icon, a button, a field) takes the cell's size and line height instead of its own. Every
// table on every page is drawn inside one of those two, so none falls back to the browser's sizes.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path) => readFileSync(resolve(process.cwd(), path), 'utf8');
const css = source('src/index.css').replace(/\/\*[\s\S]*?\*\//g, '');

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selectors: match[1].split(',').map((sel) => sel.trim().replace(/\s+/g, ' ')),
  body: match[2],
}));
const valueOf = (body, property) =>
  (body.match(new RegExp(`(?:^|;|\\s)${property}:\\s*([^;]+)`)) ?? [])[1]?.trim() ?? null;

/** Every value one selector gets for a property, from every rule that names it. */
const declared = (selector, property) => rules
  .filter((rule) => rule.selectors.includes(selector))
  .map((rule) => valueOf(rule.body, property))
  .filter((value) => value !== null);

const CELLS = ['.table-wrap th', '.table-wrap td', '.notices-table th', '.notices-table td'];
const TABLES = /\.(table-wrap|notices-table)\b/;

describe('the type of every table', () => {
  it.each(CELLS)('%s is 14px on a 1.4 line height', (selector) => {
    expect(declared(selector, 'font-size'), `${selector} font-size`).toEqual(['14px']);
    expect(declared(selector, 'line-height'), `${selector} line-height`).toEqual(['1.4']);
  });

  it('lets nothing inside a table cell pick a size or a line height of its own', () => {
    const inside = rules.filter((rule) => rule.selectors.some((sel) => TABLES.test(sel) && !CELLS.includes(sel)));
    for (const rule of inside) {
      for (const property of ['font-size', 'line-height']) {
        const value = valueOf(rule.body, property);
        if (value !== null) {
          expect(value, `${rule.selectors.join(', ')} ${property}`).toBe('inherit');
        }
      }
    }
    // what a cell may hold takes the cell's own type: the controls by an inherit rule, the row
    // icons and badges by declaring no size of their own
    const controls = rules.find((rule) => rule.selectors.includes('.table-wrap td button'));
    expect(controls, 'controls in a cell inherit the cell type').toBeTruthy();
    expect(valueOf(controls.body, 'font-size')).toBe('inherit');
    expect(valueOf(controls.body, 'line-height')).toBe('inherit');
    for (const selector of ['.row-icon', '.badge', '.role-manager']) {
      expect(declared(selector, 'font-size'), `${selector} keeps the cell size`).toEqual([]);
    }
  });

  // a status badge or the manager's role in a cell is drawn like the text beside it: the cell's
  // weight, no capitals, no letter spacing; its colour alone tells it apart
  it.each(['.table-wrap td .badge', '.notices-table td .badge'])(
    '%s takes the cell weight and case, not bold capitals',
    (selector) => {
      expect(declared(selector, 'font-weight'), `${selector} font-weight`).toEqual(['inherit']);
      expect(declared(selector, 'text-transform'), `${selector} text-transform`).toEqual(['none']);
      expect(declared(selector, 'letter-spacing'), `${selector} letter-spacing`).toEqual(['normal']);
    },
  );

  // the manager's role in a roster: the cell's case, no letter spacing, but bold and in colour
  it('keeps the manager role told apart by its colour and bold weight', () => {
    expect(declared('.table-wrap td.role-manager', 'color')).toEqual(['var(--auth-accent-deep)']);
    expect(declared('.table-wrap td.role-manager', 'font-weight')).toEqual(['700']);
    expect(declared('.table-wrap td.role-manager', 'text-transform')).toEqual(['none']);
    expect(declared('.table-wrap td.role-manager', 'letter-spacing')).toEqual(['normal']);
  });

  it('draws every table on every page inside one of the two table styles', () => {
    const files = [
      ...readdirSync(resolve(process.cwd(), 'src/pages')).map((name) => `src/pages/${name}`),
      ...readdirSync(resolve(process.cwd(), 'src/components')).map((name) => `src/components/${name}`),
    ].filter((path) => path.endsWith('.jsx'));

    for (const path of files) {
      const text = source(path);
      for (const match of text.matchAll(/<table\b/g)) {
        const before = text.slice(Math.max(0, match.index - 200), match.index);
        expect(/className="(table-wrap|notices-table)[^"]*"/.test(before) || /className=\{className \? `table-wrap/.test(before),
          `${path}: a <table> outside .table-wrap or .notices-table`).toBe(true);
      }
    }
  });
});
