import PendingOverlay from './PendingOverlay';
import ResultOverlay from './ResultOverlay';
import { RESULT_MESSAGES } from '../lib/resultMessages';

/**
 * The one place a page's work shows itself: the pending sheet while the api has not answered,
 * then the good end or the bad one. The copy belongs to the operation the page named, so no page
 * writes its own sentence and no page prints a note of its own — except a refusal, where the
 * server's own line about the field it rejected is the only sentence worth showing.
 */
export default function ActionOverlays({ action, label, waiting, message, successMessage, onClose }) {
  const out = onClose ?? action.close;

  if (action.busy) {
    return <PendingOverlay label={label ?? 'Please wait.'} message={waiting ?? 'Processing your data.'} />;
  }

  if (action.done) {
    return (
      <ResultOverlay
        tone="success"
        operation={action.op}
        label={label}
        message={successMessage}
        onClose={out}
      />
    );
  }

  if (action.failure) {
    return (
      <ResultOverlay
        tone="failure"
        operation={action.op}
        label={label}
        message={message ?? RESULT_MESSAGES[action.op]?.failure}
        onClose={out}
      />
    );
  }

  return null;
}
