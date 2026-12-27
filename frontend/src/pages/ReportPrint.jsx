import { useEffect } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faPrint } from '@fortawesome/free-solid-svg-icons';

import { useAuth } from '../auth/AuthContext';
import PendingOverlay from '../components/PendingOverlay';
import TenantMark from '../components/TenantMark';
import { APP_TITLE } from '../lib/branding';
import { money, shortDate } from '../lib/format';
import {
  BALANCE_LABELS,
  BOOKING_STATUS_LABELS,
  EVENT_LABELS,
  METHOD_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
  TXN_TYPE_LABELS,
  TXN_TYPE_SHORT,
  reportByKey,
  reportsFor,
} from '../lib/reportCatalog';
import { isReportLocked, roleOf } from '../lib/routing';
import { useApi } from '../lib/useApi';

const monthLabel = (month) => {
  if (!/^\d{4}-\d{2}$/.test(month ?? '')) return month || '—';
  const [year, mon] = month.split('-').map(Number);
  return new Date(Date.UTC(year, mon - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

const sum = (rows, key) => rows.reduce((total, row) => total + Number(row[key] ?? 0), 0);
const inRange = (day, from, to) => (!from || shortDate(day) >= from) && (!to || shortDate(day) <= to);
const range = (from, to) => (from || to ? `${from || 'start'} → ${to || 'end'}` : null);

/** A YYYY-MM-DD day as "01 Jun 2026"; anything else as it came. */
const dayLabel = (day) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(day ?? '')) return day || '—';
  const [year, mon, date] = day.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, mon - 1, date)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const periodLabel = (from, to) => `${dayLabel(from)} – ${dayLabel(to)}`;

/** A tenure as "1 y 3 m 9 d", leaving out the parts that are zero. */
const tenureLabel = (tenure) => {
  if (!tenure) return '—';
  const parts = [[tenure.years, 'y'], [tenure.months, 'm'], [tenure.days, 'd']].filter(([value]) => value > 0);
  return parts.length ? parts.map(([value, unit]) => `${value} ${unit}`).join(' ') : '0 d';
};

const PERIOD_SOURCES = {
  transactions: ['/reports/transactions', { txn_type: 'type' }],
  payments: ['/reports/payments', {}],
  managers: ['/reports/managers', {}],
  'roster-changes': ['/reports/roster-changes', { event: 'event' }],
  'staff-tenure': ['/reports/staff-tenure', { staff: 'staff_id' }],
};

/** Where each report reads its figures, built from the picked options. */
function sourceFor(key, q) {
  const month = q.get('month');
  const params = new URLSearchParams();
  if (month) params.set('month', month);

  if (PERIOD_SOURCES[key]) {
    const [path, renames] = PERIOD_SOURCES[key];
    const period = new URLSearchParams({ from: q.get('from') ?? '', to: q.get('to') ?? '' });
    for (const [option, name] of Object.entries(renames)) if (q.get(option)) period.set(name, q.get(option));
    return `${path}?${period}`;
  }

  switch (key) {
    case 'summary':
    case 'statements':
    case 'bazar':
    case 'fixed-costs':
      return `/reports/canteen${params.size ? `?${params}` : ''}`;
    case 'deposits':
      if (q.get('method')) params.set('method', q.get('method'));
      if (q.get('member')) params.set('user_id', q.get('member'));
      return `/reports/deposits${params.size ? `?${params}` : ''}`;
    case 'meals':
      for (const name of ['from', 'to']) if (q.get(name)) params.set(name, q.get(name));
      if (q.get('member')) params.set('user_id', q.get('member'));
      if (q.get('booking_status')) params.set('status', q.get('booking_status'));
      return `/reports/meals${params.size ? `?${params}` : ''}`;
    case 'roster':
      return '/admin/users';
    case 'staff':
      return '/admin/staff';
    case 'my-statement':
      return '/reports/me';
    default:
      return null;
  }
}

/**
 * Turns one api answer into what the sheet prints: the period line, the filter list, and the
 * sections (a block of headline figures or a table with an optional totals row).
 */
function buildReport(key, data, q, context) {
  const people = context?.people ?? [];
  const personName = (id) => people.find((person) => String(person.id) === String(id))?.name ?? `#${id}`;
  const filters = [];
  const member = q.get('member');
  if (member) filters.push(['Member', personName(member)]);

  switch (key) {
    case 'summary': {
      const s = data.summary ?? {};
      const cash = data.cash ?? {};
      return {
        period: monthLabel(s.month_year),
        filters: [['Session status', s.status ?? '—']],
        sections: [
          {
            kind: 'figures',
            title: 'At a glance',
            items: [
              ['Members', s.member_count ?? 0],
              ['Total deposits', money(s.total_deposits)],
              ['Total payable', money(s.total_payable)],
              ['Cash in hand', money(s.cash_in_hand)],
            ],
          },
          {
            kind: 'table',
            title: 'Income and charges',
            head: ['Line', 'Amount'],
            align: ['left', 'right'],
            rows: [
              ['Deposits received', money(s.total_deposits)],
              ['Meal cost charged', money(s.total_meal_cost)],
              ['Fixed cost share charged', money(s.total_fixed_cost_share)],
              ['Carry-over credit returned', money(s.total_carry_over_credit)],
              ['Monthly fixed costs (total)', money(s.total_monthly_fixed_costs)],
            ],
            foot: ['Total payable by members', money(s.total_payable)],
          },
          {
            kind: 'table',
            title: 'Cash reconciliation',
            head: ['Line', 'Amount'],
            align: ['left', 'right'],
            rows: [
              ['Opening cash', money(cash.opening_cash)],
              ['Cash deposits', money(cash.cash_deposits)],
              ['Bazar expenses', `− ${money(cash.total_bazar_expenses)}`],
            ],
            foot: ['Cash in hand', money(cash.cash_in_hand)],
          },
        ],
      };
    }

    case 'statements': {
      const s = data.summary ?? {};
      const balance = q.get('balance');
      let rows = s.members ?? [];
      if (member) rows = rows.filter((row) => String(row.user_id) === member);
      if (balance === 'DUE') rows = rows.filter((row) => Number(row.net_balance) < 0);
      if (balance === 'CREDIT') rows = rows.filter((row) => Number(row.net_balance) >= 0);
      if (balance) filters.push(['Balance', BALANCE_LABELS[balance]]);
      return {
        period: monthLabel(s.month_year),
        filters,
        sections: [{
          kind: 'table',
          title: 'Member statements',
          head: ['Sl', 'Member', 'Opening', 'Deposits', 'Meals', 'Fixed', 'Carry-over', 'Payable', 'Net balance'],
          align: ['center', 'left', 'right', 'right', 'right', 'right', 'right', 'right', 'right'],
          rows: rows.map((row, index) => [
            index + 1, row.user_name, money(row.opening_balance), money(row.total_deposits), money(row.meal_cost),
            money(row.fixed_cost_share), money(row.carry_over_credit), money(row.total_payable),
            <strong key="net" className={Number(row.net_balance) < 0 ? 'report-due' : ''}>{money(row.net_balance)}</strong>,
          ]),
          foot: rows.length ? ['', 'Total', money(sum(rows, 'opening_balance')), money(sum(rows, 'total_deposits')), money(sum(rows, 'meal_cost')),
            money(sum(rows, 'fixed_cost_share')), money(sum(rows, 'carry_over_credit')), money(sum(rows, 'total_payable')), money(sum(rows, 'net_balance'))] : null,
          empty: 'No member matches these options.',
        }],
      };
    }

    case 'deposits': {
      const rows = data.rows ?? [];
      const t = data.totals ?? {};
      const method = q.get('method');
      if (method) filters.push(['Method', METHOD_LABELS[method]]);
      return {
        period: monthLabel(data.month_year),
        filters,
        sections: [
          {
            kind: 'figures',
            items: [['Deposits', t.count ?? 0], ['Cash', money(t.cash)], ['Online', money(t.online)], ['Total', money(t.amount)]],
          },
          {
            kind: 'table',
            title: 'Deposits',
            head: ['Sl', 'Date', 'Member', 'Method', 'Reference', 'Amount'],
            align: ['center', 'left', 'left', 'left', 'left', 'right'],
            rows: rows.map((row, index) => [
              index + 1, shortDate(row.deposited_at), row.user_name, METHOD_LABELS[row.method] ?? row.method, row.transaction_ref || '—', money(row.amount),
            ]),
            foot: rows.length ? ['', '', '', '', 'Total', money(t.amount)] : null,
            empty: 'No deposit matches these options.',
          },
        ],
      };
    }

    case 'bazar': {
      const from = q.get('from');
      const to = q.get('to');
      const rows = (data.bazar ?? []).filter((row) => inRange(row.expense_date, from, to));
      if (range(from, to)) filters.push(['Days', range(from, to)]);
      return {
        period: monthLabel(data.summary?.month_year),
        filters,
        sections: [{
          kind: 'table',
          title: 'Bazar expenses',
          head: ['Sl', 'Date', 'Items', 'Recorded by', 'Amount'],
          align: ['center', 'left', 'left', 'left', 'right'],
          rows: rows.map((row, index) => [index + 1, shortDate(row.expense_date), row.items_summary, row.recorded_by ?? '—', money(row.total_amount)]),
          foot: rows.length ? ['', '', '', 'Total', money(sum(rows, 'total_amount'))] : null,
          empty: 'No bazar expense in these days.',
        }],
      };
    }

    case 'fixed-costs': {
      const rows = data.fixed_costs ?? [];
      const meta = data.meta ?? {};
      return {
        period: monthLabel(data.summary?.month_year),
        filters: [['Days in session', meta.days_in_session ?? '—'], ['Active members today', meta.active_members ?? '—']],
        sections: [{
          kind: 'table',
          title: 'Fixed costs',
          head: ['Sl', 'Title', 'From', 'Monthly amount', 'Daily share / member'],
          align: ['center', 'left', 'left', 'right', 'right'],
          rows: rows.map((row, index) => [index + 1, row.title, shortDate(row.effective_from), money(row.monthly_amount), money(row.daily_per_member_share)]),
          foot: rows.length ? ['', 'Total', '', money(sum(rows, 'monthly_amount')), money(sum(rows, 'daily_per_member_share'))] : null,
          empty: 'No fixed cost this month.',
        }],
      };
    }

    case 'meals': {
      const rows = data.rows ?? [];
      const t = data.totals ?? {};
      const r = data.rates ?? {};
      const from = q.get('from');
      const to = q.get('to');
      const status = q.get('booking_status');
      if (range(from, to)) filters.push(['Days', range(from, to)]);
      filters.push(['Bookings', BOOKING_STATUS_LABELS[status ?? 'ACTIVE']]);
      filters.push(['Rates', `B ${money(r.breakfast)} · L ${money(r.lunch)} · D ${money(r.dinner)}`]);
      return {
        period: monthLabel(data.month_year),
        filters,
        sections: [
          {
            kind: 'figures',
            items: [['Breakfast', t.breakfast_qty ?? 0], ['Lunch', t.lunch_qty ?? 0], ['Dinner', t.dinner_qty ?? 0], ['Meal cost', money(t.cost)]],
          },
          {
            kind: 'table',
            title: 'Meals by day',
            head: ['Sl', 'Date', 'Member', 'Breakfast', 'Lunch', 'Dinner', 'Total', 'Status', 'Cost'],
            align: ['center', 'left', 'left', 'center', 'center', 'center', 'center', 'left', 'right'],
            rows: rows.map((row, index) => [
              index + 1, shortDate(row.meal_date), row.user_name, row.breakfast_qty, row.lunch_qty, row.dinner_qty, row.total_qty,
              row.status.charAt(0) + row.status.slice(1).toLowerCase(), money(row.cost),
            ]),
            foot: rows.length ? ['', '', 'Total', t.breakfast_qty, t.lunch_qty, t.dinner_qty, t.total_qty, '', money(t.cost)] : null,
            empty: 'No booking matches these options.',
          },
        ],
      };
    }

    case 'roster': {
      const role = q.get('role');
      const status = q.get('status');
      let rows = (data.users ?? []).filter((user) => user.role === 'MANAGER' || user.role === 'MEMBER');
      if (role) rows = rows.filter((user) => user.role === role);
      if (status) rows = rows.filter((user) => user.status === status);
      if (role) filters.push(['Role', ROLE_LABELS[role]]);
      if (status) filters.push(['Status', STATUS_LABELS[status]]);
      return {
        period: `As of ${shortDate(new Date().toISOString())}`,
        filters,
        sections: [{
          kind: 'table',
          title: 'Member roster',
          head: ['Sl', 'Name', 'Login ID', 'Role', 'Phone', 'Address', 'Status'],
          align: ['center', 'left', 'left', 'left', 'left', 'left', 'left'],
          rows: rows.map((user, index) => [
            index + 1, user.name, user.login_id, user.role === 'MANAGER' ? 'Manager' : 'Member', user.phone || '—', user.short_address || '—',
            user.status === 'ACTIVE' ? 'Active' : 'Inactive',
          ]),
          foot: rows.length ? ['', `${rows.length} people`, '', '', '', '', ''] : null,
          empty: 'Nobody matches these options.',
        }],
      };
    }

    case 'staff': {
      const status = q.get('status');
      let rows = data.staff ?? [];
      if (status) rows = rows.filter((person) => person.status === status);
      if (status) filters.push(['Status', STATUS_LABELS[status]]);
      return {
        period: `As of ${shortDate(new Date().toISOString())}`,
        filters,
        sections: [{
          kind: 'table',
          title: 'Staff list',
          head: ['Sl', 'Name', 'Job', 'Phone', 'Address', 'Joined', 'Status'],
          align: ['center', 'left', 'left', 'left', 'left', 'left', 'left'],
          rows: rows.map((person, index) => [
            index + 1, person.name, person.job_label, person.phone || '—', person.short_address || '—', shortDate(person.joined_on),
            person.status === 'ACTIVE' ? 'Active' : 'Inactive',
          ]),
          foot: rows.length ? ['', `${rows.length} staff`, '', '', '', '', ''] : null,
          empty: 'No staff member matches these options.',
        }],
      };
    }

    case 'transactions': {
      const rows = data.rows ?? [];
      const t = data.totals ?? {};
      const type = q.get('txn_type');
      if (type) filters.push(['Type', TXN_TYPE_LABELS[type]]);
      return {
        period: periodLabel(data.from, data.to),
        filters,
        sections: [
          {
            kind: 'figures',
            items: [['Transactions', t.count ?? 0], ['Money in', money(t.in)], ['Money out', money(t.out)], ['Net', money(t.net)]],
          },
          {
            kind: 'table',
            title: 'Transactions',
            head: ['Sl', 'Date', 'Type', 'Description', 'Method', 'Ref / by', 'In', 'Out', 'Balance'],
            align: ['center', 'left', 'left', 'left', 'left', 'left', 'right', 'right', 'right'],
            rows: rows.map((row, index) => [
              index + 1, shortDate(row.date), TXN_TYPE_SHORT[row.type] ?? row.type, row.description, row.method, row.reference || '—',
              row.in ? money(row.in) : '', row.out ? money(row.out) : '',
              <strong key="bal" className={Number(row.balance) < 0 ? 'report-due' : ''}>{money(row.balance)}</strong>,
            ]),
            foot: rows.length ? ['', '', '', '', '', 'Total', money(t.in), money(t.out), money(t.net)] : null,
            empty: 'No transaction in this period.',
          },
        ],
      };
    }

    case 'payments': {
      const rows = data.rows ?? [];
      const t = data.totals ?? {};
      return {
        period: periodLabel(data.from, data.to),
        filters,
        sections: [
          {
            kind: 'figures',
            items: [['Payments', t.count ?? 0], ['Cash', money(t.cash)], ['Online', money(t.online)], ['Total paid', money(t.amount)]],
          },
          {
            kind: 'table',
            title: 'Payment history',
            head: ['Sl', 'Paid on', 'Method', 'Reference', 'Covers', 'Amount'],
            align: ['center', 'left', 'left', 'left', 'left', 'right'],
            rows: rows.map((payment, index) => [
              index + 1, shortDate(payment.paid_at), payment.method === 'CASH' ? 'Cash' : 'Online', payment.transaction_ref || '—',
              `${shortDate(payment.period_start)} → ${shortDate(payment.period_end)}`, money(payment.amount),
            ]),
            foot: rows.length ? ['', '', '', '', 'Total', money(t.amount)] : null,
            empty: 'No payment to the software company in this period.',
          },
        ],
      };
    }

    case 'managers': {
      const rows = data.rows ?? [];
      const t = data.totals ?? {};
      const statusLabel = { CURRENT: 'Current', ENDED: 'Ended', SCHEDULED: 'Scheduled' };
      return {
        period: periodLabel(data.from, data.to),
        filters,
        sections: [
          {
            kind: 'figures',
            items: [['Managers', t.managers ?? 0], ['Terms', t.terms ?? 0], ['Current', rows.find((row) => row.status === 'CURRENT')?.name ?? '—'], ['Scheduled', rows.filter((row) => row.status === 'SCHEDULED').length]],
          },
          {
            kind: 'table',
            title: 'Manager terms',
            head: ['Sl', 'Manager', 'Phone', 'From', 'To', 'Days in period', 'Status'],
            align: ['center', 'left', 'left', 'left', 'left', 'center', 'left'],
            rows: rows.map((row, index) => [
              index + 1, row.name, row.phone || '—', shortDate(row.started_on),
              row.ended_on ? shortDate(row.ended_on) : (row.planned_end_on ? `${shortDate(row.planned_end_on)} (set)` : 'Present'),
              row.status === 'SCHEDULED' ? '—' : row.days_in_period, statusLabel[row.status] ?? row.status,
            ]),
            empty: 'No manager held the role in this period.',
          },
        ],
        note: 'Manager terms are recorded from the day this report was added; a handover before that day was not kept.',
      };
    }

    case 'roster-changes': {
      const rows = data.rows ?? [];
      const t = data.totals ?? {};
      const event = q.get('event');
      if (event) filters.push(['Event', EVENT_LABELS[event]]);
      return {
        period: periodLabel(data.from, data.to),
        filters,
        sections: [
          {
            kind: 'figures',
            items: [['Added', t.added ?? 0], ['Released', t.released ?? 0], ['Net change', t.net > 0 ? `+${t.net}` : (t.net ?? 0)], ['Events', rows.length]],
          },
          {
            kind: 'table',
            title: 'Additions and releases',
            head: ['Sl', 'Date', 'Event', 'Name', 'Login ID', 'Role', 'Phone'],
            align: ['center', 'left', 'left', 'left', 'left', 'left', 'left'],
            rows: rows.map((row, index) => [
              index + 1, shortDate(row.date),
              <strong key="event" className={row.event === 'RELEASED' ? 'report-due' : ''}>{row.event === 'ADDED' ? 'Added' : 'Released'}</strong>,
              row.name, row.login_id, row.role === 'MANAGER' ? 'Manager' : 'Member', row.phone || '—',
            ]),
            empty: 'No account was added or released in this period.',
          },
        ],
      };
    }

    case 'staff-tenure': {
      const rows = data.rows ?? [];
      const t = data.totals ?? {};
      const staffId = q.get('staff');
      if (staffId) filters.push(['Staff member', (context?.staff ?? []).find((person) => String(person.id) === staffId)?.name ?? `#${staffId}`]);
      return {
        period: periodLabel(data.from, data.to),
        filters,
        sections: [
          {
            kind: 'figures',
            items: [['Staff', t.staff ?? 0], ['Working now', rows.filter((row) => row.status === 'ACTIVE').length], ['Left', rows.filter((row) => row.status !== 'ACTIVE').length], ['Days in period', t.days_in_period ?? 0]],
          },
          {
            kind: 'table',
            title: 'Staff tenure',
            head: ['Sl', 'Name', 'Job', 'Joined', 'Left', 'Tenure', 'Days in period', 'Salary / month'],
            align: ['center', 'left', 'left', 'left', 'left', 'left', 'center', 'right'],
            rows: rows.map((row, index) => [
              index + 1, row.name, row.job_label, shortDate(row.joined_on), row.left_on ? shortDate(row.left_on) : 'Working',
              tenureLabel(row.tenure), row.days_in_period, row.monthly_salary === null ? '—' : money(row.monthly_salary),
            ]),
            empty: staffId ? 'This staff member has no record.' : 'No staff member worked here in this period.',
          },
        ],
      };
    }

    case 'my-statement': {
      const rows = data.statements ?? [];
      return {
        period: 'All sessions',
        filters,
        sections: [{
          kind: 'table',
          title: 'My statement',
          head: ['Session', 'Opening', 'Deposits', 'Meals', 'Fixed', 'Payable', 'Net balance'],
          align: ['left', 'right', 'right', 'right', 'right', 'right', 'right'],
          rows: rows.map((row) => [
            monthLabel(row.month_year), money(row.opening_balance), money(row.total_deposits), money(row.meal_cost),
            money(row.fixed_cost_share), money(row.total_payable), money(row.net_balance),
          ]),
          empty: 'Nothing yet.',
        }],
      };
    }

    default:
      return null;
  }
}

function Figures({ section }) {
  return (
    <section className="report-section">
      {section.title && <h3 className="report-section-title">{section.title}</h3>}
      <div className="report-figures">
        {section.items.map(([label, value]) => (
          <div key={label} className="report-figure">
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function ReportTable({ section }) {
  // a day (2026-12-21) never breaks over two lines
  const cls = (index, cell) => `report-${section.align?.[index] ?? 'left'}${typeof cell === 'string' && /^\d{4}-\d{2}-\d{2}/.test(cell) ? ' report-day' : ''}`;
  return (
    <section className="report-section">
      {section.title && <h3 className="report-section-title">{section.title}</h3>}
      {section.rows.length === 0 ? (
        <p className="report-empty">{section.empty ?? 'Nothing to show.'}</p>
      ) : (
        <div className="table-wrap report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>{section.head.map((cell, index) => <th key={cell} className={cls(index)}>{cell}</th>)}</tr>
            </thead>
            <tbody>
              {section.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>{row.map((cell, index) => <td key={index} className={cls(index, cell)}>{cell}</td>)}</tr>
              ))}
            </tbody>
            {section.foot && (
              <tfoot>
                <tr>{section.foot.map((cell, index) => <td key={index} className={cls(index)}>{cell}</td>)}</tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </section>
  );
}

/** The page frame around a message, when there is no report to print. */
function Notice({ title, children }) {
  return (
    <div className="report-print-page">
      <div className="report-toolbar">
        <Link to="/reports" className="report-tool"><FontAwesomeIcon icon={faArrowLeft} aria-hidden="true" /> Back to reports</Link>
      </div>
      <article className="report-paper report-paper-note">
        <h1 className="report-title">{title}</h1>
        <p>{children}</p>
      </article>
    </div>
  );
}

/**
 * The print preview: the report on an A4 sheet headed with the canteen's letterhead, the options
 * it was built with, its figures and tables, and the signature lines. The toolbar above the sheet
 * goes back to the reports or opens the browser's print dialog (where Save as PDF lives); it never
 * prints on its own. A new address (another report, other options) builds a fresh sheet, so the
 * figures of the last report never show under the next one's title.
 */
export default function ReportPrint() {
  const { pathname, search } = useLocation();
  return <ReportSheet key={`${pathname}${search}`} />;
}

function ReportSheet() {
  const { type } = useParams();
  const [query] = useSearchParams();
  const { session } = useAuth();
  const role = roleOf(session);
  const report = reportByKey(type);
  const allowed = Boolean(report) && reportsFor(role).some((item) => item.key === type);
  const locked = isReportLocked(session);
  const ready = allowed && !locked;

  const { data, error } = useApi(sourceFor(type, query), ready);
  const { data: context, loading: contextLoading } = useApi('/reports/context', ready);

  const built = data ? buildReport(type, data, query, context) : null;

  useEffect(() => {
    if (!report) return undefined;
    const before = document.title;
    // the browser names a saved PDF after the page title
    document.title = `${report.title} – ${built?.period ?? ''}`.trim();
    return () => { document.title = before; };
  }, [report, built?.period]);

  if (!report) return <Notice title="Unknown report">That report does not exist. Go back and pick one of the tiles.</Notice>;
  if (!allowed) return <Notice title="Not available">This report is not open to your account.</Notice>;
  if (locked) return <Notice title="Reports are locked">Renew the subscription to print reports again.</Notice>;
  if (error) return <Notice title={`${report.title} report`}>{error.message}</Notice>;
  if (!built || contextLoading) return <PendingOverlay label="Please wait." message="Generating the report." />;

  const canteen = context?.canteen ?? {};
  const user = session?.user ?? {};
  const name = canteen.name ?? user.canteen_name ?? 'Canteen';
  const address = [canteen.address, canteen.area].filter(Boolean).join(', ');
  const contact = [canteen.phone, canteen.email].filter(Boolean).join(' · ');
  const generatedAt = new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const by = role === 'ORG_ADMIN' ? 'Org Admin' : (user.name ?? 'Manager');

  return (
    <div className="report-print-page">
      <div className="report-toolbar">
        <Link to="/reports" className="report-tool"><FontAwesomeIcon icon={faArrowLeft} aria-hidden="true" /> Back to reports</Link>
        <span className="report-toolbar-title">Print preview · {report.title}</span>
        <button type="button" className="report-tool report-tool-print" onClick={() => window.print()}>
          <FontAwesomeIcon icon={faPrint} aria-hidden="true" /> Print
        </button>
      </div>

      <article className="report-paper" aria-label={`${report.title} report`}>
        <header className="report-letterhead">
          <TenantMark logo={canteen.logo ?? user.canteen_logo} initial={user.canteen_initial} name={name} size="report" />
          <div className="report-letterhead-text">
            <p className="report-org">{name}</p>
            {canteen.slogan && <p className="report-slogan">{canteen.slogan}</p>}
            {address && <p className="report-contact">{address}</p>}
            {contact && <p className="report-contact">{contact}</p>}
          </div>
        </header>

        <div className="report-heading">
          <h1 className="report-title">{report.title} Report</h1>
          <p className="report-period">{built.period}</p>
        </div>

        <dl className="report-meta">
          {built.filters.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
          <div><dt>Generated on</dt><dd>{generatedAt}</dd></div>
          <div><dt>Generated by</dt><dd>{by}</dd></div>
        </dl>

        {built.sections.map((section, index) => (
          section.kind === 'figures'
            ? <Figures key={index} section={section} />
            : <ReportTable key={index} section={section} />
        ))}

        {built.note && <p className="report-note">{built.note}</p>}

        <footer className="report-signatures">
          <div><span />Prepared by</div>
          <div><span />Manager</div>
          <div><span />Org Admin</div>
        </footer>

        <p className="report-footline">{APP_TITLE} · computer-generated report · {generatedAt}</p>
      </article>
    </div>
  );
}
