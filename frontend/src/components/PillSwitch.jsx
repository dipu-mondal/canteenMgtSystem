import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import './pillSwitch.css';

/**
 * A row of small pill buttons that picks what the one table under it lists: each pill its icon,
 * its label and its count, the picked one filled. Spans, not buttons, so the app's global button
 * look never reaches them. `options` are `{ key, label, icon, count }`.
 */
export default function PillSwitch({ label, options, value, onChange }) {
  return (
    <div className="pill-switch" role="tablist" aria-label={label}>
      {options.map((option) => {
        const pick = () => onChange(option.key);
        return (
          <span
            key={option.key}
            role="tab"
            tabIndex={0}
            aria-selected={value === option.key}
            className={value === option.key ? 'pill-switch-tab is-on' : 'pill-switch-tab'}
            onClick={pick}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                pick();
              }
            }}
          >
            <FontAwesomeIcon icon={option.icon} aria-hidden="true" />
            <span className="pill-switch-label">{option.label}</span>
            <span className="pill-switch-count">{option.count}</span>
          </span>
        );
      })}
    </div>
  );
}
