import { Link } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import { MODULE_LABELS, MODULE_PATHS, visibleModules } from '../lib/routing';

/** BR-23: a manager holds both modules and switches between them; others see nothing here. */
export default function ModuleSwitcher({ current }) {
  const { session } = useAuth();
  const modules = visibleModules(session).filter((module) => module !== current);

  if (modules.length === 0) return null;

  return (
    <div className="switcher">
      <span className="muted small">Switch module</span>
      {modules.map((module) => (
        <Link key={module} to={MODULE_PATHS[module]} className="switch-link">
          {MODULE_LABELS[module]}
        </Link>
      ))}
    </div>
  );
}
