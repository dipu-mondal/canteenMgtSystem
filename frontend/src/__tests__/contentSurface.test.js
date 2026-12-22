// @vitest-environment jsdom
// Two rules about the signed-in shell, checked against the whole stylesheet:
//   * the content column wears the same whitish tone as the sidebar column beside it
//   * nothing that sits inside that column paints a background of its own — the one tone shows
//     through, and an element is told apart by its hairline and its border, never by a fill
// Plus the tenant's mark: the tinted circle is drawn only while there is no logo, so an uploaded
// logo is never placed on top of a background it did not ask for.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import TenantMark from '../components/TenantMark';

afterEach(cleanup);

const cssPath = ['src/index.css', 'frontend/src/index.css']
  .map((path) => resolve(process.cwd(), path))
  .find(existsSync);
const css = readFileSync(cssPath, 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');

/** Every rule in the sheet, as { selector, body } pairs; inner rules of @media blocks included. */
function rules() {
  const found = [];
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const part of selector.split(',')) {
      found.push({ selector: part.trim().replace(/\s+/g, ' '), body });
    }
  }
  return found;
}

/** The parsed rules, for callers that ask several questions about the same sheet. */
const ALL = rules();

function bodiesOf(selector) {
  return ALL.filter((rule) => rule.selector === selector).map((rule) => rule.body);
}

/** The value of one declaration in a rule's block, '' when the rule does not declare it. */
function declared(body, property) {
  return new RegExp(`(?<![\\w-])${property}:\\s*([^;]+);`).exec(body)?.[1]?.trim() ?? '';
}

/** The one declaration a selector carries for a property, across all its rules. */
function valueOf(selector, property) {
  const values = bodiesOf(selector).map((body) => declared(body, property));
  return values.filter(Boolean).join(' ').trim();
}

// everything that renders inside <main class="content"> and can paint a surface of its own
const SURFACES = [
  '.ribbon',
  '.ribbon-pill',
  '.card',
  '.stat',
  '.stat.accent',
  '.badge',
  '.badge.ok',
  '.badge.danger',
  '.badge.warning',
  '.note',
  '.note.danger',
  '.note.warning',
  '.note.ok',
  '.notices article',
  '.switch-link',
];

/** The checker every test ends with: no surface inside the content column paints a fill. */
function surfaceViolations() {
  const violations = [];
  for (const selector of SURFACES) {
    for (const body of bodiesOf(selector)) {
      const background = declared(body, 'background');
      if (background && background !== 'transparent') {
        violations.push(`${selector} paints ${background}`);
      }
    }
  }
  // and no rule that styles something under .content paints a fill, other than the controls:
  // a button rests on the app colour and a field wears its plate, both by their own rules
  for (const rule of ALL) {
    if (!/(^|[\s>])\.content(\s|>|$)/.test(rule.selector)) continue;
    if (rule.selector === '.content') continue;
    if (/\b(button|input|select|textarea)\b/.test(rule.selector)) continue;
    const background = declared(rule.body, 'background');
    if (background && background !== 'transparent') {
      violations.push(`${rule.selector} paints ${background}`);
    }
  }
  return violations;
}

describe('the content column', () => {
  it('wears the same tone as the sidebar column beside it', () => {
    const sidebar = valueOf('.sidebar', 'background');
    expect(sidebar, 'the sidebar still declares its own tone').toBe('#fff');
    expect(valueOf('.content', 'background'), 'the content column takes that same tone').toBe(sidebar);
    expect(surfaceViolations()).toEqual([]);
  });

  it('has no child that paints a background of its own', () => {
    for (const selector of SURFACES) {
      expect(bodiesOf(selector).length, `${selector} still has a rule`).toBeGreaterThan(0);
      expect(valueOf(selector, 'background'), `${selector} paints nothing`).toMatch(/^(transparent)?$/);
    }
    expect(surfaceViolations()).toEqual([]);
  });

  it('keeps the tones a surface still reads by: hairline, edge, ink', () => {
    expect(valueOf('.badge.danger', 'color')).toBe('var(--auth-error)');
    expect(valueOf('.badge.warning', 'color')).toBe('#8a5a12');
    expect(valueOf('.note.danger', 'border-left-color')).toBe('var(--auth-error)');
    expect(valueOf('.stat.accent', 'border-color')).toBe('var(--auth-accent-edge)');
    expect(valueOf('.card', 'padding')).toBe('10px');
    expect(valueOf('.ribbon', 'border-bottom')).toBe('1px solid #e6eaed');
    expect(surfaceViolations()).toEqual([]);
  });

  it('still lets a button and a field rest on their own plate', () => {
    // the button rule the form-style test enforces, and the field's hairline plate, are not surfaces
    expect(valueOf(".content button:not(.ribbon-account-btn):not(.ribbon-menu-item)", 'background'))
      .toBe('var(--auth-accent)');
    expect(valueOf('.field input', 'background')).toBe('var(--field-plate)');
    expect(surfaceViolations()).toEqual([]);
  });

  it('shows the sheet behind it in the same tone, not the dimmer page wash', () => {
    // the wash is for the sign-in pages; the shell's two columns are both white
    expect(valueOf('.content', 'background')).not.toBe('var(--auth-bg)');
    expect(valueOf('.content', 'background')).not.toBe('var(--auth-field)');
    expect(surfaceViolations()).toEqual([]);
  });
});

describe("the tenant's mark", () => {
  it('paints nothing behind an uploaded logo', () => {
    expect(valueOf('.tenant-logo', 'background')).toMatch(/^(transparent)?$/);
    const { container } = render(
      h(TenantMark, { logo: 'data:image/png;base64,AAAA', initial: 'R', name: 'Rupa canteen' })
    );
    const img = container.querySelector('img');
    expect(img, 'the logo is an image').not.toBeNull();
    expect(img.className).toBe('tenant-logo');
    expect(img.className, 'the tinted circle is not asked for').not.toMatch(/tenant-logo--initial/);
    expect(container.querySelector('.tenant-logo--initial')).toBeNull();
    expect(surfaceViolations()).toEqual([]);
  });

  it('keeps the tint for the drawn circle it shows while there is no logo', () => {
    expect(valueOf('.tenant-logo--initial', 'background')).toBe('var(--auth-accent-tint)');
    const { container } = render(h(TenantMark, { initial: 'R', name: 'Rupa canteen' }));
    const drawn = container.querySelector('.tenant-logo--initial');
    expect(drawn, 'no logo means the drawn circle').not.toBeNull();
    expect(drawn.className).toContain('tenant-logo');
    expect(drawn.textContent).toBe('R');
    expect(container.querySelector('img')).toBeNull();
    expect(surfaceViolations()).toEqual([]);
  });

  it('carries no tint on any of its smaller sizes either', () => {
    for (const size of ['ribbon', 'small', 'overlay']) {
      const { container } = render(
        h(TenantMark, { logo: 'data:image/png;base64,AAAA', name: 'Rupa canteen', size })
      );
      const img = container.querySelector('img');
      expect(img.className).toBe(`tenant-logo tenant-logo--${size}`);
      expect(valueOf(`.tenant-logo--${size}`, 'background'), `${size} keeps its size only`)
        .toMatch(/^(transparent)?$/);
      cleanup();
    }
    expect(surfaceViolations()).toEqual([]);
  });
});
