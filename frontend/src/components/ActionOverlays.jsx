import PendingOverlay from './PendingOverlay';
import ResultOverlay from './ResultOverlay';
import { RESULT_MESSAGES } from '../lib/resultMessages';

/** The server's own sentence stays text: a message from the api is never allowed to arrive as markup. */
const asText = (text) =>
  String(text).replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character]));

/**
 * The one place a page's work shows itself: the pending sheet while the api has not answered,
 * then the good end or the bad one. The copy belongs to the operation the page named, so no page
 * writes its own sentence and no page prints a note of its own.
 */
export default function ActionOverlays({ action, label, waiting, onClose }) {
  const out = onClose ?? action.close;

  if (action.busy) {
    return <PendingOverlay label={label ?? 'Please wait.'} message={waiting ?? 'Processing your data.'} />;
  }

  if (action.done) {
    return <ResultOverlay tone="success" operation={action.op} label={label} onClose={out} />;
  }

  if (action.failure) {
    const line = RESULT_MESSAGES[action.op]?.failure;

    return (
      <ResultOverlay
        tone="failure"
        operation={action.op}
        label={label}
        message={line}
        onClose={out}
      />
    );
  }

  return null;
}
