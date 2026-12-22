// @vitest-environment jsdom
// The general rule for every form element in this app, checked against the whole stylesheet:
//   * 10px above and 10px below — its left and right pad follow the field itself
//   * a 10px corner
//   * a bright fill on every button, the deeper tone of that same colour under the pointer,
//     eased in over 600ms
//   * a field that holds a value wears a soft tone of the app colour
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import { markFields, watchFields } from '../lib/fieldMarker';
import Login from '../pages/Login';

afterEach(cleanup);

const cssPath = ['src/index.css', 'frontend/src/index.css'].map((path) => resolve(process.cwd(), path)).find(existsSync);
// comments are prose, not declarations: a rule is read from the sheet without them
const css = readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// the icon triggers inside a sign-in field are hit boxes, not form elements, so the padding and
// corner of this rule are not theirs
const ICON_TRIGGERS = ['.auth-field-icon', '.auth-eye'];
const FORM_ELEMENT = /(^|[\s,>+~])(input|select|textarea|button)\b/;
const isFormElement = (selector) => FORM_ELEMENT.test(selector.replace(/\s+/g, ' ').trim());
const isIconTrigger = (selector) => ICON_TRIGGERS.some((trigger) => selector.includes(trigger));
const isButton = (selector) => /\bbutton\b/.test(selector) || /input\[type='(submit|button)'\]/.test(selector);
const isHover = (selector) => selector.includes(':hover');

/** The value of one declaration inside a css block. */
function declared(body, property) {
  // (?<![\w-]) keeps `height` from matching inside `line-height`
  return new RegExp(`(?<![\\w-])${property}:\\s*([^;]+);`).exec(body)?.[1]?.trim() ?? '';
}

/** The tokens the sheet defines, so a value written as var(--x) is read as the colour it means. */
function sheetVars(sheet) {
  const vars = {};
  for (const [, list, body] of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (list.trim() !== ':root') continue;
    for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[name] = value.trim();
  }
  return vars;
}

/** Every rule of a sheet as { selector, body }. */
function rulesOf(sheet) {
  return [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, list, body]) => ({
    selector: list.replace(/\s+/g, ' ').trim(),
    body,
  }));
}

const isLength = (value) => /^\d+(\.\d+)?px$/.test(value);

/** The top and bottom of a padding shorthand, however many values it carries. */
function verticalPadding(value) {
  const parts = value.trim().split(/\s+/);
  if (parts.length <= 2) return [parts[0], parts[0]];
  return [parts[0], parts[2]];
}

function relativeLuminance(hex) {
  const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// The deeper tone each bright button fill turns into under the pointer. A hover that lands on
// any other colour — another family, a neutral, the resting tone itself — is not the rule.
const DEEPER = {
  accent: 'accent-deep',
  'accent-tint': 'accent-tint-deep',
  'danger-tint': 'danger-tint-deep',
  'auth-accent-strong': 'auth-accent-deep',
  'auth-accent-tint': 'auth-accent-tint-deep',
  'auth-food-tint': 'auth-food',
};

/** Every way a sheet breaks the general rule, as readable lines; empty means it keeps it. */
function formStyleViolations(sheet) {
  const violations = [];
  const vars = sheetVars(sheet);
  const rules = rulesOf(sheet);
  // the app names its sizes as tokens, so a side written that way is read as the size it means
  const size = (value) => {
    const token = /^var\(--([\w-]+)\)$/.exec(value.trim())?.[1];
    return token ? (vars[token] ?? value.trim()) : value.trim();
  };

  for (const { selector, body } of rules) {
    const selectors = selector.split(',').map((part) => part.trim());
    if (!selectors.some(isFormElement)) continue;
    if (isIconTrigger(selector)) continue;

    // 10px above and below, whatever the left and right pad of this particular field is
    const shorthand = declared(body, 'padding');
    const top = size(declared(body, 'padding-top'));
    const bottom = size(declared(body, 'padding-bottom'));
    if (shorthand) {
      const [first, last] = verticalPadding(shorthand).map(size);
      if (!isLength(first) || parseFloat(first) !== 10) violations.push(`${selector}: padding-top ${first}`);
      if (!isLength(last) || parseFloat(last) !== 10) violations.push(`${selector}: padding-bottom ${last}`);
    }
    for (const [name, value] of [['padding-top', top], ['padding-bottom', bottom]]) {
      if (value && (!isLength(value) || parseFloat(value) !== 10)) violations.push(`${selector}: ${name} ${value}`);
    }

    // a 10px corner on every form element that names a corner at all
    const corner = declared(body, 'border-radius');
    if (corner) {
      const size = /^var\(--([\w-]+)\)$/.exec(corner) ? vars[/^var\(--([\w-]+)\)$/.exec(corner)[1]] : corner;
      if (size !== '10px') violations.push(`${selector}: border-radius ${size}`);
    }

    if (!selectors.some(isButton)) continue;

    // every button answers the pointer, and it answers over three fifths of a second eased in
    const transition = declared(body, 'transition');
    if (transition) {
      if (!transition.includes('var(--hover-speed)')) violations.push(`${selector}: hover beat missing`);
      if (!/ease-in/.test(transition)) violations.push(`${selector}: hover not eased in`);
      if (vars['hover-speed'] !== '600ms') violations.push(`${selector}: the hover beat is ${vars['hover-speed']}`);
    }

    const background = declared(body, 'background');
    if (!background) continue;
    if (background === 'transparent') {
      violations.push(`${selector}: rests on nothing, not on a bright tone`);
      continue;
    }
    const fill = /^var\(--([\w-]+)\)$/.exec(background)?.[1];
    if (!fill) {
      violations.push(`${selector}: background ${background} is not a bright app tone`);
      continue;
    }
    if (isHover(selector)) {
      // a hover rule paints the deeper tone of the colour the button rests on
      const resting = rules.find((rule) => rule.selector === selector.replace(/:hover[^,]*/, ''));
      const restFill = resting ? /^var\(--([\w-]+)\)$/.exec(declared(resting.body, 'background'))?.[1] : undefined;
      if (restFill && DEEPER[restFill] !== fill) {
        violations.push(`${selector}: hover ${fill} is not the deeper tone of ${restFill}`);
      }
    } else if (!DEEPER[fill]) {
      // a resting button fill has to be a bright tone that owns a deeper tone of its own colour
      violations.push(`${selector}: ${fill} is not a bright fill with a deeper tone`);
    }
  }
  return violations;
}

function renderLogin() {
  return render(
    h(
      AuthProvider,
      null,
      h(
        MemoryRouter,
        { initialEntries: ['/login'] },
        h(
          Routes,
          null,
          h(Route, { path: '/login', element: h(Login) }),
          h(Route, { path: '*', element: h('p', null, 'elsewhere') }),
        ),
      ),
    ),
  );
}

/** Invariants that must hold for the whole sheet, called by every test in this file. */
function checkSheet() {
  expect(css.length, 'the stylesheet must be read').toBeGreaterThan(500);
  const formRules = rulesOf(css).filter(({ selector }) => selector.split(',').some(isFormElement));
  // the scan is only worth anything if it really found the form elements
  expect(formRules.length, 'the sheet must hold form element rules').toBeGreaterThan(5);
  expect(formStyleViolations(css), 'the stylesheet must keep the general rule').toEqual([]);
}

describe('every form element keeps the app rule', () => {
  it('pads 10px above and below, keeps a 10px corner, and names both as tokens', () => {
    checkSheet();

    const vars = sheetVars(css);
    expect(vars['field-pad-y'], 'the top and bottom pad').toBe('10px');
    expect(vars['field-radius'], 'the corner of every form element').toBe('10px');
    expect(vars['hover-speed'], 'the hover beat').toBe('600ms');

    // the two rules the whole app draws its fields and buttons from
    const fields = rulesOf(css).find(({ selector }) => selector === 'input, select, textarea');
    expect(declared(fields.body, 'padding'), 'fields').toBe('var(--field-pad-y) 10px');
    expect(declared(fields.body, 'border-radius'), 'fields').toBe('var(--field-radius)');

    const button = rulesOf(css).find(({ selector }) => selector === 'button');
    expect(declared(button.body, 'padding'), 'buttons').toBe('var(--field-pad-y) 16px');
    expect(declared(button.body, 'border-radius'), 'buttons').toBe('var(--field-radius)');

    // the sign-in controls follow the same rule, with the left pad their icons need
    expect(rule('.auth-card input')).toContain('padding: var(--field-pad-y) 12px');
    expect(rule('.auth-field input')).toContain('padding-left: 36px');
    expect(rule('.auth-field input')).toContain('padding-right: 40px');
    expect(rule('.auth-card input')).toContain('border-radius: var(--field-radius)');
  });

  it('gives every button a bright fill, and the deeper tone of that colour under the pointer', () => {
    checkSheet();
    const vars = sheetVars(css);

    // every button that names a colour at rest names a bright tone of the app palette
    const buttons = rulesOf(css).filter(({ selector }) => selector.split(',').some(isButton));
    expect(buttons.length, 'the sheet must hold button rules').toBeGreaterThan(3);

    // and each one has a hover rule of its own that deepens that same colour
    const hovers = buttons.filter(({ selector }) => isHover(selector));
    expect(hovers.length, 'every button answers the pointer').toBeGreaterThan(3);
    for (const hover of hovers) {
      const resting = buttons.find((rule) => rule.selector === hover.selector.replace(/:hover[^,]*/, ''));
      const restFill = /^var\(--([\w-]+)\)$/.exec(declared(resting?.body ?? '', 'background'))?.[1];
      const hoverFill = /^var\(--([\w-]+)\)$/.exec(declared(hover.body, 'background'))?.[1];
      expect(restFill, `${hover.selector} rests on a token`).toBeTruthy();
      expect(hoverFill, `${hover.selector} hovers to the deeper tone of ${restFill}`).toBe(DEEPER[restFill]);
      // the deeper tone really is deeper, and its label still reads
      expect(relativeLuminance(vars[hoverFill]), `${hoverFill} is deeper than ${restFill}`).toBeLessThan(
        relativeLuminance(vars[restFill]),
      );
      const ink = declared(hover.body, 'color');
      const inkHex = /^var\(--([\w-]+)\)$/.exec(ink) ? vars[/^var\(--([\w-]+)\)$/.exec(ink)[1]] : ink;
      if (inkHex?.startsWith('#')) {
        expect(contrastRatio(vars[hoverFill], inkHex), `${hover.selector} label reads on its hover`).toBeGreaterThanOrEqual(4.5);
      }
    }

    // no button rests on nothing: an empty outline is not a bright fill, and its label reads
    for (const button of buttons.filter(({ selector }) => !isHover(selector))) {
      expect(declared(button.body, 'background'), `${button.selector} rests on a colour`).not.toBe('transparent');
      const fill = /^var\(--([\w-]+)\)$/.exec(declared(button.body, 'background'))?.[1];
      const ink = declared(button.body, 'color');
      const inkHex = /^var\(--([\w-]+)\)$/.exec(ink) ? vars[/^var\(--([\w-]+)\)$/.exec(ink)[1]] : ink;
      if (fill && inkHex?.startsWith('#')) {
        expect(contrastRatio(vars[fill], inkHex), `${button.selector} label reads on its own fill`).toBeGreaterThanOrEqual(4.5);
      }
    }

    // the pointer answer is eased in over three fifths of a second, on every button alike
    for (const button of buttons) {
      const transition = declared(button.body, 'transition');
      if (!transition) continue;
      expect(transition, `${button.selector} uses the shared beat`).toContain('var(--hover-speed)');
      expect(transition, `${button.selector} eases in`).toContain('ease-in');
      expect(vars['hover-speed']).toBe('600ms');
    }
  });

  it('paints a filled field with a soft tone of the app colour, on both surfaces', () => {
    checkSheet();
    const vars = sheetVars(css);

    // the browser itself says what is filled: a field showing its placeholder is empty
    const filled = rulesOf(css).find(({ selector }) => selector.includes('input:not([type=\'date\']') && selector.includes(':not(:placeholder-shown)'));
    expect(filled, 'the sheet must carry the filled rule').toBeTruthy();
    expect(declared(filled.body, 'background')).toBe('var(--field-filled)');
    expect(filled.selector, 'a date box is read through the value browser keeps').not.toContain('[type=\'date\']:not');
    expect(css, 'select boxes are read from the option they show').toContain("select:not(:has(option[value='']:checked))");
    expect(css, 'a required date box is filled once it is valid').toContain("input[type='date'][required]:valid");

    // the dark app surface: a soft tone of the accent, never the plain field colour
    const panel = vars['panel-2'];
    const darkTint = vars['field-filled'];
    expect(darkTint, 'a filled field has its own tone').not.toBe(panel);
    expect(relativeLuminance(darkTint), 'the tone is close to the field, not a block of colour').toBeLessThan(0.2);
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(darkTint.slice(at, at + 2), 16));
    expect(g, 'the tone leans on the app colour, not on grey').toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);

    // the whitish sign-in surface re-points it at the mint the card already uses
    const authSurface = rulesOf(css).find(({ body }) => declared(body, '--field-filled') === 'var(--auth-accent-tint)');
    expect(authSurface, 'the light surface must carry the same rule in its own tone').toBeTruthy();
    expect(authSurface.selector, 'and it is the sign-in surface that carries it').toContain('.auth-shell');
    expect(vars['auth-accent-tint']).not.toBe(vars['auth-field']);
    expect(vars['auth-accent-tint']).not.toBe(vars['auth-field']);
    expect(contrastRatio(vars['auth-accent-tint'], vars['auth-ink'])).toBeGreaterThanOrEqual(4.5);
  });

  it('reads that fill from the placeholder marker the app puts on every field', () => {
    const { container } = renderLogin();

    // the sign-in fields declare real placeholders of their own, so nothing is written over them
    const fields = [...container.querySelectorAll("input:not([type='submit']):not([type='button'])")];
    expect(fields.length, 'the card must render its fields').toBeGreaterThanOrEqual(2);
    const own = fields.map((field) => field.getAttribute('placeholder'));
    markFields(container);
    expect(fields.map((field) => field.getAttribute('placeholder')), 'a real placeholder is never touched').toEqual(own);
    for (const field of fields) expect(field.getAttribute('placeholder').trim(), 'a real title, not a blank').not.toBe('');
  });

  it('marks a field that has none, and one that arrives later, without touching the rest', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    host.innerHTML = '<input value="typed"><input type="date"><input type="checkbox"><textarea></textarea>';
    const observer = watchFields(host);

    // only the fields the browser reports emptiness for: a date box and a checkbox are not those
    expect(host.querySelector('input:not([type])').getAttribute('placeholder')).toBe(' ');
    expect(host.querySelector('textarea').getAttribute('placeholder')).toBe(' ');
    expect(host.querySelector('input[type="date"]').hasAttribute('placeholder')).toBe(false);
    expect(host.querySelector('input[type="checkbox"]').hasAttribute('placeholder')).toBe(false);

    // a field React mounts after the first paint is caught too
    const later = document.createElement('input');
    later.type = 'number';
    host.append(later);
    await new Promise((done) => setTimeout(done, 0));
    expect(later.getAttribute('placeholder'), 'a field mounted later still gets the marker').toBe(' ');

    // and a field that already carries one keeps it, word for word
    const titled = document.createElement('input');
    titled.setAttribute('placeholder', 'Cook salary');
    host.append(titled);
    await new Promise((done) => setTimeout(done, 0));
    expect(titled.getAttribute('placeholder')).toBe('Cook salary');

    observer.disconnect();
    host.remove();
  });

  it('catches each way the rule can be broken, so the guard can fail', () => {
    checkSheet();
    const broken = {
      'a 3px pad put back': ".auth-card input { padding: 3px 12px; border-radius: 10px; font-size: 14px; }",
      'a bottom pad on its own': 'button { padding-bottom: 4px; }',
      'a square corner': '.auth-card input { padding: 10px 12px; border-radius: 4px; font-size: 14px; }',
      'a hover that jumps to another colour': "button.ghost { background: var(--accent-tint); } button.ghost:hover { background: var(--accent-deep); }",
      'a button that rests on nothing': "button.ghost { background: transparent; }",
      'a hover that does not deepen': "button.ghost { background: var(--accent-tint); } button.ghost:hover { background: var(--accent-tint); }",
      'a hover that is not eased in': ".auth-card input[type='submit'] { transition: background-color var(--hover-speed) ease; }",
      'a slower beat put back': ":root { --hover-speed: 900ms; } .auth-card input[type='submit'] { transition: background-color var(--hover-speed) ease-in; }",
    };
    for (const [what, rule] of Object.entries(broken)) {
      expect(formStyleViolations(`${css}\n${rule}`), what).not.toEqual([]);
    }
    // a plain box that is not a form element is nobody's business here
    expect(formStyleViolations(`${css}\n.card { padding: 4px; border-radius: 2px; background: transparent; }`)).toEqual([]);
  });

  it('keeps the two icon triggers out of the padding rule, and still gives them no height', () => {
    checkSheet();
    const icon = rule('.auth-field-icon');
    expect(icon, 'the icon keeps its own hit box').toContain('padding: 3px');

    // the rule that does apply to them is the standing one: no height on a control
    for (const selector of ICON_TRIGGERS) {
      expect(rule(selector), `${selector} declares no height`).not.toMatch(/(?<![\w-])(min-|max-)?height:/);
    }
  });
});

/** The body of the first rule whose selector list names this selector exactly. */
function rule(selector) {
  const found = rulesOf(css).find((candidate) =>
    candidate.selector.split(',').map((part) => part.trim()).includes(selector),
  );
  return found?.body ?? '';
}
