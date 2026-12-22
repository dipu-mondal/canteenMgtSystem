import { describe, expect, it } from 'vitest';

import {
  FIRST_LOGIN_PATH,
  SETUP_PATH,
  SUSPENDED_PATH,
  canVisit,
  isReportLocked,
  landingPath,
  subscriptionNotice,
  visibleModules,
} from '../lib/routing';

const base = {
  role: 'MEMBER',
  must_change_credentials: false,
  setup_completed: true,
  allowed_modules: ['MEMBER'],
  subscription: { login_blocked: false, reports_blocked: false, subscription_status: 'FREE_WINDOW' },
};

describe('BR-24 single sign-in portal routing', () => {
  it('lands each role on its own module dashboard', () => {
    expect(landingPath({ ...base, role: 'SUPER_ADMIN', allowed_modules: ['SUPER_ADMIN'] })).toBe('/super-admin/dashboard');
    expect(landingPath({ ...base, role: 'ORG_ADMIN', allowed_modules: ['ORG_ADMIN'] })).toBe('/admin/dashboard');
    expect(landingPath({ ...base, role: 'MANAGER', allowed_modules: ['MANAGER', 'MEMBER'] })).toBe('/manager/dashboard');
    expect(landingPath(base)).toBe('/member/dashboard');
    expect(landingPath(null)).toBe('/login');
  });

  it('sends an org admin with no saved setup to the mandatory setup screen', () => {
    expect(landingPath({ ...base, role: 'ORG_ADMIN', allowed_modules: ['ORG_ADMIN'], setup_completed: false })).toBe(SETUP_PATH);
  });

  it('sends temp credentials to the first-login reset before anything else', () => {
    expect(landingPath({ ...base, must_change_credentials: true, allowed_modules: [] })).toBe(FIRST_LOGIN_PATH);
    expect(landingPath({ ...base, role: 'ORG_ADMIN', allowed_modules: [], must_change_credentials: true, setup_completed: false })).toBe(FIRST_LOGIN_PATH);
  });

  it('sends a suspended tenant to the suspension notice', () => {
    expect(landingPath({ ...base, subscription: { ...base.subscription, login_blocked: true } })).toBe(SUSPENDED_PATH);
  });
});

describe('BR-23 module isolation', () => {
  it('keeps the manager inside the manager and member modules only', () => {
    const manager = { ...base, role: 'MANAGER', allowed_modules: ['MANAGER', 'MEMBER'] };

    expect(visibleModules(manager)).toEqual(['MANAGER', 'MEMBER']);
    expect(canVisit(manager, 'MANAGER')).toBe(true);
    expect(canVisit(manager, 'MEMBER')).toBe(true);
    expect(canVisit(manager, 'ORG_ADMIN')).toBe(false);
    expect(canVisit(manager, 'SUPER_ADMIN')).toBe(false);
  });

  it('keeps a plain member out of the manager module', () => {
    expect(canVisit(base, 'MEMBER')).toBe(true);
    expect(canVisit(base, 'MANAGER')).toBe(false);
  });

  it('locks every module while credentials are temporary or the tenant is suspended', () => {
    expect(canVisit({ ...base, must_change_credentials: true }, 'MEMBER')).toBe(false);
    expect(canVisit({ ...base, subscription: { ...base.subscription, login_blocked: true } }, 'MEMBER')).toBe(false);
    expect(canVisit(null, 'MEMBER')).toBe(false);
  });
});

describe('BR-17 subscription phases', () => {
  it('locks reports only in the restricted phase', () => {
    expect(isReportLocked(base)).toBe(false);
    expect(isReportLocked({ ...base, subscription: { ...base.subscription, reports_blocked: true } })).toBe(true);
  });

  it('describes each phase for the banner', () => {
    expect(subscriptionNotice({ ...base, subscription: { subscription_status: 'GRACE_PERIOD', grace_days_remaining: 3 } }).tone).toBe('warning');
    expect(subscriptionNotice({ ...base, subscription: { subscription_status: 'REPORT_RESTRICTED', days_until_suspension: 4 } }).tone).toBe('danger');
    expect(subscriptionNotice({ ...base, subscription: { subscription_status: 'FREE_WINDOW', free_until: '2027-01-01' } }).tone).toBe('info');
    expect(subscriptionNotice({ ...base, subscription: { subscription_status: 'ACTIVE', subscription_expires_at: '2027-01-01' } }).tone).toBe('ok');
    expect(subscriptionNotice({ ...base, subscription: { subscription_status: 'SUSPENDED' } })).toBeNull();
  });
});
