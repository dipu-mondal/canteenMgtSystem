// Two sheet sizes and no others: every overlay card is small (300px) or big (600px), exactly. The
// sizes live once, as --sheet-small and --sheet-big, and each card pins its width, its min-width
// and its max-width to the same one, so a sheet never grows past its size and never shrinks under it.
// Small: the pending, result, info and hint sheets, Change manager, the sponsored pop-up, View member.
// Big: the Add member and Edit member sheets.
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
  it('are set once: small is 300px and big is 600px', () => {
    const root = ruleOf(':root');
    expect(valueOf(root, '--sheet-small'), 'the small sheet').toBe('300px');
    expect(valueOf(root, '--sheet-big'), 'the big sheet').toBe('600px');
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

  it('opens the add and edit sheets big and the view sheet small', () => {
    const members = source('src/pages/Members.jsx');
    const card = (label) => {
      const at = members.indexOf(`aria-label="${label}"`);
      return members.slice(at, at + 200).match(/className="(member-modal-card[^"]*)"/)?.[1];
    };
    expect(card('Add new member'), 'add sheet').toBe('member-modal-card member-modal-wide');
    expect(card('Edit member'), 'edit sheet').toBe('member-modal-card member-modal-wide');
    expect(card('View member'), 'view sheet').toBe('member-modal-card');
  });
});
