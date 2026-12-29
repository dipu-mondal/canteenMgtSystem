import { useState } from 'react';
import { faCheck, faCopy, faIdBadge, faKey } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import './credentialsCard.css';

const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/** One line of the card: its icon, its name over its value, and a copy control. */
function Row({ icon, label, value }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      // the tick stays until the sheet closes: no timer, the sheet never changes on its own
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="cred-row">
      <span className="cred-icon" aria-hidden="true"><FontAwesomeIcon icon={icon} /></span>
      <span className="cred-text">
        <span className="cred-label">{label}</span>
        <span className="cred-value">{value}</span>
      </span>
      <span
        className={copied ? 'cred-copy is-copied' : 'cred-copy'}
        role="button"
        tabIndex={0}
        aria-label={`Copy ${label.toLowerCase()}`}
        title={copied ? 'Copied' : 'Copy'}
        onClick={copy}
        onKeyDown={activate(copy)}
      >
        <FontAwesomeIcon icon={copied ? faCheck : faCopy} aria-hidden="true" />
      </span>
    </div>
  );
}

/**
 * A handed-over login: the user id on one line and the temporary password under it, each with
 * its own copy control, so neither has to be picked out of a sentence.
 */
export default function CredentialsCard({ loginId, password }) {
  return (
    <div className="cred-card">
      <Row icon={faIdBadge} label="User ID" value={loginId} />
      <Row icon={faKey} label="Temporary password" value={password} />
    </div>
  );
}
