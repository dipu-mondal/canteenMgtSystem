import { faSpinner } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import OverlayShell, { SheetLine } from './OverlayShell';

/**
 * The pending sheet a form shows while the api has not answered yet: the app's own head above
 * the word please, a small spinner, and the line the patient user reads last. It is the same
 * sheet on every form, and it carries no control, so a request that is already on its way is
 * never sent twice.
 */
export default function PendingOverlay({ label = 'Processing', message = 'Processing your data.' }) {
  return (
    <OverlayShell label={label}>
      <p>Please wait.</p>
      <FontAwesomeIcon icon={faSpinner} size="xl" spin color="var(--auth-accent)" />
      <SheetLine>{message}</SheetLine>
    </OverlayShell>
  );
}
