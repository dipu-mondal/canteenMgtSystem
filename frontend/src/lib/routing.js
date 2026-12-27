/**
 * BR-23 module isolation, BR-24 single sign-in portal, BR-25 first-login gate and
 * BR-17 / BR-19 subscription phases decide where a signed-in account may go.
 */

export const MODULE_PATHS = {
  SUPER_ADMIN: '/super-admin/dashboard',
  ORG_ADMIN: '/admin/dashboard',
  MANAGER: '/manager/dashboard',
  MEMBER: '/member/dashboard',
};

export const MODULE_LABELS = {
  SUPER_ADMIN: 'Platform',
  ORG_ADMIN: 'Organization',
  MANAGER: 'Manager',
  MEMBER: 'Member',
};

export const LINKED_PATHS = {
  login: '/login',
  createCanteen: '/create-canteen',
  forgotPassword: '/forgot-password',
};

export const SETUP_PATH = '/admin/setup';
export const FIRST_LOGIN_PATH = '/first-login-setup';
export const SUSPENDED_PATH = '/suspended';

/** The api nests the role under `user`; a payload that carries it at the top still reads. */
export function roleOf(session) {
  return session?.role ?? session?.user?.role ?? null;
}

/**
 * BR-24 / BRD 2.3: one portal, and every account lands where its state says.
 * The api answers with that path as `dashboard` (first sign-in, then the setup gate, then a
 * locked subscription, then the role's module), and it is followed when it comes; the checks
 * below are the same gates for a payload that does not carry it.
 */
export function landingPath(session) {
  if (!session) return '/login';
  if (typeof session.dashboard === 'string' && session.dashboard !== '') return session.dashboard;
  if (session.subscription?.login_blocked) return SUSPENDED_PATH;
  if (session.must_change_credentials) return FIRST_LOGIN_PATH;
  if (roleOf(session) === 'ORG_ADMIN' && !session.setup_completed) return SETUP_PATH;

  const [first] = session.allowed_modules ?? [];
  return MODULE_PATHS[first] ?? '/login';
}

/** BR-23: a module is reachable only while it is in the account's allowed list. */
export function canVisit(session, module) {
  if (!session) return false;
  if (session.subscription?.login_blocked) return false;
  if (session.must_change_credentials) return false;
  return (session.allowed_modules ?? []).includes(module);
}

/** The manager holds two modules, a member or an admin only one. */
export function visibleModules(session) {
  return (session?.allowed_modules ?? []).filter((module) => Object.hasOwn(MODULE_PATHS, module));
}

/** BR-17 phase 3: reports lock, the daily ledgers keep working. */
export function isReportLocked(session) {
  return Boolean(session?.subscription?.reports_blocked);
}

/** BR-01: the organization module stays closed until the mandatory setup is saved. */
export function isSetupPending(session) {
  return roleOf(session) === 'ORG_ADMIN' && !session.setup_completed && !session?.must_change_credentials;
}

export function subscriptionNotice(session) {
  const subscription = session?.subscription;
  if (!subscription) return null;

  if (subscription.subscription_status === 'GRACE_PERIOD') {
    return {
      tone: 'warning',
      title: 'Grace period',
      body: `${subscription.grace_days_remaining} day(s) left before reports are locked.`,
    };
  }

  if (subscription.subscription_status === 'REPORT_RESTRICTED') {
    return {
      tone: 'danger',
      title: 'Reports locked',
      body: `Renew within ${subscription.days_until_suspension} day(s) to avoid suspension.`,
    };
  }

  if (subscription.subscription_status === 'FREE_WINDOW') {
    return {
      tone: 'info',
      title: 'Free window',
      body: `Your free year ends on ${subscription.free_until}.`,
    };
  }

  if (subscription.subscription_status === 'ACTIVE') {
    return {
      tone: 'ok',
      title: 'Subscription active',
      body: `Paid through ${subscription.subscription_expires_at}.`,
    };
  }

  return null;
}
