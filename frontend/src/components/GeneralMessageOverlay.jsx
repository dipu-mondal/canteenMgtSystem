import { faInfoCircle } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import OverlayShell, { SheetLine } from './OverlayShell';

/**
 * The one general message sheet the app shows on its own: a stand-alone note that belongs to
 * no form, so it carries only a cross to close it.
 */
export default function GeneralMessageOverlay({
  tone = 'info',
  title = 'Information',
  message = 'System is processing data. Please wait for completion.',
  onClose,
  children,
}) {
  if (tone !== 'info') {
    throw new Error(`GeneralMessageOverlay: unknown tone "${tone}", expected "info"`);
  }

  if (typeof onClose !== 'function') {
    throw new Error('GeneralMessageOverlay: onClose is required');
  }

  return (
    <OverlayShell label={title} onClose={onClose}>
      <p>{title}</p>
      <FontAwesomeIcon icon={faInfoCircle} size="xl" color="var(--auth-accent)" />
      {/* details the sheet carries beside its line, such as a handed-over login */}
      {children}
      <SheetLine>{message}</SheetLine>
    </OverlayShell>
  );
}
