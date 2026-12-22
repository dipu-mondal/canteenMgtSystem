import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Fragment } from 'react';

import BrandMark from './BrandMark';
import { APP_SLOGAN, APP_TITLE } from '../lib/branding';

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
  const parts = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [clean];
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
 * The one modal every sheet in the app is built on: the app's own head (logo, title, slogan over
 * a grey rule) above a centred body, and — only when the sheet can be left — the single cross in
 * the top right corner. A sheet that is waiting on the api passes no onClose, so it offers no way
 * out and nothing to press twice.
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

        <div className="auth-overlay-head">
          <BrandMark />
          <p className="auth-app-title">{APP_TITLE}</p>
          <p className="slogan">{APP_SLOGAN}</p>
        </div>

        <div className="auth-overlay-body">{children}</div>
      </div>
    </div>
  );
}
