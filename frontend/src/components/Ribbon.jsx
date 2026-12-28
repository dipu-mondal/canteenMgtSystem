import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import TenantMark from './TenantMark';
import '../pages/accountSettings.css';
import { faClock, faGear, faRightFromBracket, faChevronDown, faUserGear } from '@fortawesome/free-solid-svg-icons';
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

/** Pages opened from the account menu rather than the sidebar, so the ribbon can still name them. */
const MENU_PAGES = {
  '/admin/setup': 'Canteen Setup',
  '/member/account': 'Account Settings',
};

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
    groups.flatMap((group) => group.items).find((item) => item.to === pathname)?.label
    ?? MENU_PAGES[pathname]
    ?? 'Canteen';
  const accountName = session?.user?.canteen_name ?? 'Canteen';
  // the greeting and the mark beside the account menu both name the signed-in user, never the
  // canteen; an org admin is not a person but the organization itself, so that one reads
  // ORG ADMIN instead of a name
  const accountLabel = session?.user?.role === 'ORG_ADMIN' ? 'ORG ADMIN' : (session?.user?.name || accountName);
  // the picture beside the page name and in the account capsule: the Org Admin is the canteen
  // itself, so it wears the canteen logo; a Member or Manager is a person, so it wears their own
  // photo, and while there is none the first letter of their name
  const role = session?.user?.role;
  const personal = role === 'MEMBER' || role === 'MANAGER';
  const personName = session?.user?.name || accountName;
  const mark = personal
    ? {
        logo: session?.user?.photo ?? null,
        initial: personName.trim().charAt(0).toUpperCase() || '.',
        name: personName,
        label: `${personName} photo`,
        photo: true,
      }
    : {
        logo: session?.user?.canteen_logo,
        initial: session?.user?.canteen_initial,
        name: accountName,
      };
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

  const openSetup = () => {
    setMenuOpen(false);
    navigate('/admin/setup');
  };

  const openAccount = () => {
    setMenuOpen(false);
    navigate('/member/account');
  };

  const handleSignOut = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="ribbon">
      <div className="ribbon-id">
        <TenantMark {...mark} size="ribbon" />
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
            <TenantMark {...mark} size="small" />
            <span className="ribbon-account-name">{accountLabel}</span>
            <FontAwesomeIcon icon={faChevronDown} className="ribbon-account-chevron" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div className="ribbon-menu" role="menu">
              {session?.user?.role === 'ORG_ADMIN' && (
                <button type="button" role="menuitem" className="ribbon-menu-item" onClick={openSetup}>
                  <FontAwesomeIcon icon={faGear} aria-hidden="true" />
                  Canteen Setup
                </button>
              )}
              {(session?.user?.role === 'MEMBER' || session?.user?.role === 'MANAGER') && (
                <button type="button" role="menuitem" className="ribbon-menu-item" onClick={openAccount}>
                  <FontAwesomeIcon icon={faUserGear} aria-hidden="true" />
                  Account Settings
                </button>
              )}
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