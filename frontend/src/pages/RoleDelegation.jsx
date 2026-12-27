import { useState } from 'react';
import { faCalendar, faCalendarXmark, faUserMinus, faUserTie } from '@fortawesome/free-solid-svg-icons';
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

/** The day after a YYYY-MM-DD date. */
function dayAfter(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

/**
 * The term rules the server keeps too, field by field: From is a day from today on (a later day
 * schedules the handover); To is a future day after From. Each wrong field is named, so the sheet
 * marks only the field the error belongs to.
 */
function termProblems({ from, to }, now) {
  const fromWrong = !from || from < now;
  const toWrong = !to || to <= now || (Boolean(from) && to <= from);
  return { from: fromWrong, to: toWrong };
}

const NO_PROBLEMS = { from: false, to: false };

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
 * term, shown in the Role start and Role end columns. The delegate icon opens a small date sheet
 * (From, To); handing the role over sends the role and both dates, and the server moves the old
 * manager back to member, so the canteen has one manager at a time. The day after the To date the
 * manager goes back to member on their own. A later From schedules the handover instead: no role
 * changes until that day, and the scheduled row can cancel it. The manager's row gives the role up at once, with no sheet; an inactive
 * account cannot take it.
 */
export default function RoleDelegation() {
  const { data, error, reload } = useApi('/admin/users');
  const [delegating, setDelegating] = useState(null);
  const [term, setTerm] = useState({ from: '', to: '' });
  const [problems, setProblems] = useState(NO_PROBLEMS);
  const [cancelling, setCancelling] = useState(null);
  const action = useAction();

  const roster = (data?.users ?? []).filter((user) => ROSTER_ROLES.includes(user.role));
  const ordered = [...roster].sort((a, b) => a.name.localeCompare(b.name));
  const manager = roster.find((user) => user.role === 'MANAGER') ?? null;
  const eligible = roster.filter((user) => user.status === 'ACTIVE' && user.role !== 'MANAGER').length;
  const now = today();

  const openDelegate = (user) => {
    setTerm({ from: today(), to: '' });
    setProblems(NO_PROBLEMS);
    setDelegating(user);
  };

  const onTerm = (key) => (event) => {
    setTerm({ ...term, [key]: event.target.value });
    // a change lifts the mark of its own field only
    setProblems((previous) => (previous[key] ? { ...previous, [key]: false } : previous));
  };

  const delegate = async (event) => {
    event.preventDefault();
    const found = termProblems(term, today());
    if (found.from || found.to) {
      setProblems(found);
      return;
    }
    const user = delegating;
    setDelegating(null);
    // a later From only schedules the handover; today hands the role over at once
    const op = term.from > today() ? 'roleSchedule' : 'roleDelegate';
    const result = await action.run(op, () =>
      api(`/admin/users/${user.id}`, {
        method: 'PATCH',
        body: { role: 'MANAGER', role_started_on: term.from, role_ends_on: term.to },
      }),
    );
    if (result.ok) await reload();
  };

  // the remove icon acts at once: no sheet asks first
  const remove = async (user) => {
    const result = await action.run('roleRemove', () =>
      api(`/admin/users/${user.id}`, { method: 'PATCH', body: { role: 'MEMBER' } }),
    );
    if (result.ok) await reload();
  };

  const cancelHandover = async () => {
    const user = cancelling;
    setCancelling(null);
    const result = await action.run('roleCancel', () =>
      api(`/admin/users/${user.id}/scheduled-role`, { method: 'DELETE' }),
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
          head={['Sl', 'Fullname', 'Phone', 'Role', 'Role start', 'Role end', 'Status', 'Action']}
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
                {/* a deactivated row keeps its icon, locked: no click, no key, no focus */}
                {user.status !== 'ACTIVE'
                  ? (
                    <span className="row-icon" role="button" aria-disabled="true" aria-label={`${user.name} is inactive`} title="Activate the account first">
                      <FontAwesomeIcon icon={user.role === 'MANAGER' ? faUserMinus : faUserTie} aria-hidden="true" />
                    </span>
                  )
                  : user.role === 'MANAGER'
                    ? rowIcon(`Remove ${user.name} as manager`, faUserMinus, () => remove(user))
                    : user.scheduled_role_starts_on
                      ? rowIcon(`Cancel ${user.name}'s handover`, faCalendarXmark, () => setCancelling(user))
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
            {term.from > now
              ? `${delegating.name} becomes the manager on ${term.from}.${manager ? ` ${manager.name} stays manager until then.` : ''}`
              : `${delegating.name} becomes the manager.${manager && manager.id !== delegating.id ? ` ${manager.name} goes back to member.` : ''}`}
          </SheetLine>
          <form className="delegation-form" onSubmit={delegate} noValidate>
            {[
              ['from', 'From', { min: now }],
              ['to', 'To', { min: term.from > now ? dayAfter(term.from) : today(1) }],
            ].map(([key, label, limits]) => (
              // no printed label: the field's name lives in aria-label and shows on hover
              <div key={key} className="field">
                <div className="field-wrap">
                  <span className="field-icon" aria-hidden="true"><FontAwesomeIcon icon={faCalendar} /></span>
                  <input id={`delegation-${key}`} type="date" aria-label={label} title={label} aria-invalid={problems[key]} value={term[key]} onChange={onTerm(key)} required {...limits} />
                </div>
              </div>
            ))}
            {/* one answer, as wide as the fields; the cross on top of the sheet is the way out */}
            <button type="submit" className="delegation-submit">Delegate</button>
          </form>
        </OverlayShell>
      )}


      {cancelling && (
        <OverlayShell label="Cancel handover" onClose={() => setCancelling(null)}>
          <p>Cancel handover</p>
          <SheetLine>
            {`${cancelling.name} will not become the manager on ${shortDate(cancelling.scheduled_role_starts_on)}.${manager ? ` ${manager.name} stays manager.` : ''}`}
          </SheetLine>
          {/* one answer, full width; the cross on top keeps the handover */}
          <button type="button" className="delegation-submit" onClick={cancelHandover}>Cancel handover</button>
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
