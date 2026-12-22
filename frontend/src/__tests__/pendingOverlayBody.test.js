// @vitest-environment jsdom
// The modal body of the pending sheet, top to bottom: the word please, a small spinner, and the
// line that says what the wait is for. Each of the three is centred, and the gaps between them
// are 5px.
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import PendingOverlay from '../components/PendingOverlay';

function renderSheet() {
  const { container } = render(h(PendingOverlay, { label: 'Verifying login' }));
  return { container, dialog: container.querySelector('.auth-overlay'), body: container.querySelector('.auth-overlay-body') };
}

/** The checker: the body holds three parts in order, all centred on one column. */
function oneChecker(body) {
  const parts = [...body.children];
  expect(parts.length, 'the body holds the lead, the spinner and the last line').toBe(3);

  expect(parts[0].tagName, 'a line of text first').toBe('P');
  expect(parts[0].textContent).toBe('Please wait.');
  expect(parts[1].tagName.toLowerCase(), 'the spinner second').toBe('svg');
  expect(parts[2].tagName, 'the closing line last').toBe('P');
  expect(parts[2].textContent).toBe('Your data is being processing.');

  expect(body.style.alignItems, 'the column is centred').toBe('center');
  expect(body.style.justifyContent, 'and centred down the sheet').toBe('center');
  expect(body.style.fontSize, 'the body reads at 13px').toBe('13px');
}

afterEach(cleanup);

describe('the pending sheet body', () => {
  it('opens with Please wait. — centred, 13px, 5px clear above and below', () => {
    const { body } = renderSheet();
    oneChecker(body);

    const lead = body.children[0];
    expect(lead.style.textAlign, 'centred').toBe('center');
    expect(lead.style.fontSize, '13px').toBe('13px');
    expect(lead.style.marginTop, '5px clear of the head rule').toBe('5px');
    expect(lead.style.marginBottom, '5px clear of the spinner').toBe('5px');

    // it sits above the spinner, never beside it
    expect(lead.nextElementSibling.tagName.toLowerCase()).toBe('svg');
  });

  it('keeps the spinner small and 5px off the line under it', () => {
    const { body } = renderSheet();
    oneChecker(body);

    const spinner = body.children[1];
    expect(spinner.style.marginBottom, '5px above the closing line').toBe('5px');

    // 2x, not the 3x it used to be: a small spinner, and it still turns
    expect(spinner.getAttribute('data-icon'), 'the faSpinner mark').toBe('spinner');
    expect(spinner.getAttribute('data-prefix'), 'solid').toBe('fas');
    expect(spinner.classList.contains('fa-2x'), 'one step down from 3x').toBe(true);
    expect(spinner.classList.contains('fa-3x'), 'never the big 3x it used to be').toBe(false);
    expect([...spinner.classList].filter((name) => /^fa-\dx$/.test(name)), 'exactly one size class').toHaveLength(1);
    expect(spinner.classList.contains('fa-spin'), 'still turning').toBe(true);
  });

  it('closes with the line the waiting user reads last, centred at 13px', () => {
    const { body } = renderSheet();
    oneChecker(body);

    const last = body.children[2];
    expect(last.style.textAlign, 'centred').toBe('center');
    expect(last.style.fontSize, '13px').toBe('13px');
    expect(last.style.margin, 'no pad of its own beyond the spinner gap').toBe('0px');
  });

  it('carries the same three parts on every form that shows it, and no control', () => {
    const { dialog, body } = renderSheet();
    oneChecker(body);

    expect(dialog.querySelectorAll('button, input, select, textarea, a').length, 'nothing to press').toBe(0);
    expect(dialog.querySelectorAll('.auth-overlay-body svg').length, 'one spinner, not two').toBe(1);
  });

  it('spaces the three parts by their own 5px margins, and the column adds none on top', () => {
    const { body } = renderSheet();
    oneChecker(body);

    // the pending body turns the shared column gap off so a 5px margin is not doubled into 10px
    expect(body.classList.contains('auth-overlay-body--pending'), 'the pending body modifier').toBe(true);
    // and its lead line is the one the stylesheet knows, so the two never drift apart
    expect(body.children[0].classList.contains('auth-overlay-lead'), 'the lead line class').toBe(true);
    expect(readFileSync(resolve(process.cwd(), 'src', 'index.css'), 'utf8'), 'the lead rule').toMatch(
      /\.auth-overlay-lead\s*\{[^}]*font-size:\s*13px[^}]*text-align:\s*center[^}]*\}/,
    );
    const css = readFileSync(resolve(process.cwd(), 'src', 'index.css'), 'utf8');
    expect(css, 'the modifier zeroes the shared column gap').toMatch(
      /\.auth-overlay-body--pending\s*\{[^}]*gap:\s*0\s*;/,
    );
    // and the shared body keeps its own 5px gap for the help sheet
    expect(css, 'the help sheet keeps its gap').toMatch(/\.auth-overlay-body\s*\{[^}]*gap:\s*5px;/);
  });
});
