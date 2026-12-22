// @vitest-environment jsdom
// The design lab is a public canvas: it opens with no session, the right side holds nothing of
// its own, and the knobs on the left re-point the app's tokens inside that canvas only — never
// the app root and never the stylesheet. Each test ends with the one checker that holds the
// panel, the canvas and the app root in agreement.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import App from '../App';
import DesignLab from '../pages/DesignLab';

/** The app's own values, which every knob starts from. */
const APP_TOKENS = {
  '--fs-title': '14px',
  '--fs-slogan': '12px',
  '--fs-body': '13px',
  '--field-radius': '10px',
  '--field-pad-y': '10px',
  '--hover-speed': '600ms',
  '--auth-accent': '#16866a',
  '--auth-accent-strong': '#12735c',
  '--auth-accent-deep': '#0d5b48',
  '--auth-food': '#f2a33c',
};

function source(name) {
  const path = ['..', '.', '../backend/app', 'backend/app'].map((dir) => resolve(process.cwd(), dir, name)).find(existsSync);
  return readFileSync(path, 'utf8');
}

function renderLab() {
  return render(
    h(MemoryRouter, { initialEntries: ['/design-lab'] }, h(Routes, null, h(Route, { path: '/design-lab', element: h(DesignLab) }))),
  );
}

/** The blocks the typesetter prints, in order, as token => value. */
function printedBlock(container) {
  const text = container.querySelector('.lab-code').textContent;
  return [...text.matchAll(/^\s*(--[a-z-]+):\s*([^;]+);$/gm)].map(([, token, value]) => [token, value.trim()]);
}

function knob(container, label) {
  return [...container.querySelectorAll('.lab-token input')].find((input) => input.getAttribute('aria-label') === label);
}

function moveKnob(container, label, value) {
  fireEvent.change(knob(container, label), { target: { value: String(value) } });
}

/** The checker: the panel, the canvas and the app root never disagree, and the canvas stays bare. */
function oneChecker(container) {
  const canvas = container.querySelector('.lab-canvas');
  const block = printedBlock(container);

  expect(canvas, 'the canvas is always there').not.toBeNull();
  expect(canvas.children.length, 'the right side holds no element of its own').toBe(0);
  expect(canvas.textContent, 'the right side prints no text of its own').toBe('');

  expect(block.length, 'the panel prints a token block').toBeGreaterThan(0);
  for (const [token, value] of block) {
    expect(canvas.style.getPropertyValue(token), `${token} on the canvas reads what the panel prints`).toBe(value);
    expect(document.documentElement.style.getPropertyValue(token), `${token} never lands on the app root`).toBe('');
  }

  // one knob per token, and no extra token that no knob can reach
  expect(container.querySelectorAll('.lab-token').length, 'one knob per printed token').toBe(block.length);
}

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('style');
  vi.restoreAllMocks();
});

describe('the design lab door', () => {
  it('opens with no session, and the app route is the public one', () => {
    const app = source('src/App.jsx');
    expect(app).toContain("import DesignLab from './pages/DesignLab'");
    expect(app).toContain('<Route path="/design-lab" element={<DesignLab />} />');

    // the real app, no token, no session: the lab draws instead of sending the visitor to sign in
    window.history.pushState({}, '', '/design-lab');
    const { container } = render(h(App));
    expect(container.querySelector('.lab-canvas'), 'the lab canvas is on screen').not.toBeNull();
    expect(container.querySelector('.auth-card input[aria-label="User id / Email"]'), 'no sign-in form is in the way').toBeNull();
    expect(container.querySelectorAll('.lab-token').length).toBeGreaterThan(0);
  });
});

describe('the right side stays clear', () => {
  it('holds nothing: no element, no text, no mark of any kind', () => {
    const { container } = renderLab();
    oneChecker(container);

    const canvas = container.querySelector('.lab-canvas');
    expect(canvas.innerHTML, 'the canvas is bare markup').toBe('');
    expect(canvas.querySelectorAll('*').length, 'no element inside the canvas').toBe(0);
  });

  it('leaves the earlier demo blocks out of the page altogether', () => {
    const page = source('src/pages/DesignLab.jsx');
    const { container } = renderLab();
    oneChecker(container);

    // every block that used to sit on the right is gone, not hidden
    for (const gone of ['Head & type', 'Buttons', 'Notes, banners & badges', 'Stats, table & dialogs', 'Open dialog']) {
      expect(page, `"${gone}" is no longer in the page`).not.toContain(gone);
    }

    // and the page carries no form control but the token knobs and the two panel buttons
    const controls = [...container.querySelectorAll('input, select, textarea, button')];
    expect(controls.every((control) => control.closest('.lab-panel') !== null), 'every control sits in the panel').toBe(true);
    expect(container.querySelectorAll('.lab-panel button').length, 'only reset and copy').toBe(2);
    expect(container.querySelectorAll('.auth-head, .auth-card, .overlay, .stats, table, .auth-overlay').length).toBe(0);
  });

  it('still carries every token on the canvas, ready for whatever goes in', () => {
    const { container } = renderLab();
    oneChecker(container);

    const canvas = container.querySelector('.lab-canvas');
    for (const [token, value] of Object.entries(APP_TOKENS)) {
      expect(canvas.style.getPropertyValue(token), `${token} starts on the app value`).toBe(value);
    }
  });
});

describe('the tokens panel', () => {
  it('re-points a token on the canvas and nowhere else', () => {
    const { container } = renderLab();
    oneChecker(container);

    moveKnob(container, 'Field corner', 3);
    oneChecker(container);

    const canvas = container.querySelector('.lab-canvas');
    expect(canvas.style.getPropertyValue('--field-radius')).toBe('3px');
    expect(printedBlock(container).find(([token]) => token === '--field-radius')[1]).toBe('3px');
    expect(knob(container, 'Field corner').previousSibling.textContent).toContain('3px');

    // the neighbour knobs are untouched by one knob moving
    for (const token of ['--fs-title', '--field-pad-y', '--hover-speed', '--auth-accent']) {
      expect(canvas.style.getPropertyValue(token), `${token} keeps the app value`).toBe(APP_TOKENS[token]);
    }
  });

  it('takes a colour and a beat as well as a length', () => {
    const { container } = renderLab();

    moveKnob(container, 'Accent', '#aa3300');
    moveKnob(container, 'Hover beat', 250);
    oneChecker(container);

    const canvas = container.querySelector('.lab-canvas');
    expect(canvas.style.getPropertyValue('--auth-accent')).toBe('#aa3300');
    expect(canvas.style.getPropertyValue('--hover-speed')).toBe('250ms');
  });

  it('moves the same knob several rounds and stays in agreement', () => {
    const { container } = renderLab();

    for (const value of [2, 18, 0, 9]) {
      moveKnob(container, 'Field corner', value);
      oneChecker(container);
      expect(container.querySelector('.lab-canvas').style.getPropertyValue('--field-radius')).toBe(`${value}px`);
    }
  });

  it('puts every knob back on reset, even after a run of moves', () => {
    const { container } = renderLab();

    moveKnob(container, 'Title size', 22);
    moveKnob(container, 'Field pad top/bottom', 4);
    moveKnob(container, 'Button fill', '#112233');
    oneChecker(container);

    fireEvent.click([...container.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Reset'));
    oneChecker(container);

    const block = Object.fromEntries(printedBlock(container));
    expect(block).toEqual(APP_TOKENS);
  });

  it('copies the printed block, and the reset clears the copied mark', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

    const { container } = renderLab();
    moveKnob(container, 'Field corner', 4);
    oneChecker(container);

    fireEvent.click([...container.querySelectorAll('button')].find((button) => button.textContent.includes('Copy')));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain('--field-radius: 4px;');
    expect(writeText.mock.calls[0][0]).toContain(':root {');

    await vi.waitFor(() =>
      expect([...container.querySelectorAll('button')].some((button) => button.textContent.trim() === 'Copied')).toBe(true),
    );

    fireEvent.click([...container.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Reset'));
    expect([...container.querySelectorAll('button')].some((button) => button.textContent.trim() === 'Copied')).toBe(false);
    oneChecker(container);
  });
});

describe('the lab keeps the app stylesheet out of it', () => {
  it('carries only the lab frame in its own stylesheet', () => {
    const css = source('src/lab.css');
    const selectors = [...css.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map(([, , selector]) => selector.trim()).filter(Boolean);

    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      const classes = selector.split(',').map((part) => part.trim());
      for (const part of classes) {
        const own = [...part.matchAll(/\.[a-z-]+/g)].map(([name]) => name);
        expect(
          own.length === 0 || own.some((name) => name.startsWith('.lab-') || name === '.auth-page'),
          `"${part}" is a lab selector, not a restyle of an app element`,
        ).toBe(true);
      }
    }
  });

  it('frames the empty canvas and nothing more', () => {
    const css = source('src/lab.css');
    expect(css).toContain('.lab-canvas:empty');
    for (const gone of ['.lab-section', '.lab-demo-auth']) {
      expect(css, `${gone} no longer styles anything`).not.toContain(gone);
    }
  });
});
