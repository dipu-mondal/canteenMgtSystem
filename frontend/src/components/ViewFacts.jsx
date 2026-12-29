import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import './viewFacts.css';

/**
 * A record opened to be read, on a view sheet: the person's photo (or first letter) in a circle
 * with a dot for active or inactive, then the facts, each with its icon, its small name and its
 * value. A row with a `chip` tone prints its value as a coloured pill.
 *
 * Small (the default): the photo centred over one card of banded rows, the value on the right.
 * `wide`, for a big sheet: the photo in the centre, the full name centred under it and the
 * `caption` (the role) centred under the name, then the facts in two columns of small cards, the
 * name over the value, a long value wrapping instead of being cut.
 */
export default function ViewFacts({ name, photo, active = true, rows, wide = false, caption }) {
  const initial = String(name ?? '?').trim().charAt(0).toUpperCase() || '?';
  const avatar = (
    <span className="vf-avatar">
      {photo ? <img src={photo} alt="" /> : initial}
      <span className={active ? 'vf-dot is-on' : 'vf-dot'} />
    </span>
  );
  const value = (row) => (row.chip ? <span className={`vf-chip vf-chip--${row.chip}`}>{row.value}</span> : row.value);

  if (wide) {
    return (
      <>
        <div className="vf-hero vf-hero-wide">
          <span aria-hidden="true">{avatar}</span>
          <div className="vf-who">
            <strong>{name}</strong>
            {caption && <span>{caption}</span>}
          </div>
        </div>
        <dl className="vf-grid">
          {rows.map((row) => (
            <div key={row.label} className="vf-cell">
              <span className="vf-icon" aria-hidden="true"><FontAwesomeIcon icon={row.icon} /></span>
              <dt>{row.label}</dt>
              <dd>{value(row)}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  }

  return (
    <>
      <div className="vf-hero" aria-hidden="true">{avatar}</div>
      <dl className="facts vf-list">
        {rows.map((row) => (
          <div key={row.label}>
            <span className="vf-icon" aria-hidden="true"><FontAwesomeIcon icon={row.icon} /></span>
            <dt>{row.label}</dt>
            <dd title={typeof row.value === 'string' ? row.value : undefined}>{value(row)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
