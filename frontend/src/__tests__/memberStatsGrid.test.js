// Members Management summary: its five cards stand in one even row of five, so no card is left
// alone on a second row. On a phone they go two a row, and the last card takes the whole last row.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path) => readFileSync(resolve(process.cwd(), path), 'utf8');
const css = source('src/index.css').replace(/\/\*[\s\S]*?\*\//g, '');
const ruleBody = (text, selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return (text.match(new RegExp(`(?:^|[{}])\\s*${escaped}\\s*\\{([^}]*)\\}`)) ?? [])[1] ?? '';
};

describe('the Members Management summary grid', () => {
  it('marks the summary row so it can have a grid of its own', () => {
    expect(source('src/pages/Members.jsx')).toContain('<div className="stats member-stats">');
  });

  it('lays the five cards out in one even row', () => {
    expect(ruleBody(css, '.stats.member-stats')).toMatch(/grid-template-columns:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/);
  });

  it('goes two a row on a phone, the last card spanning the last row', () => {
    const phone = (css.match(/@media \(max-width: 640px\) \{((?:[^{}]*\{[^}]*\})+)\s*\}/g) ?? []).join('\n');
    expect(ruleBody(phone, '.stats.member-stats'), 'two a row').toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(ruleBody(phone, '.stats.member-stats .stat:last-child'), 'last card spans').toMatch(/grid-column:\s*1\s*\/\s*-1/);
  });
});
