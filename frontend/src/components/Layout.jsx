import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import AdOverlayQueue from './AdOverlayQueue';
import ModuleSwitcher from './ModuleSwitcher';
import Ribbon from './Ribbon';
import SubscriptionBanner from './SubscriptionBanner';
import TenantMark from './TenantMark';
import { APP_SLOGAN } from '../lib/branding';
import {
  faGear, faChartLine, faUsers, faCreditCard, faBell, faFileText,
  faUtensils, faHome, faCalendar, faShoppingBasket, faReceipt
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

const NAV_GROUPS = {
  SUPER_ADMIN: [
    {
      label: 'Platform',
      items: [
        { to: '/super-admin/dashboard', label: 'Overview', icon: faHome },
        { to: '/super-admin/canteens', label: 'Organizations', icon: faUsers },
        { to: '/super-admin/revenue', label: 'Revenue', icon: faChartLine },
        { to: '/super-admin/advertisements', label: 'Pop-ups', icon: faBell },
        { to: '/super-admin/notices', label: 'Notices', icon: faFileText },
      ],
    },
  ],
  ORG_ADMIN: [
    {
      label: 'Canteen',
      items: [
        { to: '/admin/setup', label: 'Canteen setup', icon: faGear },
      ],
    },
    {
      label: 'Management',
      items: [
        { to: '/admin/dashboard', label: 'Overview', icon: faHome },
        { to: '/admin/sessions', label: 'Monthly sessions', icon: faCalendar },
        { to: '/admin/members', label: 'Members', icon: faUsers },
      ],
    },
    {
      label: 'Billing',
      items: [
        { to: '/admin/billing', label: 'Subscription', icon: faCreditCard },
      ],
    },
    {
      label: 'Communication',
      items: [
        { to: '/admin/advertisements', label: 'Pop-ups', icon: faBell },
        { to: '/admin/notices', label: 'Notices', icon: faFileText },
      ],
    },
    {
      label: 'Reports',
      items: [
        { to: '/reports', label: 'Reports', icon: faFileText },
      ],
    },
  ],
  MANAGER: [
    {
      label: 'Daily Operations',
      items: [
        { to: '/manager/dashboard', label: 'Overview', icon: faHome },
        { to: '/manager/meals', label: 'Meal register', icon: faUtensils },
        { to: '/manager/bazar', label: 'Bazar', icon: faShoppingBasket },
        { to: '/manager/deposits', label: 'Deposits', icon: faCreditCard },
        { to: '/manager/fixed-costs', label: 'Fixed costs', icon: faReceipt },
      ],
    },
    {
      label: 'Communication',
      items: [
        { to: '/manager/notices', label: 'Notices', icon: faFileText },
      ],
    },
    {
      label: 'Reports',
      items: [
        { to: '/reports', label: 'Reports', icon: faFileText },
      ],
    },
  ],
  MEMBER: [
    {
      label: 'My Canteen',
      items: [
        { to: '/member/dashboard', label: 'Overview', icon: faHome },
        { to: '/member/bookings', label: 'Meal bookings', icon: faUtensils },
        { to: '/member/ledger', label: 'My ledger', icon: faFileText },
        { to: '/member/deposits', label: 'Deposits', icon: faCreditCard },
      ],
    },
    {
      label: 'Communication',
      items: [
        { to: '/member/notices', label: 'Notices', icon: faFileText },
      ],
    },
  ],
};

function navGroups(module) {
  return NAV_GROUPS[module] ?? [];
}

export default function Layout({ module, children }) {
  const { session, logout } = useAuth();
  const navigate = useNavigate();
  const groups = navGroups(module);

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-light">
      <div className="shell-body">
        <aside className="sidebar">
        <div className="sidebar-brand">
          <TenantMark
            logo={session?.user?.canteen_logo}
            initial={session?.user?.canteen_initial}
            name={session?.user?.canteen_name}
          />
          <div className="tenant-info">
            <h1 className="tenant-title">{session?.user?.canteen_name ?? 'Canteen'}</h1>
            <p className="tenant-slogan">{session?.user?.canteen_slogan || APP_SLOGAN}</p>
          </div>
        </div>
        <div className="sidebar-divider" />
        <nav className="sidebar-nav">
          {groups.map((group, groupIndex) => (
            <div key={groupIndex} className="nav-group">
              <div className="nav-group-label">{group.label}</div>
              <div className="nav-group-items">
                {group.items.map((item, itemIndex) => (
                  <NavLink
                    key={`${groupIndex}-${itemIndex}`}
                    to={item.to}
                    className={({ isActive }) => `sidebar-nav-link${isActive ? ' active' : ''}`}
                  >
                    <span className="nav-icon">
                      <FontAwesomeIcon icon={item.icon} size="1x" />
                    </span>
                    <span className="nav-label">{item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <button type="button" className="ghost sign-out" onClick={handleSignOut} hidden>
          Sign out
        </button>
      </aside>

      <main className="content">
        <Ribbon groups={groups} />
        <SubscriptionBanner session={session} />
        {children ?? <Outlet />}
      </main>
      </div>

      <AdOverlayQueue ads={session?.ads} />
    </div>
  );
}
