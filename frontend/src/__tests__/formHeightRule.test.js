// @vitest-environment jsdom
// Standing rule for every project, checked against this one's whole stylesheet:
// a form control never declares a height. It has a font size; 10px of padding above it and
// 10px below it is the whole of the height the browser then works out for itself.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Login from '../pages/Login';

afterEach(cleanup);

const cssPath = ['src/index.css', 'frontend/src/index.css'].map((path) => resolve(process.cwd(), path)).find(existsSync);
// comments are prose, not declarations: a rule is read from the sheet without them
const css = readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// a native control, plus the two spans that stand in for a button inside the sign-in card
const NATIVE = /\b(input|select|textarea|button)\b/;
const SPAN_CONTROLS = ['.auth-field-icon', '.auth-eye'];
const isControl = (selector) => NATIVE.test(selector) || SPAN_CONTROLS.includes(selector);
// the two icon triggers are hit boxes inside a field, not form elements: they carry no height
// either, but their own box is theirs to size
const isFormElement = (selector) => NATIVE.test(selector);

/** The value of one declaration inside a css block. */
function declared(body, property) {
  // (?<![\w-]) keeps `height` from matching inside `line-height`
  return new RegExp(`(?<![\\w-])${property}:\\s*([^;]+);`).exec(body)?.[1]?.trim() ?? '';
}

/** The tokens the sheet defines, so a value written as var(--x) is read as the size it means. */
function sheetVars(sheet) {
  const block = /:root\s*\{([^}]*)\}/.exec(sheet)?.[1] ?? '';
  const vars = {};
  for (const [, name, value] of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[name] = value.trim();
  return vars;
}

function resolveValue(value, vars) {
  const token = /^var\(--([\w-]+)\)$/.exec(value.trim());
  return token ? (vars[token[1]] ?? value.trim()) : value.trim();
}

/** The top and bottom values of a padding shorthand, whatever number of values it carries. */
function verticalPadding(value) {
  const parts = value.trim().split(/\s+/);
  // one value pads every side alike; two pair the axis (`10px 12px`); three or four name the top
  // first and the bottom third
  if (parts.length === 1) return [parts[0], parts[0]];
  if (parts.length === 2) return [parts[0], parts[0]];
  return [parts[0], parts[2]];
}

/** Every way a sheet breaks the rule, as readable lines; empty means it keeps it. */
function controlViolations(sheet) {
  const violations = [];
  const vars = sheetVars(sheet);
  for (const [, list, body] of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = list.split(',').map((part) => part.replace(/\s+/g, ' ').trim());
    if (!selectors.some(isControl)) continue;
    const name = selectors.join(', ');

    // the rule itself: no height on a form control, not a fixed one, not a minimum, not a maximum
    if (/(?<![\w-])(min-|max-)?height:/.test(body)) violations.push(`${name}: declares a height`);

    // a form element is padded 10px above the type and 10px below it, and nothing else
    if (!selectors.some(isFormElement)) continue;
    const shorthand = declared(body, 'padding');
    const top = resolveValue(declared(body, 'padding-top'), vars);
    const bottom = resolveValue(declared(body, 'padding-bottom'), vars);
    if (shorthand) {
      const [first, last] = verticalPadding(shorthand).map((side) => resolveValue(side, vars));
      if (first !== '10px') violations.push(`${name}: padding-top ${first}`);
      if (last !== '10px') violations.push(`${name}: padding-bottom ${last}`);
      // the height is type size + padding, so the type size has to be named in the same rule
      if (declared(body, 'font-size') === '') violations.push(`${name}: padding without a font size`);
    }
    if (top && top !== '10px') violations.push(`${name}: padding-top ${top}`);
    if (bottom && bottom !== '10px') violations.push(`${name}: padding-bottom ${bottom}`);
  }
  return violations;
}

/** Invariants that must hold for the whole sheet, called by every test in this file. */
function checkSheet() {
  expect(css.length, 'the stylesheet must be read').toBeGreaterThan(500);
  const controls = [...css.matchAll(/([^{}]+)\{/g)].filter(([, list]) => list.split(',').some((part) => isControl(part.trim()))).length;
  // the scan is only worth anything if it really found the controls
  expect(controls, 'the sheet must hold form control rules').toBeGreaterThan(5);
  expect(controlViolations(css), 'the stylesheet must keep the rule').toEqual([]);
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

describe('form controls take their height from their type size', () => {
  it('never declares a height on a control and pads it 10px above and below', () => {
    checkSheet();

    // the two global rules the whole app draws its fields from
    const globalField = /(^|[}\s])input, select, textarea\s*\{([^}]*)\}/.exec(css)?.[2] ?? '';
    expect(declared(globalField, 'padding'), 'inputs, selects and textareas').toBe('var(--field-pad-y) 10px');
    expect(declared(globalField, 'font-size'), 'inputs carry their own type size').toBe('14px');

    const globalButton = /(^|[}\s])button\s*\{([^}]*)\}/.exec(css)?.[2] ?? '';
    expect(declared(globalButton, 'padding'), 'buttons').toBe('var(--field-pad-y) 16px');
    expect(declared(globalButton, 'font-size'), 'buttons carry their own type size').toBe('14px');

    // the padding token itself is the 10px the rule names
    expect(sheetVars(css)['field-pad-y'], 'the top and bottom pad of every form element').toBe('10px');

    // with no height declared, the same type size and the same line height are what make a
    // field and a button come out the same height
    expect(declared(globalButton, 'line-height'), 'buttons and fields share one line height').toBe(
      declared(globalField, 'line-height'),
    );
  });

  it('pads the sign-in card controls the same way, with no height anywhere', () => {
    checkSheet();
    const { container } = renderLogin();

    // the rendered controls carry no inline height either
    for (const control of container.querySelectorAll('input, button, .auth-field-icon, .auth-eye')) {
      expect(control.getAttribute('style') ?? '', `${control.className || control.tagName} inline style`).not.toMatch(/height/i);
    }

    // and the help sheet's cross, the only way out of a modal, keeps the rule too
    fireEvent.click(container.querySelectorAll('.auth-field-icon')[0]);
    const sheet = container.querySelector('.auth-overlay-card .auth-overlay-close');
    expect(sheet, 'the help sheet cross must be rendered').not.toBeNull();
    expect(sheet.getAttribute('style') ?? '').not.toMatch(/height/i);
    checkSheet();
  });

  it('catches a height put back, so the guard can fail', () => {
    checkSheet();
    // the same scan run over a sheet that breaks the rule: it has to say so
    const broken = [`${css}\n.auth-card input { height: 40px; }`, `${css}\n.auth-card input { padding: 0 12px; }`, `${css}\nbutton { padding-top: 9px; }`];
    for (const sheet of broken) expect(controlViolations(sheet), sheet.slice(css.length).trim()).not.toEqual([]);
    // a rule the other way round (a plain box that is not a control) is not flagged
    expect(controlViolations(`${css}\n.card { height: 200px; padding: 12px; }`)).toEqual([]);
  });
});
