// @vitest-environment jsdom
// The design lab carries the built pending sheet: one link in the panel puts it up full screen,
// the very sheet both forms show while the api has not answered. The canvas stays bare — the
// sheet is opened over the lab, never drawn inside it — and a click or Escape takes it down.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { APP_SLOGAN, APP_TITLE } from '../lib/branding';
import DesignLab from '../pages/DesignLab';

function renderLab(entry = '/design-lab') {
  return render(
    h(MemoryRouter, { initialEntries: [entry] }, h(Routes, null, h(Route, { path: '/design-lab', element: h(DesignLab) }))),
  );
}

const sheetOf = (container) => container.querySelector('.auth-overlay');

/** The checker: the canvas is bare, and the sheet is up exactly while the query says so. */
function oneChecker(container, { open }) {
  const canvas = container.querySelector('.lab-canvas');
  expect(canvas, 'the canvas is always there').not.toBeNull();
  expect(canvas.children.length, 'the canvas holds nothing of its own').toBe(0);
  expect(canvas.textContent, 'not even text').toBe('');

  const sheets = container.querySelectorAll('.auth-overlay');
  expect(sheets.length, 'never more than one sheet').toBeLessThan(2);
  if (open) {
    expect(sheets.length, 'the sheet is up').toBe(1);
    expect(canvas.contains(sheets[0]), 'and it is no child of the canvas').toBe(false);
  } else {
    expect(sheets.length, 'no sheet once it is closed').toBe(0);
  }
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the pending sheet in the design lab', () => {
  it('is one link in the panel, and nothing on the page until it is followed', () => {
    const { container } = renderLab();
    oneChecker(container, { open: false });

    const link = screen.getByRole('link', { name: 'Show pending overlay' });
    expect(link.closest('.lab-panel'), 'the trigger sits in the panel, with the other controls').not.toBeNull();
    expect(link.getAttribute('href'), 'it points at the sheet it opens').toContain('sheet=pending');

    // the panel keeps its two buttons and the page carries no other control
    expect(container.querySelectorAll('.lab-panel button').length).toBe(2);
    const controls = [...container.querySelectorAll('input, select, textarea, button')];
    expect(controls.every((control) => control.closest('.lab-panel') !== null)).toBe(true);
  });

  it('opens the built sheet: app head, spinner, one line, and nothing to press twice', () => {
    const { container } = renderLab();
    fireEvent.click(screen.getByRole('link', { name: 'Show pending overlay' }));
    oneChecker(container, { open: true });

    const dialog = sheetOf(container);
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Pending overlay');

    // the app's own head: the logo, the title, the slogan
    expect(dialog.querySelector('.auth-overlay-head .brand-mark'), 'the app logo').not.toBeNull();
    expect(dialog.querySelector('.auth-overlay-head .auth-app-title').textContent).toBe(APP_TITLE);
    expect(dialog.querySelector('.auth-overlay-head .slogan').textContent).toBe(APP_SLOGAN);

    // the spinner and the line the forms print
    expect(dialog.querySelectorAll('.auth-overlay-body svg').length, 'a spinner').toBeGreaterThan(0);
    expect(dialog.querySelector('.auth-overlay-body .muted').textContent).toBe('Your data is being processing.');

    // nothing can be pressed while it is up
    expect(dialog.querySelectorAll('button, input, select, textarea').length).toBe(0);
  });

  it('comes down on a click or on Escape, and opens again after both', () => {
    const { container } = renderLab();

    fireEvent.click(screen.getByRole('link', { name: 'Show pending overlay' }));
    oneChecker(container, { open: true });
    fireEvent.click(sheetOf(container));
    oneChecker(container, { open: false });

    fireEvent.click(screen.getByRole('link', { name: 'Show pending overlay' }));
    oneChecker(container, { open: true });
    fireEvent.keyDown(document, { key: 'Escape' });
    oneChecker(container, { open: false });

    // a third round still opens the same sheet
    fireEvent.click(screen.getByRole('link', { name: 'Show pending overlay' }));
    oneChecker(container, { open: true });
  });

  it('opens straight from the address, so the sheet can be shared by link', () => {
    const { container } = renderLab('/design-lab?sheet=pending');
    oneChecker(container, { open: true });
    expect(sheetOf(container).getAttribute('aria-label')).toBe('Pending overlay');
  });
});
