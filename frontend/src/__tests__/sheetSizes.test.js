// Two sheet sizes and no others: inside the app every overlay card is small (350px) or big
// (500px), exactly. The sizes live as --sheet-small and --sheet-big, set for the app shell in
// sheetSizes.css, and each card pins its width, its min-width and its max-width to the same one,
// so a sheet never grows past its size and never shrinks under it. The sign-in and sign-up pages
// are locked and outside the shell, so they keep index.css's own pair.
// Small: the pending, result, info and hint sheets, Change manager, the sponsored pop-up.
// Big: the Add member, Edit member and View member sheets.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path) => readFileSync(resolve(process.cwd(), path), 'utf8');
const css = source('src/index.css').replace(/\/\*[\s\S]*?\*\//g, '');

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selectors: match[1].split(',').map((sel) => sel.trim().replace(/\s+/g, ' ')),
  body: match[2],
}));

const ruleOf = (selector) => rules.find((rule) => rule.selectors.length === 1 && rule.selectors[0] === selector)?.body ?? '';
const valueOf = (body, property) =>
  (body.match(new RegExp(`(?:^|;|\\s)${property}:\\s*([^;]+)`)) ?? [])[1]?.trim() ?? null;

const SMALL = ['.auth-overlay-card', '.overlay-card', '.member-modal-card'];
const BIG = ['.member-modal-card.member-modal-wide'];
const SIZES = { small: 'var(--sheet-small)', big: 'var(--sheet-big)' };

describe('the two sheet sizes', () => {
  it('are small 350px and big 500px inside the app', () => {
    const shell = source('src/components/sheetSizes.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const body = (shell.match(/\.app-light\s*\{([^}]*)\}/) ?? [])[1] ?? '';
    expect(valueOf(body, '--sheet-small'), 'the small sheet').toBe('350px');
    expect(valueOf(body, '--sheet-big'), 'the big sheet').toBe('500px');
    expect(source('src/components/Layout.jsx'), 'the shell loads them').toContain("import './sheetSizes.css';");
  });

  it('leave the locked sign-in and sign-up pages on index.css\'s own pair', () => {
    const root = ruleOf(':root');
    expect(valueOf(root, '--sheet-small')).toBe('300px');
    expect(valueOf(root, '--sheet-big')).toBe('600px');
  });

  it.each([
    ...SMALL.map((selector) => [selector, 'small']),
    ...BIG.map((selector) => [selector, 'big']),
  ])('%s is exactly the %s size: not wider, not narrower', (selector, size) => {
    const body = ruleOf(selector);
    expect(body, `${selector} has a rule of its own`).not.toBe('');
    for (const property of ['width', 'min-width', 'max-width']) {
      expect(valueOf(body, property), `${selector} ${property}`).toBe(SIZES[size]);
    }
  });

  it('no other rule changes the width of a sheet card', () => {
    const cards = /(overlay-card|modal-card|modal-wide)/;
    const sized = rules.filter((rule) => rule.selectors.some((sel) => cards.test(sel) && !/\s/.test(sel.replace(/\.member-modal-card\.member-modal-wide/, 'X')))
      && /(?:^|;|\s)(min-|max-)?width:/.test(rule.body));
    const owners = sized.flatMap((rule) => rule.selectors);
    expect(owners.sort(), 'only the four card rules size a sheet').toEqual([...SMALL, ...BIG].sort());
  });

  it('opens the add, edit and view sheets big', () => {
    const members = source('src/pages/Members.jsx');
    const card = (label) => {
      const at = members.indexOf(`aria-label="${label}"`);
      return members.slice(at, at + 200).match(/className="(member-modal-card[^"]*)"/)?.[1];
    };
    expect(card('Add new member'), 'add sheet').toBe('member-modal-card member-modal-wide');
    expect(card('Edit member'), 'edit sheet').toBe('member-modal-card member-modal-wide');
    expect(card('View member'), 'view sheet: two columns of facts need the room').toBe('member-modal-card member-modal-wide');
  });
});
