import {
  faBasketShopping,
  faChartPie,
  faCreditCard,
  faFileInvoiceDollar,
  faMoneyBillWave,
  faReceipt,
  faUserTie,
  faUsers,
  faUsersGear,
  faUtensils,
} from '@fortawesome/free-solid-svg-icons';

/**
 * Every report the Reports page offers. Each one is a tile on the page; pressing it opens the
 * options sheet with the fields listed here, and Generate report opens the print preview at
 * /reports/print/<key> with the picked options in the query string.
 *
 *   roles   who sees the tile (the manager shares the page but not the admin-only lists)
 *   fields  the options the sheet asks for, in order
 */
export const REPORT_GROUPS = [
  { key: 'finance', label: 'Financial reports', note: 'Money in and money out for one monthly session.' },
  { key: 'operations', label: 'Operations reports', note: 'Meals served and the people who run the canteen.' },
  { key: 'billing', label: 'Billing reports', note: 'What the canteen paid to the software company.' },
];

export const REPORTS = [
  {
    key: 'summary',
    group: 'finance',
    title: 'Monthly Summary',
    blurb: 'Deposits, meal cost, fixed share, bazar and cash in hand for a month.',
    icon: faChartPie,
    roles: ['ORG_ADMIN', 'MANAGER'],
    fields: ['month'],
  },
  {
    key: 'statements',
    group: 'finance',
    title: 'Member Statements',
    blurb: 'Each member’s opening, deposits, payable and net balance.',
    icon: faFileInvoiceDollar,
    roles: ['ORG_ADMIN', 'MANAGER'],
    fields: ['month', 'member', 'balance'],
  },
  {
    key: 'deposits',
    group: 'finance',
    title: 'Deposits',
    blurb: 'Every cash and online deposit with its reference.',
    icon: faMoneyBillWave,
    roles: ['ORG_ADMIN', 'MANAGER'],
    fields: ['month', 'member', 'method'],
  },
  {
    key: 'bazar',
    group: 'finance',
    title: 'Bazar Expenses',
    blurb: 'What was bought, on which day, for how much.',
    icon: faBasketShopping,
    roles: ['ORG_ADMIN', 'MANAGER'],
    fields: ['month', 'from', 'to'],
  },
  {
    key: 'fixed-costs',
    group: 'finance',
    title: 'Fixed Costs',
    blurb: 'Monthly fixed costs and the daily share per member.',
    icon: faReceipt,
    roles: ['ORG_ADMIN', 'MANAGER'],
    fields: ['month'],
  },
  {
    key: 'meals',
    group: 'operations',
    title: 'Meals',
    blurb: 'Breakfast, lunch and dinner per member per day, with cost.',
    icon: faUtensils,
    roles: ['ORG_ADMIN', 'MANAGER'],
    fields: ['month', 'from', 'to', 'member', 'booking_status'],
  },
  {
    key: 'roster',
    group: 'operations',
    title: 'Member Roster',
    blurb: 'Everyone on the canteen roster with role, phone and status.',
    icon: faUsers,
    roles: ['ORG_ADMIN'],
    fields: ['role', 'status'],
  },
  {
    key: 'staff',
    group: 'operations',
    title: 'Staff List',
    blurb: 'Chefs, bazarkari, cleaners and other staff.',
    icon: faUsersGear,
    roles: ['ORG_ADMIN'],
    fields: ['status'],
  },
  {
    key: 'my-statement',
    group: 'finance',
    title: 'My Statement',
    blurb: 'Your own balance across every session.',
    icon: faUserTie,
    roles: ['MANAGER'],
    fields: [],
  },
  {
    key: 'payments',
    group: 'billing',
    title: 'Subscription Payments',
    blurb: 'Each payment to the software company and what it covers.',
    icon: faCreditCard,
    roles: ['ORG_ADMIN'],
    fields: ['from', 'to'],
  },
];

export const reportByKey = (key) => REPORTS.find((report) => report.key === key) ?? null;

export const reportsFor = (role) => REPORTS.filter((report) => report.roles.includes(role));

/** The picks each field starts on, so Generate report works without touching a thing. */
export function defaultOptions(report, months) {
  const options = {};
  for (const field of report.fields) {
    if (field === 'month') options.month = months[0]?.month_year ?? '';
    else if (field === 'member') options.member = '';
    else if (field === 'from' || field === 'to') options[field] = '';
    else if (field === 'method') options.method = 'ALL';
    else if (field === 'balance') options.balance = 'ALL';
    else if (field === 'booking_status') options.booking_status = 'ACTIVE';
    else if (field === 'role') options.role = 'ALL';
    else if (field === 'status') options.status = 'ALL';
  }
  return options;
}

/** The options as a query string: empty picks and "all" picks stay out of the address. */
export function optionsQuery(options) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) {
    if (value === '' || value === null || value === undefined || value === 'ALL') continue;
    params.set(key, value);
  }
  return params.toString();
}

export const METHOD_LABELS = { ALL: 'All methods', CASH: 'Cash', ONLINE_MFS: 'Online (MFS)' };
export const BALANCE_LABELS = { ALL: 'All balances', DUE: 'Due only', CREDIT: 'In credit only' };
export const BOOKING_STATUS_LABELS = {
  ACTIVE: 'Counted (pending + accepted)',
  ACCEPTED: 'Accepted only',
  PENDING: 'Pending only',
  CANCELLED: 'Cancelled only',
  ALL: 'Every booking',
};
export const ROLE_LABELS = { ALL: 'Managers and members', MANAGER: 'Manager', MEMBER: 'Members' };
export const STATUS_LABELS = { ALL: 'Active and inactive', ACTIVE: 'Active only', INACTIVE: 'Inactive only' };

/** The hint sheet each option's leading icon opens. */
export const REPORT_HINTS = {
  month: {
    title: 'HINT FOR MONTH',
    points: ['The monthly session the report reads', 'Newest month first', 'A closed month prints its final figures'],
  },
  member: {
    title: 'HINT FOR MEMBER',
    points: ['Leave it on Everyone for the whole canteen', 'Pick one name for that person only', 'Managers and members are listed'],
  },
  from: {
    title: 'HINT FOR FROM DATE',
    points: ['The first day the report includes', 'Leave it empty to start at the beginning', 'Must not be after the To date'],
  },
  to: {
    title: 'HINT FOR TO DATE',
    points: ['The last day the report includes', 'Leave it empty to run to the end', 'Must not be before the From date'],
  },
  method: {
    title: 'HINT FOR METHOD',
    points: ['Cash is recorded by the manager', 'Online is paid through mobile banking', 'Pick All methods for both'],
  },
  balance: {
    title: 'HINT FOR BALANCE',
    points: ['Due lists the members who owe the canteen', 'In credit lists the members who are ahead', 'Pick All balances for everyone'],
  },
  booking_status: {
    title: 'HINT FOR BOOKINGS',
    points: ['Counted is what the ledger charges for', 'Cancelled bookings are left out unless picked', 'Every booking includes all of them'],
  },
  role: {
    title: 'HINT FOR ROLE',
    points: ['Manager lists the current manager', 'Members lists everyone else on the roster', 'The org admin never appears here'],
  },
  status: {
    title: 'HINT FOR STATUS',
    points: ['Active people are working or eating now', 'Inactive people have left', 'Pick both to see the full history'],
  },
};
