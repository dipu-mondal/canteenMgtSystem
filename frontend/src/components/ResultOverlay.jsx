import { faCircleCheck, faCircleXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import OverlayShell, { SheetLine } from './OverlayShell';
import { RESULT_LEADS, RESULT_MESSAGES } from '../lib/resultMessages';

/**
 * The two ends of a form's wait, in the same shell as the pending sheet: the good end and the
 * bad one. The word at the top (SUCCESS ! / FAILED !) is always the same; the line under the
 * icon belongs to the work that finished, so the caller names it with `operation` and the copy
 * comes from resultMessages.js. Both carry the single cross in the corner, because by then
 * there is nothing left to run — the request has already answered.
 */
const TONES = {
  success: { icon: faCircleCheck, label: 'Success', color: 'var(--auth-accent)' },
  failure: { icon: faCircleXmark, label: 'Failure', color: 'var(--auth-error)' },
};

export default function ResultOverlay({ tone = 'success', operation, label, lead, message, onClose }) {
  const result = TONES[tone];
  if (!result) {
    throw new Error(`ResultOverlay: unknown tone "${tone}", expected "success" or "failure"`);
  }

  // a result sheet is the end of a wait, so it always offers the cross: without it the page
  // would be a dead end, and a control that does nothing is worse than a loud mistake
  if (typeof onClose !== 'function') {
    throw new Error('ResultOverlay: onClose is required, it is the only way out of the sheet');
  }

  const line = message ?? RESULT_MESSAGES[operation]?.[tone];
  if (!line) {
    throw new Error(
      `ResultOverlay: no ${tone} message for the work "${operation}", add it to resultMessages.js or pass message`,
    );
  }

  return (
    <OverlayShell label={label ?? result.label} onClose={onClose}>
      <p>{lead ?? RESULT_LEADS[tone]}</p>
      <FontAwesomeIcon icon={result.icon} size="xl" color={result.color} />
      <SheetLine>{line}</SheetLine>
    </OverlayShell>
  );
}
