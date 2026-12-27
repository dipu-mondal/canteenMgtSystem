import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBasketShopping,
  faChartLine,
  faFileLines,
  faUserShield,
  faUsers,
  faUsersGear,
  faUtensils,
} from '@fortawesome/free-solid-svg-icons';

import { useAuth } from '../auth/AuthContext';
import DashboardAd from '../components/DashboardAd';
import PieChart from '../components/PieChart';
import { Card, ErrorNote, Stat } from '../components/ui';
import { shortDate, today } from '../lib/format';
import { useApi } from '../lib/useApi';

/** The subscription states in words. */
const SUBSCRIPTION = {
  FREE_WINDOW: 'Free window',
  ACTIVE: 'Active',
  GRACE_PERIOD: 'Grace period',
  REPORT_RESTRICTED: 'Reports restricted',
  SUSPENDED: 'Suspended',
};

/** The admin's pages, each a shortcut with its icon and a line on what it is for. */
const SHORTCUTS = [
  { to: '/admin/members', label: 'Members Management', note: 'Add members and keep them active.', icon: faUsers },
  { to: '/admin/role-delegation', label: 'Role Delegation', note: 'Pick the manager and the term.', icon: faUserShield },
  { to: '/admin/staff', label: 'Staff Management', note: 'Chefs, the bazarkari and cleaners.', icon: faUsersGear },
  { to: '/admin/bazar', label: 'Bazar Management', note: 'Items, categories and units.', icon: faBasketShopping },
  { to: '/admin/meals', label: 'Meal Management', note: 'Max meals, cut-offs and days ahead.', icon: faUtensils },
  { to: '/admin/notices', label: 'Notices', note: 'Tell the members what is new.', icon: faFileLines },
  { to: '/reports', label: 'Reports', note: 'The money, month by month.', icon: faChartLine },
];

const DAY = 24 * 60 * 60 * 1000;

/** Whole days from one YYYY-MM-DD date to another. */
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

/** The manager's term for the Members chart, in one short line: its end, or its start when open. */
function term(manager) {
  if (!manager) return 'No manager yet.';
  return manager.until ? `Manager until ${shortDate(manager.until)}.` : `Manager since ${shortDate(manager.since)}.`;
}

/** A summary card for a name: it may run longer than the card, so the whole name shows on hover. */
function NameStat({ label, value }) {
  return (
    <div className="stat stat-last">
      <span className="stat-label">{label}</span>
      <strong title={value ?? ''}>{value ?? '—'}</strong>
    </div>
  );
}

/** The subscription period as a ring: the days left against the days used, the days left in the centre. */
function SubscriptionRing({ period }) {
  const start = period?.starts_on;
  const end = period?.ends_on;
  const total = start && end ? Math.max(daysBetween(start, end), 1) : 0;
  const used = total ? Math.min(Math.max(daysBetween(start, today()), 0), total) : 0;
  const left = total - used;

  return (
    <PieChart
      title="Subscription"
      empty="No subscription period yet."
      centre={{ value: left, label: 'Days left' }}
      parts={[
        { label: 'Left', count: left, tone: 'var(--auth-accent)' },
        { label: 'Used', count: used, tone: 'var(--series-other)' },
      ]}
    />
  );
}

/**
 * The Org Admin's Overview: the canteen at a glance first, then four charts (the members by
 * status, the active staff by job, the bazar items by category and the days left of the
 * subscription), and last the shortcuts to the admin's pages. Every muted line is one short
 * sentence, and on a desktop the page fits the window.
 */
export default function AdminDashboard() {
  const { session } = useAuth();
  const { data, error } = useApi('/dashboard');

  const overview = data?.overview ?? {};
  const billing = data?.billing ?? {};
  const status = SUBSCRIPTION[billing.subscription_status] ?? '—';
  const members = overview.members ?? { active: 0, inactive: 0 };
  const manager = overview.manager ?? null;
  const period = overview.subscription ?? null;

  return (
    <div className="overview-board">
      {session && !session.setup_completed && (
        <Card title="Finish the setup" subtitle="Setup is not finished yet.">
          <Link className="members-add overview-setup" to="/admin/setup">Go to setup</Link>
        </Card>
      )}

      <Card title="Canteen at a glance" subtitle="The canteen in five numbers.">
        <ErrorNote error={error} />
        <div className="stats member-stats">
          <Stat label="Active members" value={members.active ?? 0} tone="accent" />
          <NameStat label="Manager" value={manager?.name} />
          <Stat label="Active staff" value={overview.staff?.active ?? 0} />
          <Stat label="Bazar items" value={overview.bazar?.items ?? 0} />
          <NameStat label="Subscription" value={status} />
        </div>
      </Card>

      <div className="overview-charts">
        <Card title="Members" subtitle={term(manager)}>
          <PieChart
            title="Members"
            totalLabel="Total"
            empty="No members yet."
            parts={[
              { label: 'Active', count: members.active ?? 0, tone: 'var(--auth-accent)' },
              { label: 'Inactive', count: members.inactive ?? 0, tone: 'var(--series-other)' },
            ]}
          />
        </Card>
        <Card title="Staff by job" subtitle="Active staff by job.">
          <PieChart title="Staff by job" totalLabel="Active" empty="No active staff yet." parts={overview.staff?.jobs ?? []} />
        </Card>
        <Card title="Items by category" subtitle="Bazar items by category.">
          <PieChart title="Items by category" totalLabel="Items" empty="No bazar items yet." parts={overview.bazar?.by_category ?? []} />
        </Card>
        <Card title="Subscription" subtitle={period?.ends_on ? `Until ${shortDate(period.ends_on)}.` : `${status}.`}>
          <SubscriptionRing period={period} />
        </Card>
      </div>

      <Card title="Go to" subtitle="Open any admin page.">
        <nav className="overview-links" aria-label="Shortcuts">
          {SHORTCUTS.map((shortcut) => (
            <Link key={shortcut.to} className="overview-link" to={shortcut.to}>
              <span className="overview-link-icon" aria-hidden="true"><FontAwesomeIcon icon={shortcut.icon} /></span>
              <span className="overview-link-text">
                <strong>{shortcut.label}</strong>
                <span className="muted">{shortcut.note}</span>
              </span>
            </Link>
          ))}
        </nav>
      </Card>
      <DashboardAd />
    </div>
  );
}
