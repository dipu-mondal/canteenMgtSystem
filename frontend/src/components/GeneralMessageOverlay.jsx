import { faInfoCircle } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import OverlayShell from './OverlayShell';

/**
 * The one general message sheet the app shows on its own: a stand-alone note that belongs to
 * no form, so it carries only a cross to close it.
 */
export default function GeneralMessageOverlay({
  tone = 'info',
  title = 'Information',
  message = 'System is processing data.<br/>Please wait for completion.',
  onClose,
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
      <p dangerouslySetInnerHTML={{ __html: message }} />
    </OverlayShell>
  );
}
