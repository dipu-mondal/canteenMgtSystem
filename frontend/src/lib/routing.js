/**
 * BR-23 module isolation, BR-24 single sign-in portal, the Account Settings gate and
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
export const SUSPENDED_PATH = '/suspended';
export const ACCOUNT_PATH = '/member/account';

/** The api nests the role under `user`; a payload that carries it at the top still reads. */
export function roleOf(session) {
  return session?.role ?? session?.user?.role ?? null;
}

/**
 * BR-24 / BRD 2.3: one portal, and every account lands where its state says.
 * The api answers with that path as `dashboard` (the setup gate, then a locked subscription,
 * then Account Settings, then the role's module), and it is followed when it comes; the checks
 * below are the same gates for a payload that does not carry it.
 */
export function landingPath(session) {
  if (!session) return '/login';
  if (typeof session.dashboard === 'string' && session.dashboard !== '') return session.dashboard;
  if (session.subscription?.login_blocked) return SUSPENDED_PATH;
  if (roleOf(session) === 'ORG_ADMIN' && !session.setup_completed) return SETUP_PATH;
  if (isProfilePending(session)) return ACCOUNT_PATH;

  const [first] = session.allowed_modules ?? [];
  return MODULE_PATHS[first] ?? '/login';
}

/** BR-23: a module is reachable only while it is in the account's allowed list. */
export function canVisit(session, module) {
  if (!session) return false;
  if (session.subscription?.login_blocked) return false;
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
  return roleOf(session) === 'ORG_ADMIN' && !session.setup_completed;
}

/** A Member or a Manager also dines, so they keep a personal profile. */
export function isDiningMember(session) {
  const role = roleOf(session);
  return role === 'MEMBER' || role === 'MANAGER';
}

/**
 * Account Settings: a dining member opens nothing else until their profile is saved once. Only an
 * explicit `false` from the api closes the menus, so an older payload without the flag still reads.
 */
export function isProfilePending(session) {
  return isDiningMember(session) && session?.profile_completed === false;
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
