import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import Ribbon from './Ribbon';
import SidebarBrand from './SidebarBrand';
import SubscriptionBanner from './SubscriptionBanner';
import { APP_SLOGAN } from '../lib/branding';
import { isProfilePending, visibleModules } from '../lib/routing';
import '../pages/accountSettings.css';
import './sheetSizes.css';
import {
  faLock, faChartLine, faUsers, faCreditCard, faBell, faFileText,
  faUtensils, faHome, faShoppingBasket, faReceipt, faUserShield, faUsersGear, faBasketShopping, faMoneyBillWave,
  faUserTie, faUser, faEnvelope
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
        { to: '/super-admin/advertisements', label: 'Pop-Ups', icon: faBell },
        { to: '/super-admin/notices', label: 'Notices', icon: faFileText },
      ],
    },
  ],
  // Canteen Setup lives in the account menu at the top right (Ribbon), not in the sidebar
  ORG_ADMIN: [
    {
      label: 'Management',
      items: [
        { to: '/admin/dashboard', label: 'Overview', icon: faHome },
        { to: '/admin/members', label: 'Members Management', icon: faUsers },
        { to: '/admin/role-delegation', label: 'Role Delegation', icon: faUserShield },
        { to: '/admin/staff', label: 'Staff Management', icon: faUsersGear },
        { to: '/admin/bazar', label: 'Bazar Management', icon: faBasketShopping },
        { to: '/admin/meals', label: 'Meal Management', icon: faUtensils },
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
        { to: '/admin/advertisements', label: 'Pop-Ups', icon: faBell },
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
        { to: '/manager/meals', label: 'Meal Register', icon: faUtensils },
        { to: '/manager/bazar', label: 'Bazar', icon: faShoppingBasket },
        { to: '/manager/deposits', label: 'Deposits', icon: faCreditCard },
        { to: '/manager/fixed-costs', label: 'Fixed Costs', icon: faReceipt },
        { to: '/manager/staff', label: 'Staff Salary', icon: faMoneyBillWave },
      ],
    },
    {
      label: 'Communication',
      items: [
        { to: '/manager/notices', label: 'Notices', icon: faFileText },
        { to: '/manager/messages', label: 'Message Box', icon: faEnvelope },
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
        { to: '/member/bookings', label: 'Meal Bookings', icon: faUtensils },
        { to: '/member/ledger', label: 'My Ledger', icon: faFileText },
        { to: '/member/deposits', label: 'Deposits', icon: faCreditCard },
      ],
    },
    {
      label: 'Communication',
      items: [
        { to: '/member/notices', label: 'Notices', icon: faFileText },
        // the manager answers messages; only a member writes to the manager
        { to: '/member/messages', label: 'Message Manager', icon: faEnvelope, memberOnly: true },
      ],
    },
  ],
};

/**
 * The one entry that moves the current Manager between their two modules: on a member page it
 * opens the manager module, on a manager page it brings them back to the member (user) module.
 */
export const MODULE_SWITCH = {
  MEMBER: { label: 'Module', items: [{ to: '/manager/dashboard', label: 'Manager Module', icon: faUserTie }] },
  MANAGER: { label: 'Module', items: [{ to: '/member/dashboard', label: 'User Module', icon: faUser }] },
};

/** Whoever is the canteen's Manager right now holds both modules: the member's and the manager's. */
export function isManagerNow(session) {
  const modules = visibleModules(session);
  return session?.user?.role === 'MANAGER' && modules.includes('MANAGER') && modules.includes('MEMBER');
}

export function navGroups(module, session) {
  // the current Manager sees one module at a time, with one entry at the end to the other module
  if (isManagerNow(session) && MODULE_SWITCH[module]) {
    const own = (NAV_GROUPS[module] ?? []).map((group) => ({ ...group, items: group.items.filter((item) => !item.memberOnly) }));
    return [...own, MODULE_SWITCH[module]];
  }
  return NAV_GROUPS[module] ?? [];
}

export default function Layout({ module, children }) {
  const { session, logout } = useAuth();
  const navigate = useNavigate();
  const groups = navGroups(module, session);
  const locked = isProfilePending(session);

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-light">
      <div className="shell-body">
        <aside className="sidebar">
          <div className="sidebar-brand">
            <SidebarBrand
              logo={session?.user?.canteen_logo}
              initial={session?.user?.canteen_initial}
              name={session?.user?.canteen_name}
            />
            <h1 className="tenant-title">{session?.user?.canteen_name ?? 'Canteen'}</h1>
            <p className="tenant-slogan">{session?.user?.canteen_slogan || APP_SLOGAN}</p>
          </div>
        <div className="sidebar-divider" />
        <nav className="sidebar-nav">
          {groups.map((group, groupIndex) => (
            <div key={groupIndex} className="nav-group">
              <div className="nav-group-label">{group.label}</div>
              <div className="nav-group-items">
                {group.items.map((item, itemIndex) => locked ? (
                  // Account Settings is not saved yet: the entries show what opens next, but stay shut
                  <span
                    key={`${groupIndex}-${itemIndex}`}
                    className="sidebar-nav-link is-locked"
                    aria-disabled="true"
                    title="Save your account settings to open this"
                  >
                    <span className="nav-icon">
                      <FontAwesomeIcon icon={faLock} size="1x" />
                    </span>
                    <span className="nav-label">{item.label}</span>
                  </span>
                ) : (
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

    </div>
  );
}
