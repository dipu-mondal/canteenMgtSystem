import {
  faArrowRightArrowLeft,
  faBasketShopping,
  faBusinessTime,
  faChartPie,
  faCreditCard,
  faFileInvoiceDollar,
  faIdBadge,
  faMoneyBillWave,
  faReceipt,
  faUserPlus,
  faUserTie,
  faUtensils,
} from '@fortawesome/free-solid-svg-icons';

/**
 * Every report the Reports page offers. Each one is a tile on the page; pressing it opens the
 * options sheet with the fields listed here, and Generate report opens the print preview at
 * /reports/print/<key> with the picked options in the query string.
 *
 *   roles   who sees the tile: the Org Admin gets the period reports, the manager the monthly
 *           financial and operations reports of the canteen they run
 *   fields  the options the sheet asks for, in order
 *   period  a report read between a From and a To day, both required; the sheet opens on this
 *           month ('month') or this year so far ('year')
 */
export const REPORT_GROUPS = [
  { key: 'period', label: 'Period reports', note: 'The Org Admin’s reports for any span of days.' },
  { key: 'finance', label: 'Financial reports', note: 'Money in and money out for one monthly session.' },
  { key: 'operations', label: 'Operations reports', note: 'Meals served, per member and per day.' },
];

export const REPORTS = [
  {
    key: 'transactions',
    group: 'period',
    title: 'Transaction History',
    blurb: 'Subscription money in from the manager and out to the software company.',
    icon: faArrowRightArrowLeft,
    roles: ['ORG_ADMIN'],
    fields: ['from', 'to', 'txn_type'],
    period: 'month',
  },
  {
    key: 'payments',
    group: 'period',
    title: 'Subscription Payments',
    blurb: 'Each payment to the software company and the months it covers.',
    icon: faCreditCard,
    roles: ['ORG_ADMIN'],
    fields: ['from', 'to'],
    period: 'year',
  },
  {
    key: 'managers',
    group: 'period',
    title: 'Manager History',
    blurb: 'Who was the manager, from when to when, and any handover ahead.',
    icon: faIdBadge,
    roles: ['ORG_ADMIN'],
    fields: ['from', 'to'],
    period: 'year',
  },
  {
    key: 'roster-changes',
    group: 'period',
    title: 'User Addition & Release',
    blurb: 'Members and managers added to the roster or released from it.',
    icon: faUserPlus,
    roles: ['ORG_ADMIN'],
    fields: ['from', 'to', 'event'],
    period: 'year',
  },
  {
    key: 'staff-tenure',
    group: 'period',
    title: 'Staff Tenure',
    blurb: 'How long a staff member has worked here, and the days inside the period.',
    icon: faBusinessTime,
    roles: ['ORG_ADMIN'],
    fields: ['from', 'to', 'staff'],
    period: 'year',
  },
  {
    key: 'summary',
    group: 'finance',
    title: 'Monthly Summary',
    blurb: 'Deposits, meal cost, fixed share, bazar and cash in hand for a month.',
    icon: faChartPie,
    roles: ['MANAGER'],
    fields: ['month'],
  },
  {
    key: 'statements',
    group: 'finance',
    title: 'Member Statements',
    blurb: 'Each member’s opening, deposits, payable and net balance.',
    icon: faFileInvoiceDollar,
    roles: ['MANAGER'],
    fields: ['month', 'member', 'balance'],
  },
  {
    key: 'deposits',
    group: 'finance',
    title: 'Deposits',
    blurb: 'Every cash and online deposit with its reference.',
    icon: faMoneyBillWave,
    roles: ['MANAGER'],
    fields: ['month', 'member', 'method'],
  },
  {
    key: 'bazar',
    group: 'finance',
    title: 'Bazar Expenses',
    blurb: 'What was bought, on which day, for how much.',
    icon: faBasketShopping,
    roles: ['MANAGER'],
    fields: ['month', 'from', 'to'],
  },
  {
    key: 'fixed-costs',
    group: 'finance',
    title: 'Fixed Costs',
    blurb: 'Monthly fixed costs and the daily share per member.',
    icon: faReceipt,
    roles: ['MANAGER'],
    fields: ['month'],
  },
  {
    key: 'meals',
    group: 'operations',
    title: 'Meals',
    blurb: 'Breakfast, lunch and dinner per member per day, with cost.',
    icon: faUtensils,
    roles: ['MANAGER'],
    fields: ['month', 'from', 'to', 'member', 'booking_status'],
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
];

export const reportByKey = (key) => REPORTS.find((report) => report.key === key) ?? null;

export const reportsFor = (role) => REPORTS.filter((report) => report.roles.includes(role));

/** A day as YYYY-MM-DD in the browser's own time zone (toISOString would shift it to UTC). */
export function isoDay(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The picks each field starts on, so Generate report works without touching a thing. */
export function defaultOptions(report, months, now = new Date()) {
  const options = {};
  // a period report opens on this month or this year, up to today
  const periodStart = report.period === 'year'
    ? new Date(now.getFullYear(), 0, 1)
    : new Date(now.getFullYear(), now.getMonth(), 1);
  for (const field of report.fields) {
    if (field === 'month') options.month = months[0]?.month_year ?? '';
    else if (field === 'member' || field === 'staff') options[field] = '';
    else if (field === 'from') options.from = report.period ? isoDay(periodStart) : '';
    else if (field === 'to') options.to = report.period ? isoDay(now) : '';
    else if (field === 'txn_type' || field === 'event') options[field] = 'ALL';
    else if (field === 'method') options.method = 'ALL';
    else if (field === 'balance') options.balance = 'ALL';
    else if (field === 'booking_status') options.booking_status = 'ACTIVE';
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
export const TXN_TYPE_LABELS = {
  ALL: 'Money in and out',
  RECEIVED: 'Received from the manager (in)',
  PAID: 'Paid to the software company (out)',
};
export const EVENT_LABELS = { ALL: 'Additions and releases', ADDED: 'Additions only', RELEASED: 'Releases only' };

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
    points: ['The first day the report includes', 'Required on a period report; elsewhere empty means the start', 'Must not be after the To date'],
  },
  to: {
    title: 'HINT FOR TO DATE',
    points: ['The last day the report includes', 'Required on a period report; elsewhere empty means the end', 'Must not be before the From date'],
  },
  txn_type: {
    title: 'HINT FOR TRANSACTION TYPE',
    points: ['Received is the subscription share the manager hands over', 'Paid is each payment to the software company', 'Pick Money in and out for both'],
  },
  event: {
    title: 'HINT FOR EVENT',
    points: ['Additions are accounts created in the period', 'Releases are accounts switched off in the period', 'Managers and members are counted, never the org admin'],
  },
  staff: {
    title: 'HINT FOR STAFF',
    points: ['Leave it on All staff for everyone who worked in the period', 'Pick one name for that staff member only', 'Tenure counts from the joining day'],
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
};
