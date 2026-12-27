import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Fragment } from 'react';

import BrandMark from './BrandMark';
import TenantMark from './TenantMark';
import { useOptionalAuth } from '../auth/AuthContext';
import { APP_SLOGAN, APP_TITLE, sheetBrand } from '../lib/branding';

/** Keyboard activation for the icon controls, which are spans and not native inputs. */
const activate = (action) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
};

/** The sentences of one body line, in order: a full stop, a question mark or a shout ends one. */
export function splitSentences(text) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean === '') return [];
  // a full stop only ends a sentence when a space or the end of the line follows it, so a login id
  // like "nadia.islam" stays in one piece instead of being cut at its dot. Walked by hand: a regex
  // that backtracks over such a dot drops the words between them.
  const parts = [];
  let current = '';
  for (let index = 0; index < clean.length; index += 1) {
    current += clean[index];
    if (!'.!?'.includes(clean[index])) continue;
    while (index + 1 < clean.length && '.!?'.includes(clean[index + 1])) {
      index += 1;
      current += clean[index];
    }
    const next = clean[index + 1];
    if (next === undefined || next === ' ') {
      parts.push(current);
      current = '';
    }
  }
  if (current !== '') parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

/**
 * The last line of a sheet's body: one sentence to a line, never two. Each sentence is its own
 * row, centred; a line that holds a single sentence is printed exactly as it was handed over.
 */
export function SheetLine({ children }) {
  const sentences = splitSentences(children);

  return (
    <p>
      {sentences.map((sentence, index) => (
        <Fragment key={`${index}-${sentence}`}>
          {index > 0 ? (
            <>
              <br />{' '}
            </>
          ) : null}
          {sentence}
        </Fragment>
      ))}
    </p>
  );
}

/**
 * The head every sheet in the app opens on, over its grey rule: while a canteen is signed in it
 * is that canteen — its own logo, its name, its slogan — and while the visitor is at the portal
 * it is the app itself. The two are the same three lines in the same order, so a sheet reads the
 * same wherever it is opened.
 */
export function OverlayHead() {
  const brand = sheetBrand(useOptionalAuth()?.session);

  return (
    <div className="auth-overlay-head">
      {brand ? (
        <>
          <TenantMark logo={brand.logo} initial={brand.initial} name={brand.name} size="overlay" />
          <p className="auth-app-title">{brand.name}</p>
          <p className="slogan">{brand.slogan}</p>
        </>
      ) : (
        <>
          <BrandMark />
          <p className="auth-app-title">{APP_TITLE}</p>
          <p className="slogan">{APP_SLOGAN}</p>
        </>
      )}
    </div>
  );
}

/**
 * The one modal every sheet in the app is built on: the brand head above a centred body, and —
 * only when the sheet can be left — the single cross in the top right corner. A sheet that is
 * waiting on the api passes no onClose, so it offers no way out and nothing to press twice.
 */
export default function OverlayShell({ label, onClose, children }) {
  return (
    <div className="auth-overlay" role="dialog" aria-modal="true" aria-label={label}>
      <div className="auth-overlay-card">
        {onClose && (
          <span
            className="auth-overlay-close"
            role="button"
            tabIndex={0}
            aria-label="Close"
            onClick={onClose}
            onKeyDown={activate(onClose)}
          >
            <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
          </span>
        )}

        <OverlayHead />

        <div className="auth-overlay-body">{children}</div>
      </div>
    </div>
  );
}