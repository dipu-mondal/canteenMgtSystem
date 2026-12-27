import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import TenantMark from './TenantMark';
import { faClock, faRightFromBracket, faChevronDown } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

/** The clock at the right of the ribbon: hours, minutes and seconds, ticking every second. */
function Clock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

  return (
    <div className="ribbon-pill">
      <FontAwesomeIcon icon={faClock} className="ribbon-pill-icon" aria-hidden="true" />
      <time className="ribbon-pill-text" dateTime={now.toISOString()}>{time}</time>
    </div>
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * The bar across the top of every signed-in page: the page's own name over a greeting on the
 * left, the pending count in the middle, and the clock with the account menu on the right. For
 * an org admin the account mark is the canteen's logo, because the administrator is the
 * organization and not a person.
 */
export default function Ribbon({ groups }) {
  const { session, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const pageName =
    groups.flatMap((group) => group.items).find((item) => item.to === pathname)?.label ?? 'Canteen';
  const accountName = session?.user?.canteen_name ?? 'Canteen';
  // the greeting and the mark beside the account menu both name the signed-in user, never the
  // canteen; an org admin is not a person but the organization itself, so that one reads
  // ORG ADMIN instead of a name
  const accountLabel = session?.user?.role === 'ORG_ADMIN' ? 'ORG ADMIN' : (session?.user?.name || accountName);
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const handleSignOut = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="ribbon">
      <div className="ribbon-id">
        <TenantMark
          logo={session?.user?.canteen_logo}
          initial={session?.user?.canteen_initial}
          name={accountName}
          size="ribbon"
        />
        <div className="ribbon-id-text">
          <h2 className="ribbon-title">{pageName}</h2>
          <p className="ribbon-greeting">{greeting()}, {accountLabel} · {today}</p>
        </div>
      </div>

      <div className="ribbon-right">
        <Clock />

        <div className="ribbon-account" ref={menuRef}>
          <button
            type="button"
            className="ribbon-account-btn"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <TenantMark
              logo={session?.user?.canteen_logo}
              initial={session?.user?.canteen_initial}
              name={accountName}
              size="small"
            />
            <span className="ribbon-account-name">{accountLabel}</span>
            <FontAwesomeIcon icon={faChevronDown} className="ribbon-account-chevron" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div className="ribbon-menu" role="menu">
              <button type="button" role="menuitem" className="ribbon-menu-item" onClick={handleSignOut}>
                <FontAwesomeIcon icon={faRightFromBracket} aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}