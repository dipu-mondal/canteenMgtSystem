import { useState } from 'react';
import { faCalendar, faUserTie } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import ActionOverlays from '../components/ActionOverlays';
import OverlayShell, { SheetLine } from '../components/OverlayShell';
import { Card, ErrorNote, Stat, Table } from '../components/ui';
import { api } from '../lib/api';
import { shortDate } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

const ROSTER_ROLES = ['MANAGER', 'MEMBER'];
const roleLabel = (role) => (role === 'MANAGER' ? 'Manager' : 'Member');
const statusLabel = (status) => (status === 'ACTIVE' ? 'Active' : 'Inactive');

/** Today as the YYYY-MM-DD a date field holds, read on the admin's own clock. */
function today(offset = 0) {
  const now = new Date();
  now.setDate(now.getDate() + offset);
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * The term rule the server keeps too: the role starts today — From is fixed — and its To is a
 * future day. A wrong To is marked on its own field.
 */
const toWrong = (to, now) => !to || to <= now;

/** Days left in a role, its last day counted: a role that ends today has one day left. */
function daysLeft(end, now) {
  if (!end) return null;
  const day = (value) => Date.UTC(...value.slice(0, 10).split('-').map((part, index) => Number(part) - (index === 1 ? 1 : 0)));
  return Math.max(0, Math.round((day(end) - day(now)) / 86400000) + 1);
}

const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/**
 * Role delegation: the Org Admin picks the canteen's manager from the roster. Every role has a
 * term, shown in the Role start and Role end columns. The delegate icon opens a small date sheet:
 * From is today and cannot be changed, To is picked. Handing the role over sends the role and its
 * To date; the server moves the old manager back to member at once, so the canteen has one manager
 * at a time. The day after the To date the manager goes back to member on their own. The manager's
 * row has nothing to press: no one is removed from the role. An inactive account cannot take it.
 */
export default function RoleDelegation() {
  const { data, error, reload } = useApi('/admin/users');
  const [delegating, setDelegating] = useState(null);
  const [to, setTo] = useState('');
  const [wrong, setWrong] = useState(false);
  const action = useAction();

  const roster = (data?.users ?? []).filter((user) => ROSTER_ROLES.includes(user.role));
  const ordered = [...roster].sort((a, b) => a.name.localeCompare(b.name));
  const manager = roster.find((user) => user.role === 'MANAGER') ?? null;
  const eligible = roster.filter((user) => user.status === 'ACTIVE' && user.role !== 'MANAGER').length;
  const now = today();

  const openDelegate = (user) => {
    setTo('');
    setWrong(false);
    setDelegating(user);
  };

  const onTo = (event) => {
    setTo(event.target.value);
    // a change lifts the mark
    setWrong(false);
  };

  const delegate = async (event) => {
    event.preventDefault();
    if (toWrong(to, today())) {
      setWrong(true);
      return;
    }
    const user = delegating;
    setDelegating(null);
    // the role always starts today, and the server picks that day on its own clock: the page
    // sends no start, so a handover made after midnight here never reads as tomorrow there
    const result = await action.run('roleDelegate', () =>
      api(`/admin/users/${user.id}`, {
        method: 'PATCH',
        body: { role: 'MANAGER', role_ends_on: to },
      }),
    );
    if (result.ok) await reload();
  };

  const rowIcon = (label, icon, run) => (
    <span className="row-icon" role="button" tabIndex={0} aria-label={label} title={label} onClick={run} onKeyDown={activate(run)}>
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );

  return (
    <>
      <Card title="Role delegation summary" subtitle="Choose who on your roster takes on the manager role, and for how long.">
        <ErrorNote error={error} />
        {data && (
          <div className="stats delegation-current">
            <Stat label="Manager" value={manager?.name ?? 'No manager yet'} tone="accent" />
            <Stat label="Manager since" value={shortDate(manager?.role_started_on)} />
            <Stat label="Manager until" value={shortDate(manager?.role_ends_on)} />
            <Stat label="Days left" value={daysLeft(manager?.role_ends_on, now) ?? '—'} />
            <Stat label="Eligible" value={eligible} />
          </div>
        )}
      </Card>

      <Card
        title="Roster"
        subtitle="One manager at a time: delegating moves the current manager back to member. A role ends on its Role end date."
      >
        <Table
          head={['Sl', 'Fullname', 'Phone', 'Role', 'Role start', 'Role end', 'Status', 'Action']} search="Search the roster"
          empty="No members yet. Add members on Members Management first."
          className="table-scroll"
        >
          {ordered.map((user, index) => (
            <tr key={user.id}>
              <td>{index + 1}</td>
              <td>{user.name}</td>
              <td>{user.phone ?? '—'}</td>
              <td className={user.role === 'MANAGER' ? 'role-cell role-manager' : 'role-cell'}>{roleLabel(user.role)}</td>
              <td>{shortDate(user.role_started_on)}</td>
              <td>{shortDate(user.role_ends_on)}</td>
              <td>
                <span className={`badge ${user.status === 'ACTIVE' ? 'ok' : 'danger'}`}>
                  {statusLabel(user.status)}
                </span>
              </td>
              <td className="row-actions">
                {/* the one action: make a member the manager. The manager's own row has nothing to
                    press; a deactivated row keeps its icon, locked: no click, no key, no focus */}
                {user.role === 'MANAGER'
                  ? null
                  : user.status !== 'ACTIVE'
                    ? (
                      <span className="row-icon" role="button" aria-disabled="true" aria-label={`${user.name} is inactive`} title="Activate the account first">
                        <FontAwesomeIcon icon={faUserTie} aria-hidden="true" />
                      </span>
                    )
                    : rowIcon(`Make ${user.name} manager`, faUserTie, () => openDelegate(user))}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {delegating && (
        <OverlayShell label="Delegate manager" onClose={() => setDelegating(null)}>
          <p>Delegate manager</p>
          <SheetLine>
            {`${delegating.name} becomes the manager today.${manager ? ` ${manager.name} goes back to member.` : ''}`}
          </SheetLine>
          <form className="delegation-form" onSubmit={delegate} noValidate>
            {/* no printed label: the field's name lives in aria-label and shows on hover. From is
                today, shown but fixed; only To is picked */}
            <div className="field">
              <div className="field-wrap">
                <span className="field-icon" aria-hidden="true"><FontAwesomeIcon icon={faCalendar} /></span>
                <input id="delegation-from" type="date" aria-label="From" title="From (today)" value={now} readOnly />
              </div>
            </div>
            <div className="field">
              <div className="field-wrap">
                <span className="field-icon" aria-hidden="true"><FontAwesomeIcon icon={faCalendar} /></span>
                <input id="delegation-to" type="date" aria-label="To" title="To" aria-invalid={wrong} value={to} onChange={onTo} required min={today(1)} />
              </div>
            </div>
            {/* one answer, as wide as the fields; the cross on top of the sheet is the way out */}
            <button type="submit" className="delegation-submit">Delegate</button>
          </form>
        </OverlayShell>
      )}


      <ActionOverlays
        action={action}
        label="Role delegation"
        waiting="Changing the manager."
        message={action.failure?.message}
      />
    </>
  );
}
