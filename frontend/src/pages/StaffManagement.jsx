import { useState } from 'react';
import {
  faBriefcase,
  faCalendar,
  faEye,
  faIdCard,
  faLocationDot,
  faPenToSquare,
  faPhone,
  faToggleOn,
  faUser,
} from '@fortawesome/free-solid-svg-icons';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import { Line, RowIcon, Sheet } from '../components/StaffSheet';
import ViewFacts from '../components/ViewFacts';
import { Card, ErrorNote, Stat, StatBody, Table } from '../components/ui';
import { api } from '../lib/api';
import { shortDate } from '../lib/format';
import { STAFF_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

const COLUMNS = ['Sl', 'Name', 'Job', 'Phone', 'Joined', 'Left date', 'Status', 'Action'];

const blankForm = () => ({
  first_name: '',
  last_name: '',
  job: '',
  job_title: '',
  phone: '',
  short_address: '',
  nid: '',
});

const statusLabel = (status) => (status === 'ACTIVE' ? 'Active' : 'Inactive');

/** The job picker, and the job's name in words once Other is picked. */
function JobLines({ jobs, value, title, onJob, onTitle, onHint }) {
  return (
    <>
      <Line hint="job" icon={faBriefcase} onHint={onHint}>
        <select aria-label="Job" title="Job" value={value} onChange={onJob} required>
          <option value="">Pick a job</option>
          {jobs.map((job) => (
            <option key={job.value} value={job.value}>{job.label}</option>
          ))}
        </select>
      </Line>
      {value === 'OTHER' && (
        <Line hint="job_title" icon={faBriefcase} onHint={onHint}>
          <input aria-label="Job name" placeholder="Job name" maxLength={60} value={title} onChange={onTitle} required />
        </Line>
      )}
    </>
  );
}

/**
 * Staff Management: the Org Admin keeps the canteen staff the way Members Management keeps the
 * roster — the numbers, an Add New Staff button, then the list newest first with a view and an
 * update icon on each row. A new staff member (main chef, helper chef, bazarkari, cleaner, or
 * another job named in words) joins active on the day of adding. The Org Admin adds the staff and
 * the manager sets their pay on Staff Salary, so no salary shows here. The update sheet changes the
 * job, phone, address and status, with the name, NID and joining day locked. Every field icon opens its
 * hint sheet. Staff do not sign in.
 */
export default function StaffManagement() {
  const { data, error, reload } = useApi('/admin/staff');
  const [form, setForm] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [draft, setDraft] = useState(null);
  const [help, setHelp] = useState(null);
  const action = useAction();

  const staff = data?.staff ?? [];
  const jobs = data?.jobs ?? [];
  const active = staff.filter((member) => member.status === 'ACTIVE');
  const jobsFilled = new Set(active.map((member) => member.job_label)).size;
  const lastAdded = staff[0] ?? null;

  const onForm = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const onDraft = (key) => (event) => setDraft({ ...draft, [key]: event.target.value });

  const create = async (event) => {
    event.preventDefault();
    const body = {
      ...form,
      job_title: form.job === 'OTHER' ? form.job_title : null,
      nid: form.nid || null,
    };
    const result = await action.run('staffCreate', () => api('/admin/staff', { method: 'POST', body }));
    if (!result.ok) return;
    setForm(null);
    await reload();
  };

  const openEdit = (member) => setDraft({
    ...member,
    job_title: member.job_title ?? '',
    nid: member.nid ?? '',
  });

  const saveEdit = async (event) => {
    event.preventDefault();
    // only what the sheet may change: the locked name, NID and joining day never travel
    const body = {
      job: draft.job,
      job_title: draft.job === 'OTHER' ? draft.job_title : null,
      phone: draft.phone,
      short_address: draft.short_address,
      status: draft.status,
    };
    const result = await action.run('staffUpdate', () => api(`/admin/staff/${draft.id}`, { method: 'PATCH', body }));
    if (result.ok) await reload();
  };

  /** A row action: one bare icon, never a page button. */
  return (
    <>
      <Card title="Staff Management summary" subtitle="Who works in the canteen. The manager sets the staff salaries.">
        <ErrorNote error={error} />
        <div className="stats member-stats">
          <Stat label="Total staff" value={staff.length} />
          <Stat label="Active" value={active.length} tone="accent" />
          <Stat label="Inactive" value={staff.length - active.length} />
          <Stat label="Jobs filled" value={jobsFilled} />
          <div className="stat stat-last">
            <StatBody label="Last added" title={lastAdded?.name ?? ''}>{lastAdded?.name ?? '—'}</StatBody>
          </div>
        </div>
      </Card>

      <Card title="Add new staff" subtitle="Chefs, the bazarkari, cleaners or any other job. A new staff member joins active.">
        <button type="button" className="members-add" onClick={() => setForm(blankForm())}>
          Add New Staff
        </button>
      </Card>

      <Card title="Staff list" subtitle="Newest first. The icons view or update a staff member.">
        <Table head={COLUMNS} search="Search staff" className="table-scroll">
          {staff.length === 0 ? (
            <tr>
              <td className="table-empty" colSpan={COLUMNS.length}>No staff yet. Add the first one above.</td>
            </tr>
          ) : (
            staff.map((member, index) => (
              <tr key={member.id}>
                <td>{index + 1}</td>
                <td>{member.name}</td>
                <td>{member.job_label}</td>
                <td>{member.phone}</td>
                <td>{shortDate(member.joined_on)}</td>
                {/* the day they went inactive; empty while they work here */}
                <td>{member.status === 'INACTIVE' && member.deactivated_on ? shortDate(member.deactivated_on) : ''}</td>
                <td>
                  <span className={`badge ${member.status === 'ACTIVE' ? 'ok' : 'danger'}`}>{statusLabel(member.status)}</span>
                </td>
                <td className="row-actions">
                  <RowIcon label={`View ${member.name}`} icon={faEye} onClick={() => setViewing(member)} />
                  <RowIcon label={`Update ${member.name}`} icon={faPenToSquare} onClick={() => openEdit(member)} />
                </td>
              </tr>
            ))
          )}
        </Table>
      </Card>

      {form && (
        <Sheet label="Add staff" title="Add new staff" wide onClose={() => setForm(null)}>
          <form className="member-form" onSubmit={create}>
            <Line hint="first_name" icon={faUser} onHint={setHelp}>
              <input aria-label="First name" placeholder="First name" maxLength={80} value={form.first_name} onChange={onForm('first_name')} required />
            </Line>
            <Line hint="last_name" icon={faUser} onHint={setHelp}>
              <input aria-label="Last name" placeholder="Last name" maxLength={80} value={form.last_name} onChange={onForm('last_name')} required />
            </Line>
            <JobLines jobs={jobs} value={form.job} title={form.job_title} onJob={onForm('job')} onTitle={onForm('job_title')} onHint={setHelp} />
            <Line hint="phone" icon={faPhone} onHint={setHelp}>
              <input aria-label="Phone" placeholder="Phone number" maxLength={40} value={form.phone} onChange={onForm('phone')} required />
            </Line>
            <Line hint="short_address" icon={faLocationDot} onHint={setHelp}>
              <input aria-label="Short address" placeholder="Short address" maxLength={190} value={form.short_address} onChange={onForm('short_address')} required />
            </Line>
            <Line hint="nid" icon={faIdCard} onHint={setHelp}>
              <input aria-label="NID (optional)" placeholder="NID (optional)" maxLength={40} value={form.nid} onChange={onForm('nid')} />
            </Line>
            <button type="submit" disabled={action.busy}>Add staff</button>
          </form>
        </Sheet>
      )}

      {viewing && (
        <Sheet label="View staff" title="Staff details" wide onClose={() => setViewing(null)}>
          <ViewFacts
            wide
            caption={viewing.job_label}
            name={viewing.name}
            active={viewing.status === 'ACTIVE'}
            rows={[
              { label: 'Full name', value: viewing.name, icon: faUser },
              { label: 'Job', value: viewing.job_label, icon: faBriefcase, chip: 'role' },
              { label: 'Phone', value: viewing.phone, icon: faPhone },
              { label: 'Short address', value: viewing.short_address, icon: faLocationDot },
              { label: 'NID', value: viewing.nid ?? '—', icon: faIdCard },
              { label: 'Joined on', value: shortDate(viewing.joined_on), icon: faCalendar },
              { label: 'Status', value: statusLabel(viewing.status), icon: faToggleOn, chip: viewing.status === 'ACTIVE' ? 'ok' : 'off' },
              ...(viewing.status === 'INACTIVE'
                ? [{ label: 'Inactive since', value: shortDate(viewing.deactivated_on), icon: faCalendar }]
                : []),
            ]}
          />
        </Sheet>
      )}

      {draft && (
        <Sheet label="Edit staff" title="Edit staff" wide onClose={() => setDraft(null)}>
          <form className="member-form" onSubmit={saveEdit}>
            <Line hint="first_name" icon={faUser} onHint={setHelp}>
              <input aria-label="First name" value={draft.first_name} disabled readOnly />
            </Line>
            <Line hint="last_name" icon={faUser} onHint={setHelp}>
              <input aria-label="Last name" value={draft.last_name} disabled readOnly />
            </Line>
            <JobLines jobs={jobs} value={draft.job} title={draft.job_title} onJob={onDraft('job')} onTitle={onDraft('job_title')} onHint={setHelp} />
            <Line hint="phone" icon={faPhone} onHint={setHelp}>
              <input aria-label="Phone" placeholder="Phone number" maxLength={40} value={draft.phone} onChange={onDraft('phone')} required />
            </Line>
            <Line hint="short_address" icon={faLocationDot} onHint={setHelp}>
              <input aria-label="Short address" placeholder="Short address" maxLength={190} value={draft.short_address} onChange={onDraft('short_address')} required />
            </Line>
            <Line hint="nid" icon={faIdCard} onHint={setHelp}>
              <input aria-label="NID" placeholder="NID" value={draft.nid} disabled readOnly />
            </Line>
            <Line hint="joined_on" icon={faCalendar} onHint={setHelp}>
              <input type="date" aria-label="Joined on" title="Joined on" value={draft.joined_on ?? ''} disabled readOnly />
            </Line>
            <Line hint="status" icon={faToggleOn} onHint={setHelp}>
              <select aria-label="Status" title="Status" value={draft.status} onChange={onDraft('status')}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </Line>
            <button type="submit" disabled={action.busy}>Save changes</button>
          </form>
        </Sheet>
      )}

      {help !== null && <AuthHintSheet sheet={STAFF_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Staff member" waiting="Saving the staff member." />
    </>
  );
}
