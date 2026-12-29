import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faEnvelope,
  faEye,
  faEyeSlash,
  faIdBadge,
  faIdCard,
  faKey,
  faLocationDot,
  faLock,
  faPenToSquare,
  faPhone,
  faToggleOn,
  faUser,
  faUserShield,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import CredentialsCard from '../components/CredentialsCard';
import GeneralMessageOverlay from '../components/GeneralMessageOverlay';
import ViewFacts from '../components/ViewFacts';
import { OverlayHead } from '../components/OverlayShell';
import { Card, ErrorNote, Stat, StatBody, Table } from '../components/ui';
import { MEMBER_HINTS } from '../lib/hintSheets';
import { RESULT_MESSAGES } from '../lib/resultMessages';
import { api } from '../lib/api';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** the two roles the Org Admin hands out; the administrator's own row is not on this page */
const ROSTER_ROLES = ['MANAGER', 'MEMBER'];

const BLANK_FORM = {
  first_name: '',
  last_name: '',
  phone: '',
  short_address: '',
  email: '',
  nid: '',
  login_id: '',
  password: '',
  role: 'MEMBER',
  status: 'ACTIVE',
};

/**
 * The add form: no line carries a label, the placeholder says what the field takes, the leading
 * icon is the hint trigger, and the same words stay on the control for a screen reader.
 */
const ADD_FIELDS = [
  { key: 'first_name', label: 'First name', placeholder: 'First name', icon: faUser, required: true },
  { key: 'last_name', label: 'Last name', placeholder: 'Last name', icon: faUser, required: true },
  { key: 'phone', label: 'Phone', placeholder: 'Phone number', icon: faPhone, required: true },
  { key: 'short_address', label: 'Short address', placeholder: 'Short address', icon: faLocationDot, required: true },
  { key: 'email', label: 'Email (optional)', placeholder: 'Email (optional)', icon: faEnvelope, type: 'email' },
  { key: 'nid', label: 'NID (optional)', placeholder: 'NID (optional)', icon: faIdCard },
  { key: 'login_id', label: 'User id', placeholder: 'User id', icon: faIdBadge },
  { key: 'password', label: 'Password', placeholder: 'Password', icon: faLock, type: 'password' },
];

/**
 * The edit form reads like the add form: no line carries a label, the placeholder says what the
 * field takes, the leading icon opens that field's hint sheet and the same words stay on the
 * control for a screen reader. The first five lines are locked — written once at creation — and
 * are shown so the Org Admin reads the account whole; the rest are the fields the sheet may send.
 */
const EDIT_FIELDS = [
  { key: 'first_name', label: 'First name', placeholder: 'First name', icon: faUser, locked: true },
  { key: 'last_name', label: 'Last name', placeholder: 'Last name', icon: faUser, locked: true },
  { key: 'login_id', label: 'User id', placeholder: 'User id', icon: faIdBadge, locked: true },
  { key: 'password', label: 'Password', placeholder: 'Password', icon: faLock, locked: true },
  { key: 'nid', label: 'NID', placeholder: 'NID (optional)', icon: faIdCard, locked: true },
  { key: 'phone', label: 'Phone', placeholder: 'Phone number', icon: faPhone },
  { key: 'email', label: 'Email', placeholder: 'Email (optional)', icon: faEnvelope, type: 'email' },
  { key: 'short_address', label: 'Short address', placeholder: 'Short address', icon: faLocationDot },
];

const isRoster = (user) => ROSTER_ROLES.includes(user.role);
const roleLabel = (role) => (role === 'MANAGER' ? 'Manager' : 'Member');
const statusLabel = (status) => (status === 'ACTIVE' ? 'Active' : 'Inactive');

/**
 * The fields the edit sheet may send. The sheet shows the name parts, the user id, the password,
 * the NID and the role too, but disabled: whatever is typed or picked in them — even after the
 * browser's disabled attribute is removed — never leaves the page.
 */
const EDITABLE_FIELDS = ['phone', 'email', 'short_address', 'status'];

/** Keyboard activation for the icon controls, which are spans and not native inputs. */
const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/**
 * BR-02 / BR-25: Members Management — the roster's numbers under MEMBER STATISTICS beside the last
 * member added, the roster itself under ADDED MEMBERS read newest first, an add sheet that joins
 * the new account as an active member (it asks for neither role nor status) and closes on success behind a
 * plain notice, a view sheet, an edit sheet that may only touch the phone, the email, the address,
 * the role and the status with the manager's row in capitals, and a reset password icon on the row
 * whose new password goes straight into an info sheet. The role column prints the role as a word;
 * it is never a dropdown on the table.
 */
export default function Members() {
  const { data, error, reload } = useApi('/admin/users');
  const [form, setForm] = useState(BLANK_FORM);
  const [notice, setNotice] = useState(null);
  const [adding, setAdding] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [draft, setDraft] = useState(null);
  const [help, setHelp] = useState(null);
  const action = useAction();

  const users = data?.users ?? [];
  const roster = users.filter(isRoster);
  // the newest account stands at the very top of the table, so the member just added is the first
  // row; two accounts stamped with the same moment fall back to the higher id, the later one
  const addedAt = (user) => (user.created_at ? Date.parse(user.created_at) : 0);
  const ordered = [...roster].sort(
    (a, b) => addedAt(b) - addedAt(a) || (b.id ?? 0) - (a.id ?? 0),
  );
  const lastAdded = ordered[0] ?? null;
  const totals = {
    all: roster.length,
    managers: roster.filter((user) => user.role === 'MANAGER').length,
    members: roster.filter((user) => user.role === 'MEMBER').length,
    active: roster.filter((user) => user.status === 'ACTIVE').length,
  };

  const onForm = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const onDraft = (key) => (event) => setDraft({ ...draft, [key]: event.target.value });

  const openAdd = () => {
    setForm(BLANK_FORM);
    setShowPassword(false);
    setAdding(true);
  };

  const closeAdd = () => {
    setHelp(null);
    setAdding(false);
    setShowPassword(false);
  };

  const create = async (event) => {
    event.preventDefault();
    const result = await action.run('memberCreate', () => api('/admin/users', { method: 'POST', body: form }));
    if (!result.ok) return;
    // the add sheet closes on a successful save and the success sheet carries the notice alone:
    // the login id and the password were typed on the sheet, and are never echoed back
    setHelp(null);
    setAdding(false);
    setShowPassword(false);
    setForm(BLANK_FORM);
    await reload();
  };

  /**
   * BR-25: the row's reset icon hands the account a fresh temporary password, login id unchanged.
   * The wait shows the pending sheet; on success there is no success sheet at all — the new
   * password goes straight into an info sheet, because reading it is the only reason it exists.
   */
  const resetPassword = async (user) => {
    const result = await action.run('memberReset', () => api(`/admin/users/${user.id}/reset-password`, { method: 'POST' }));
    if (!result.ok) return;
    const issued = result.value?.temporary_credentials ?? null;
    // nothing left to wait for: the success sheet is skipped and the info sheet takes over
    action.close();
    // the user id and the password stand on two lines of their own, each with its copy control
    setNotice({
      title: 'New password',
      credentials: issued,
      message: issued === null
        ? RESULT_MESSAGES.memberReset.success
        : 'Hand these to the member now. They are not shown again.',
    });
    await reload();
  };

  const openEdit = (user) => setDraft({
    id: user.id,
    first_name: user.first_name ?? '',
    last_name: user.last_name ?? '',
    login_id: user.login_id ?? '',
    nid: user.nid ?? '',
    phone: user.phone ?? '',
    email: user.email ?? '',
    short_address: user.short_address ?? '',
    role: user.role,
    status: user.status ?? 'ACTIVE',
  });

  const saveEdit = async (event) => {
    event.preventDefault();
    // built from the editable names only: the locked fields on the sheet never travel
    const body = Object.fromEntries(EDITABLE_FIELDS.map((key) => [key, draft[key]]));
    const result = await action.run('memberUpdate', () => api(`/admin/users/${draft.id}`, {
      method: 'PATCH',
      body,
    }));
    if (!result.ok) return;
    // the sheet stays until its cross is pressed, the saved values are already on the row behind it
    await reload();
  };

  /** The leading icon of a field opens that field's hint sheet; it never touches the value. */
  const hintIcon = (key, icon) => (
    <span
      className="field-icon"
      role="button"
      tabIndex={0}
      aria-label={`${MEMBER_HINTS[key].title} help`}
      onClick={() => setHelp(key)}
      onKeyDown={activate(() => setHelp(key))}
    >
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );

  /** A row action: one bare icon, never a page button, so no button plate paints behind it. */
  const rowIcon = (label, icon, run) => (
    <span
      className="row-icon"
      role="button"
      tabIndex={0}
      aria-label={label}
      onClick={run}
      onKeyDown={activate(run)}
    >
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );

  return (
    <>
      <Card title="Member statistics" subtitle="Only one manager is designated per monthly session.">
        <ErrorNote error={error} />
        <div className="stats member-stats">
          <Stat label="Total Members" value={totals.all} />
          <Stat label="Managers" value={totals.managers} />
          <Stat label="Members" value={totals.members} />
          <Stat label="Active" value={totals.active} tone="accent" />
          <div className="stat stat-last">
            <StatBody label="Last member" title={lastAdded?.name ?? ''}>{lastAdded?.name ?? '—'}</StatBody>
          </div>
        </div>
      </Card>

      {/* its own section: the title, its line, then the one full width way into the add sheet */}
      <Card
        title="Add new member"
        subtitle="Every new account signs in with a temporary password, handed over once."
      >
        <button type="button" className="members-add" onClick={openAdd}>
          Add New Member
        </button>
      </Card>

      <Card
        title="Added members"
        subtitle="Newest first. The icons view, update or reset the password."
      >
        <Table
          head={['Sl', 'Fullname', 'Email', 'Phone', 'Role', 'Status', 'Actions']} search="Search members"
          empty="No members added yet."
          className="table-scroll"
        >
          {ordered.map((user, index) => (
            <tr key={user.id}>
              <td>{index + 1}</td>
              <td>{user.name}</td>
              <td>{user.email ?? '—'}</td>
              <td>{user.phone ?? '—'}</td>
              <td className={user.role === 'MANAGER' ? 'role-cell role-manager' : 'role-cell'}>{roleLabel(user.role)}</td>
              <td>
                <span className={`badge ${user.status === 'ACTIVE' ? 'ok' : 'danger'}`}>
                  {statusLabel(user.status)}
                </span>
              </td>
              <td className="row-actions">
                {rowIcon(`View ${user.name}`, faEye, () => setViewing(user))}
                {rowIcon(`Update ${user.name}`, faPenToSquare, () => openEdit(user))}
                {rowIcon(`Reset password of ${user.name}`, faKey, () => resetPassword(user))}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {adding && (
        <div className="member-modal" role="dialog" aria-modal="true" aria-label="Add new member">
          <div className="member-modal-card member-modal-wide">
            {/* the one way out, the same cross the other overlays carry: a span, so no page button
                rule paints a plate behind it */}
            <span
              className="auth-overlay-close member-modal-close"
              role="button"
              tabIndex={0}
              aria-label="Close the add sheet"
              onClick={closeAdd}
              onKeyDown={activate(closeAdd)}
            >
              <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
            </span>
            <OverlayHead />
            <div className="member-modal-body">
              <h2 className="member-modal-title">Add new member</h2>
              <form className="member-form" onSubmit={create}>
                {ADD_FIELDS.map((field) => (
                  <div key={field.key} className="field">
                    <div className="field-wrap">
                      {hintIcon(field.key, field.icon)}
                      <input
                        type={field.key === 'password' && showPassword ? 'text' : (field.type ?? 'text')}
                        aria-label={field.label}
                        placeholder={field.placeholder}
                        value={form[field.key]}
                        onChange={onForm(field.key)}
                        required={field.required}
                      />
                      {field.key === 'password' && (
                        <span
                          className="field-eye"
                          role="button"
                          tabIndex={0}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowPassword(!showPassword)}
                          onKeyDown={activate(() => setShowPassword(!showPassword))}
                        >
                          <FontAwesomeIcon icon={showPassword ? faEyeSlash : faEye} aria-hidden="true" />
                        </span>
                      )}
                    </div>
                  </div>
                ))}
                {/* no role or status here: a new account always joins as an active member (the
                    form sends both), and either can change later on the update sheet or Role
                    Delegation */}
                <button type="submit" disabled={action.busy}>
                  Add member
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {viewing && (
        <div className="member-modal" role="dialog" aria-modal="true" aria-label="View member">
          <div className="member-modal-card member-modal-wide">
            <span
              className="auth-overlay-close member-modal-close"
              role="button"
              tabIndex={0}
              aria-label="Close the view sheet"
              onClick={() => setViewing(null)}
              onKeyDown={activate(() => setViewing(null))}
            >
              <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
            </span>
            <OverlayHead />
            <div className="member-modal-body">
              <h2 className="member-modal-title">Member details</h2>
              {/* the member facts the roster keeps: never the password, never the member id, never
                  the must-change flag, and never the session the account stands on */}
              <ViewFacts
                wide
                caption={roleLabel(viewing.role)}
                name={viewing.name}
                photo={viewing.photo}
                active={viewing.status === 'ACTIVE'}
                rows={[
                  { label: 'Full name', value: viewing.name, icon: faUser },
                  { label: 'First name', value: viewing.first_name ?? '—', icon: faUser },
                  { label: 'Last name', value: viewing.last_name ?? '—', icon: faUser },
                  { label: 'User id', value: viewing.login_id ?? '—', icon: faIdBadge },
                  { label: 'Email', value: viewing.email ?? '—', icon: faEnvelope },
                  { label: 'Phone', value: viewing.phone ?? '—', icon: faPhone },
                  { label: 'NID', value: viewing.nid ?? '—', icon: faIdCard },
                  { label: 'Short address', value: viewing.short_address ?? '—', icon: faLocationDot },
                  { label: 'Role', value: roleLabel(viewing.role), icon: faUserShield, chip: viewing.role === 'MANAGER' ? 'lead' : 'role' },
                  { label: 'Status', value: statusLabel(viewing.status), icon: faToggleOn, chip: viewing.status === 'ACTIVE' ? 'ok' : 'off' },
                ]}
              />
            </div>
          </div>
        </div>
      )}

      {draft && (
        <div className="member-modal" role="dialog" aria-modal="true" aria-label="Edit member">
          <div className="member-modal-card member-modal-wide">
            <span
              className="auth-overlay-close member-modal-close"
              role="button"
              tabIndex={0}
              aria-label="Close the edit sheet"
              onClick={() => setDraft(null)}
              onKeyDown={activate(() => setDraft(null))}
            >
              <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
            </span>
            <OverlayHead />
            <div className="member-modal-body">
              <h2 className="member-modal-title">Edit member</h2>
              <form className="member-form" onSubmit={saveEdit}>
                {/* no line carries a label: the placeholder says what the field takes, the leading
                    icon opens its hint sheet, and the same words stay on the control for a screen
                    reader. The five locked lines are disabled and read only, and the api strips
                    them before validation anyway */}
                {EDIT_FIELDS.map((field) => (
                  <div key={field.key} className="field">
                    <div className="field-wrap">
                      {hintIcon(field.key, field.icon)}
                      <input
                        type={field.type ?? 'text'}
                        aria-label={field.label}
                        placeholder={field.placeholder}
                        value={field.locked ? (field.key === 'password' ? '' : (draft[field.key] ?? '')) : draft[field.key]}
                        onChange={onDraft(field.key)}
                        disabled={Boolean(field.locked)}
                        readOnly={Boolean(field.locked)}
                      />
                    </div>
                  </div>
                ))}
                <div className="field">
                  <div className="field-wrap">
                    {hintIcon('role', faUserShield)}
                    {/* the role is shown, not changed, on the update sheet */}
                    <select aria-label="Role" value={draft.role} onChange={onDraft('role')} disabled>
                      <option value="MEMBER">Member</option>
                      <option value="MANAGER">Manager</option>
                    </select>
                  </div>
                </div>
                <div className="field">
                  <div className="field-wrap">
                    {hintIcon('status', faToggleOn)}
                    <select aria-label="Status" value={draft.status} onChange={onDraft('status')}>
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                    </select>
                  </div>
                </div>
                <button type="submit" disabled={action.busy}>
                  Save changes
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {help !== null && <AuthHintSheet sheet={MEMBER_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Member account" waiting="Saving the account." />

      {notice !== null && (
        <GeneralMessageOverlay
          tone="info"
          title={notice.title}
          message={notice.message}
          onClose={() => setNotice(null)}
        >
          {notice.credentials && <CredentialsCard loginId={notice.credentials.login_id} password={notice.credentials.password} />}
        </GeneralMessageOverlay>
      )}
    </>
  );
}
