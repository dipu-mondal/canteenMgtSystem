import { useState } from 'react';
import { faMoneyBill, faPenToSquare } from '@fortawesome/free-solid-svg-icons';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import { Line, RowIcon, Sheet } from '../components/StaffSheet';
import { Card, ErrorNote, Stat, Table } from '../components/ui';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { STAFF_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

const COLUMNS = ['Sl', 'Name', 'Job', 'Phone', 'Salary', 'Action'];

const isSet = (value) => value !== null && value !== undefined && value !== '';

/**
 * Staff Salary: the manager's side of the staff. The Org Admin adds the staff on Staff
 * Management; the manager sets what each active staff member is paid a month, one line at a time.
 */
export default function StaffSalary() {
  const { data, error, reload } = useApi('/manager/staff');
  const [editing, setEditing] = useState(null);
  const [help, setHelp] = useState(null);
  const action = useAction();

  const staff = data?.staff ?? [];
  const withSalary = staff.filter((member) => isSet(member.monthly_salary));
  const total = withSalary.reduce((sum, member) => sum + Number(member.monthly_salary), 0);

  const openSalary = (member) => setEditing({ ...member, monthly_salary: isSet(member.monthly_salary) ? String(member.monthly_salary) : '' });

  const save = async (event) => {
    event.preventDefault();
    const body = { monthly_salary: editing.monthly_salary === '' ? null : Number(editing.monthly_salary) };
    const result = await action.run('staffSalary', () => api(`/manager/staff/${editing.id}`, { method: 'PATCH', body }));
    if (!result.ok) return;
    setEditing(null);
    await reload();
  };

  return (
    <>
      <Card title="Staff salary summary" subtitle="What the active staff are paid a month. The Org Admin adds the staff.">
        <ErrorNote error={error} />
        <div className="stats">
          <Stat label="Active staff" value={staff.length} />
          <Stat label="Salary set" value={withSalary.length} tone="accent" />
          <Stat label="Not set" value={staff.length - withSalary.length} />
          <Stat label="Monthly total" value={money(total)} />
        </div>
      </Card>

      <Card title="Active staff" subtitle="By name. The icon sets a staff member's monthly salary.">
        <Table head={COLUMNS} search="Search staff" className="table-scroll">
          {staff.length === 0 ? (
            <tr>
              <td className="table-empty" colSpan={COLUMNS.length}>No active staff yet. The Org Admin adds the staff on Staff Management.</td>
            </tr>
          ) : (
            staff.map((member, index) => (
              <tr key={member.id}>
                <td>{index + 1}</td>
                <td>{member.name}</td>
                <td>{member.job_label}</td>
                <td>{member.phone}</td>
                <td>{isSet(member.monthly_salary) ? money(member.monthly_salary) : 'Not set'}</td>
                <td className="row-actions">
                  <RowIcon label={`Set salary for ${member.name}`} icon={faPenToSquare} onClick={() => openSalary(member)} />
                </td>
              </tr>
            ))
          )}
        </Table>
      </Card>

      {editing && (
        <Sheet label="Set salary" title={`Salary for ${editing.name}`} onClose={() => setEditing(null)}>
          <form className="member-form member-form-single" onSubmit={save}>
            <Line hint="monthly_salary" icon={faMoneyBill} onHint={setHelp}>
              <input
                type="number"
                min="0"
                step="0.01"
                aria-label="Monthly salary"
                placeholder="Monthly salary"
                value={editing.monthly_salary}
                onChange={(event) => setEditing({ ...editing, monthly_salary: event.target.value })}
              />
            </Line>
            <button type="submit" disabled={action.busy}>Save salary</button>
          </form>
        </Sheet>
      )}

      {help !== null && <AuthHintSheet sheet={STAFF_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Staff salary" waiting="Saving the salary." />
    </>
  );
}
