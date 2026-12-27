import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faXmark } from '@fortawesome/free-solid-svg-icons';

import { OverlayHead } from './OverlayShell';
import { STAFF_HINTS } from '../lib/hintSheets';

/** Keyboard activation for the icon controls, which are spans and not native inputs. */
export const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/** A row's icon action in a staff table: view, update or set the salary. */
export function RowIcon({ label, icon, onClick }) {
  return (
    <span className="row-icon" role="button" tabIndex={0} aria-label={label} title={label} onClick={onClick} onKeyDown={activate(onClick)}>
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );
}

/**
 * One unlabelled line of a staff sheet: the leading icon, then the control named by its
 * aria-label. The icon opens that field's hint sheet; it never touches the value.
 */
export function Line({ hint, icon, onHint, hints = STAFF_HINTS, children }) {
  const open = () => onHint(hint);
  return (
    <div className="field">
      <div className="field-wrap">
        <span
          className="field-icon"
          role="button"
          tabIndex={0}
          aria-label={`${hints[hint].title} help`}
          onClick={open}
          onKeyDown={activate(open)}
        >
          <FontAwesomeIcon icon={icon} aria-hidden="true" />
        </span>
        {children}
      </div>
    </div>
  );
}

/** The sheet frame Members uses: the cross, the canteen head, the title, then the body. */
export function Sheet({ label, title, wide, onClose, children }) {
  return (
    <div className="member-modal" role="dialog" aria-modal="true" aria-label={label}>
      <div className={wide ? 'member-modal-card member-modal-wide' : 'member-modal-card'}>
        <span
          className="auth-overlay-close member-modal-close"
          role="button"
          tabIndex={0}
          aria-label={`Close the ${label.toLowerCase()} sheet`}
          onClick={onClose}
          onKeyDown={activate(onClose)}
        >
          <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
        </span>
        <OverlayHead />
        <div className="member-modal-body">
          <h2 className="member-modal-title">{title}</h2>
          {children}
        </div>
      </div>
    </div>
  );
}
