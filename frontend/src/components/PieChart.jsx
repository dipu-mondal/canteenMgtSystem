import { useState } from 'react';

/** At most this many slices; anything past the fifth folds into one "Other" slice. */
const MOST = 6;
const RADIUS = 46;
const RING = 18;
const ROUND = 2 * Math.PI * RADIUS;
/** The surface gap between two slices, in the chart's own units (it draws at about 1:1). */
const GAP = 2;

/** Keeps the first five parts and sums the rest into "Other" once there are more than six. */
function fold(parts) {
  if (parts.length <= MOST) return parts;
  const rest = parts.slice(MOST - 1).reduce((sum, part) => sum + part.count, 0);
  return [...parts.slice(0, MOST - 1), { label: 'Other', count: rest, other: true }];
}

/**
 * A donut for one whole split into a few parts: each part a slice in the next categorical colour
 * (or its own tone), a 2px gap between slices, the total in the centre, and a legend that names
 * every part with its count, so no part is told by colour alone. Hovering a slice or its legend
 * row puts that part's name and count in the centre. A centre of its own ({ value, label }) stands
 * in for the total, as the days left do in the subscription ring.
 */
export default function PieChart({ title, parts, totalLabel, empty, centre }) {
  const [active, setActive] = useState(null);
  const shown = fold((parts ?? []).filter((part) => part.count > 0));
  const total = shown.reduce((sum, part) => sum + part.count, 0);
  const gap = shown.length > 1 ? GAP : 0;

  let start = 0;
  const slices = shown.map((part, index) => {
    const length = (part.count / total) * ROUND;
    const slice = {
      ...part,
      tone: part.tone ?? (part.other ? 'var(--series-other)' : `var(--series-${index + 1})`),
      drawn: Math.max(length - gap, 0.5),
      offset: start,
    };
    start += length;
    return slice;
  });

  const focus = active === null ? null : slices[active];
  const summary = `${title}: ${slices.map((part) => `${part.label} ${part.count}`).join(', ') || 'none'}.`;

  return (
    <div className="pie">
      <div className="pie-figure">
        <svg viewBox="0 0 120 120" role="img" aria-label={summary}>
          <circle className="pie-track" cx="60" cy="60" r={RADIUS} fill="none" strokeWidth={RING} />
          <g transform="rotate(-90 60 60)">
            {slices.map((part, index) => (
              <circle
                key={part.label}
                className={`pie-slice ${focus && active !== index ? 'dim' : ''}`}
                cx="60"
                cy="60"
                r={RADIUS}
                fill="none"
                stroke={part.tone}
                strokeWidth={RING}
                strokeDasharray={`${part.drawn} ${ROUND - part.drawn}`}
                strokeDashoffset={-part.offset}
                onMouseEnter={() => setActive(index)}
                onMouseLeave={() => setActive(null)}
              >
                <title>{`${part.label}: ${part.count}`}</title>
              </circle>
            ))}
          </g>
        </svg>
        <div className="pie-centre" aria-hidden="true">
          <strong className="pie-centre-value">{focus ? focus.count : (centre?.value ?? total)}</strong>
          <span className="pie-centre-label">{focus ? focus.label : (centre?.label ?? totalLabel)}</span>
        </div>
      </div>
      {slices.length === 0 ? (
        <p className="pie-empty">{empty}</p>
      ) : (
        <ul className="pie-legend">
          {slices.map((part, index) => (
            <li
              key={part.label}
              className={active === index ? 'active' : ''}
              onMouseEnter={() => setActive(index)}
              onMouseLeave={() => setActive(null)}
            >
              <span className="pie-swatch" style={{ background: part.tone }} aria-hidden="true" />
              <span className="pie-legend-label" title={part.label}>{part.label}</span>
              <span className="pie-legend-value">{part.count}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
