// @vitest-environment jsdom
// The two ends of a form's wait: the success sheet and the failure sheet. Both are built on the
// same shell as the pending sheet — app head, three centred parts in the body — and both carry
// the one cross in the corner, because by then the request has already answered. The word at
// the top of the body is the same in every sheet (SUCCESS ! / FAILED !); the line under the
// icon belongs to the work that finished, so it comes from resultMessages.js by operation.
// The design lab puts all three sheets up so they can be looked at.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import PendingOverlay from '../components/PendingOverlay';
import ResultOverlay from '../components/ResultOverlay';
import { APP_SLOGAN, APP_TITLE } from '../lib/branding';
import { RESULT_LEADS, RESULT_MESSAGES } from '../lib/resultMessages';
import DesignLab from '../pages/DesignLab';

const OPERATION = 'createCanteen';

function renderSheet(props) {
  const { container } = render(h(ResultOverlay, { onClose: vi.fn(), operation: OPERATION, ...props }));
  return { container, dialog: container.querySelector('.auth-overlay'), body: container.querySelector('.auth-overlay-body') };
}

function renderLab(entry = '/design-lab') {
  return render(
    h(MemoryRouter, { initialEntries: [entry] }, h(Routes, null, h(Route, { path: '/design-lab', element: h(DesignLab) }))),
  );
}

/** The checker every sheet must pass: one shell, three centred parts, one way out at most. */
function oneChecker(container, { closable }) {
  const dialogs = container.querySelectorAll('.auth-overlay');
  expect(dialogs.length, 'exactly one sheet').toBe(1);

  const dialog = dialogs[0];
  expect(dialog.getAttribute('role')).toBe('dialog');
  expect(dialog.getAttribute('aria-modal')).toBe('true');

  // the app's own head
  expect(dialog.querySelector('.auth-overlay-head .brand-mark'), 'the app logo').not.toBeNull();
  expect(dialog.querySelector('.auth-overlay-head .auth-app-title').textContent).toBe(APP_TITLE);
  expect(dialog.querySelector('.auth-overlay-head .slogan').textContent).toBe(APP_SLOGAN);

  // three parts, in one centred 13px column
  const body = dialog.querySelector('.auth-overlay-body');
  expect(body.children.length, 'the lead, the icon and the closing line').toBe(3);
  expect(body.style.alignItems, 'the column is centred').toBe('center');
  expect(body.style.justifyContent, 'and centred down the sheet').toBe('center');
  expect(body.style.fontSize, 'the body reads at 13px').toBe('13px');
  for (const [index, part] of [...body.children].entries()) {
    if (part.tagName === 'P') {
      expect(part.style.textAlign, `part ${index} is centred`).toBe('center');
      expect(part.style.fontSize, `part ${index} reads at 13px`).toBe('13px');
    }
  }

  // the cross is the only control, and a sheet waiting on the api has none at all
  const cross = dialog.querySelector('.auth-overlay-close');
  const controls = dialog.querySelectorAll('button, input, select, textarea, [role="button"]');
  if (closable) {
    expect(cross, 'the one way out').not.toBeNull();
    expect(controls.length, 'the cross is the only control').toBe(1);
    expect(cross.getAttribute('aria-label')).toBe('Close');
  } else {
    expect(cross, 'no way out of a pending sheet').toBeNull();
    expect(controls.length, 'nothing to press while waiting').toBe(0);
  }
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the word at the top of the body', () => {
  it('is the same one word in both sheets, written in capitals with the mark the user asked for', () => {
    const success = renderSheet({ tone: 'success' });
    expect(success.body.children[0].textContent, 'the success lead').toBe('SUCCESS !');
    expect(success.body.children[0].textContent, 'not a title-cased word').toBe(success.body.children[0].textContent.toUpperCase());
    cleanup();

    const failure = renderSheet({ tone: 'failure' });
    expect(failure.body.children[0].textContent, 'the failure lead').toBe('FAILED !');
    expect(failure.body.children[0].textContent).toBe(failure.body.children[0].textContent.toUpperCase());
  });

  it('sits on the lead file, so a page cannot quietly print a third word', () => {
    expect(RESULT_LEADS).toEqual({ success: 'SUCCESS !', failure: 'FAILED !' });
  });
});

describe('the line under the icon belongs to the work that finished', () => {
  it('reads the copy for the operation the page names', () => {
    for (const operation of Object.keys(RESULT_MESSAGES)) {
      for (const tone of ['success', 'failure']) {
        const { container, body } = renderSheet({ tone, operation });
        oneChecker(container, { closable: true });
        expect(body.children[2].textContent, `${operation} ${tone}`).toBe(RESULT_MESSAGES[operation][tone]);
        cleanup();
      }
    }
  });

  it('says something different for each work, so the two ends are never the same line twice', () => {
    const operations = Object.keys(RESULT_MESSAGES);
    for (const tone of ['success', 'failure']) {
      const lines = operations.map((operation) => RESULT_MESSAGES[operation][tone]);
      expect(new Set(lines).size, `every operation has its own ${tone} line`).toBe(operations.length);
      for (const line of lines) {
        expect(line.trim(), 'a real line, not a blank').not.toBe('');
      }
    }
  });

  it('refuses a work it has no line for, rather than printing nothing or the wrong work’s copy', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderSheet({ tone: 'success', operation: 'noSuchWork' })).toThrow(/no success message for the work "noSuchWork"/);
    expect(() => renderSheet({ tone: 'failure', operation: undefined })).toThrow(/no failure message for the work/);
  });

  it('takes a message of its own when the caller has one, keeping the lead of the tone', () => {
    const { container, dialog, body } = renderSheet({
      tone: 'success',
      label: 'Canteen created',
      message: 'Your canteen is ready to sign in.',
    });
    oneChecker(container, { closable: true });

    expect(dialog.getAttribute('aria-label')).toBe('Canteen created');
    expect(body.children[2].textContent).toBe('Your canteen is ready to sign in.');
    expect(body.children[0].textContent, 'the lead keeps its word').toBe('SUCCESS !');
  });
});

describe('the success sheet', () => {
  it('says SUCCESS ! above a tick, then the line that closes it', () => {
    const { container, body } = renderSheet({ tone: 'success' });
    oneChecker(container, { closable: true });

    const [lead, icon, last] = [...body.children];
    expect(lead.textContent).toBe('SUCCESS !');
    expect(lead.style.marginTop, '5px clear of the head rule').toBe('5px');
    expect(lead.style.marginBottom, '5px clear of the tick').toBe('5px');

    expect(icon.getAttribute('data-icon'), 'a tick, not a spinner').toBe('circle-check');
    expect(icon.classList.contains('fa-2x'), 'the same small 2x the spinner uses').toBe(true);
    expect(icon.classList.contains('fa-spin'), 'it does not turn: the wait is over').toBe(false);
    expect(icon.style.marginBottom, '5px above the closing line').toBe('5px');
    expect(icon.style.color, 'in the app accent').toBe('var(--auth-accent)');

    expect(last.style.margin, 'no pad of its own').toBe('0px');
  });
});

describe('the failure sheet', () => {
  it('says FAILED ! above a cross, in the error colour, and asks for another go', () => {
    const { container, body } = renderSheet({ tone: 'failure' });
    oneChecker(container, { closable: true });

    const [lead, icon, last] = [...body.children];
    expect(lead.textContent).toBe('FAILED !');
    expect(lead.style.marginTop).toBe('5px');
    expect(lead.style.marginBottom).toBe('5px');

    expect(icon.getAttribute('data-icon'), 'a cross in a circle').toBe('circle-xmark');
    expect(icon.classList.contains('fa-2x')).toBe(true);
    expect(icon.classList.contains('fa-spin'), 'nothing left to spin').toBe(false);
    expect(icon.style.marginBottom).toBe('5px');
    expect(icon.style.color, 'in the app error colour').toBe('var(--auth-error)');

    expect(last.style.margin).toBe('0px');
  });

  it('refuses a tone it does not know, rather than drawing the wrong end', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderSheet({ tone: 'pending' })).toThrow(/unknown tone "pending"/);
  });

  it('refuses to be a dead end: without onClose it fails loudly instead of showing a cross that does nothing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(h(ResultOverlay, { tone: 'success', operation: OPERATION }))).toThrow(/onClose is required/);
    expect(() => render(h(ResultOverlay, { tone: 'failure', operation: OPERATION, onClose: null }))).toThrow(/onClose is required/);
  });
});

describe('both ends share the pending sheet’s shell', () => {
  it('is the same head, the same body column, and the same 5px rhythm', () => {
    const pending = render(h(PendingOverlay, { label: 'Pending overlay' }));
    oneChecker(pending.container, { closable: false });
    const pendingBodyClass = pending.container.querySelector('.auth-overlay-body').className;
    pending.unmount();

    for (const tone of ['success', 'failure']) {
      const { container } = renderSheet({ tone });
      oneChecker(container, { closable: true });
      const body = container.querySelector('.auth-overlay-body');
      expect(body.classList.contains('auth-overlay-body--result'), `the ${tone} body uses the stacked modifier`).toBe(true);
      expect(body.className).not.toBe(pendingBodyClass);
      cleanup();
    }
  });

  it('closes on the cross by click and by keyboard, and carries no second way out', () => {
    for (const tone of ['success', 'failure']) {
      const onClose = vi.fn();
      const { container } = renderSheet({ tone, onClose });
      oneChecker(container, { closable: true });

      const cross = container.querySelector('.auth-overlay-close');
      fireEvent.click(cross);
      expect(onClose, 'a click closes').toHaveBeenCalledTimes(1);

      fireEvent.keyDown(cross, { key: 'Enter' });
      expect(onClose, 'Enter closes').toHaveBeenCalledTimes(2);

      fireEvent.keyDown(cross, { key: ' ' });
      expect(onClose, 'Space closes').toHaveBeenCalledTimes(3);

      fireEvent.keyDown(cross, { key: 'Tab' });
      expect(onClose, 'any other key leaves it open').toHaveBeenCalledTimes(3);
      cleanup();
    }
  });
});

describe('the three sheets in the design lab', () => {
  it('offers one link each, and puts up only the sheet that was asked for', () => {
    for (const [key, name, href] of [
      ['pending', 'Pending overlay', '/design-lab?sheet=pending'],
      ['success', 'Success overlay', '/design-lab?sheet=success'],
      ['failure', 'Failure overlay', '/design-lab?sheet=failure'],
    ]) {
      const { container } = renderLab();
      const canvas = container.querySelector('.lab-canvas');
      expect(canvas.children.length, 'the canvas stays bare').toBe(0);

      const link = screen.getByRole('link', { name: `Show ${key} overlay` });
      expect(link.closest('.lab-panel'), 'the trigger sits in the panel').not.toBeNull();
      expect(link.getAttribute('href')).toBe(href);

      // the panel keeps its two buttons; the links are not buttons
      expect(container.querySelectorAll('.lab-panel button').length).toBe(2);
      expect(container.querySelectorAll('.auth-overlay').length, 'nothing is up until asked').toBe(0);

      fireEvent.click(link);
      const sheet = container.querySelector('.auth-overlay');
      expect(sheet.getAttribute('aria-label')).toBe(name);
      expect(canvas.children.length, 'the sheet is never drawn inside the canvas').toBe(0);
      oneChecker(container, { closable: key !== 'pending' });

      // the lab shows the same words the app does
      if (key !== 'pending') {
        expect(container.querySelector('.auth-overlay-lead').textContent).toBe(RESULT_LEADS[key]);
        expect(container.querySelector('.auth-overlay-last').textContent).toBe(RESULT_MESSAGES[OPERATION][key]);
      }

      // Escape takes it down again, leaving the lab as it was
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(container.querySelectorAll('.auth-overlay').length).toBe(0);
      expect(canvas.children.length).toBe(0);
      cleanup();
    }
  });

  it('opens on the address alone, so a sheet can be shared by link', () => {
    const { container } = renderLab('/design-lab?sheet=failure');
    oneChecker(container, { closable: true });
    expect(container.querySelector('.auth-overlay').getAttribute('aria-label')).toBe('Failure overlay');

    fireEvent.click(container.querySelector('.auth-overlay-close'));
    expect(container.querySelectorAll('.auth-overlay').length).toBe(0);
  });

  it('treats an unknown sheet name as no sheet at all', () => {
    const { container } = renderLab('/design-lab?sheet=nonsense');
    expect(container.querySelectorAll('.auth-overlay').length).toBe(0);
    expect(container.querySelector('.lab-canvas').children.length).toBe(0);
  });
});
