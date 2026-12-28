import {
  faBriefcase,
  faCakeCandles,
  faDoorOpen,
  faDroplet,
  faEnvelope,
  faIdCard,
  faLocationDot,
  faPeopleArrows,
  faPhone,
  faUser,
  faUserShield,
  faUserTag,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import MemberPhoto from '../components/MemberPhoto';
import PasswordChangeForm from '../components/PasswordChangeForm';
import { Card, ErrorNote } from '../components/ui';
import { api } from '../lib/api';
import { ACCOUNT_HINTS } from '../lib/hintSheets';
import { submitCellClass } from '../lib/formGrid';
import { landingPath } from '../lib/routing';
import useAction from '../lib/useAction';
import './accountSettings.css';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

/** The boxes the member fills. Name, user id, NID, role, email and address are the Org Admin's: shown locked. */
const EMPTY = {
  phone: '',
  date_of_birth: '',
  blood_group: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  emergency_contact_relation: '',
  profession: '',
  room_no: '',
};

/**
 * Everything but room and profession is required, the photo too. Left empty a box is only wrong
 * once a save is tried, the way the sign-in form reads.
 */
const REQUIRED = [
  'photo', 'phone', 'date_of_birth', 'blood_group',
  'emergency_contact_name', 'emergency_contact_phone', 'emergency_contact_relation',
];

/** The order the cursor walks when a save is refused: the first wrong field in this list takes it. */
const ORDER = [
  'photo', 'phone', 'date_of_birth', 'blood_group', 'profession', 'room_no',
  'emergency_contact_name', 'emergency_contact_phone', 'emergency_contact_relation',
];

const PHONE = /^\+?\d{10,15}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What is wrong with a filled value, or null. An empty value is the required check's business. */
export function fieldProblem(field, value, today) {
  const text = String(value ?? '').trim();
  if (text === '') return null;
  if (field === 'phone' || field === 'emergency_contact_phone') {
    return PHONE.test(text.replace(/[\s-]/g, '')) ? null : 'phone';
  }
  if (field === 'email') return EMAIL.test(text) ? null : 'email';
  if (field === 'date_of_birth') return text < today ? null : 'future';
  if (field === 'blood_group') return BLOOD_GROUPS.includes(text) ? null : 'blood';
  return null;
}

/** Keyboard activation for the icon controls, which are spans and not native inputs. */
const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/**
 * Account Settings: a Member (or a Manager, who also dines) sees the details the Org Admin
 * entered, locked except the phone, and fills their own, photo included. No field carries a label: the placeholder names it, and its leading
 * icon opens the field's hint sheet. Wrong data turns the box red the way the sign-in form does,
 * and nothing is written beside it. Until the first save every other menu stays closed.
 */
export default function AccountSettings() {
  const { session, refresh } = useAuth();
  const navigate = useNavigate();
  const action = useAction();
  const [profile, setProfile] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [firstSave, setFirstSave] = useState(false);
  const [help, setHelp] = useState(null);
  const [touched, setTouched] = useState({});
  const [tried, setTried] = useState(false);
  const [serverMark, setServerMark] = useState({});
  const [dateFocused, setDateFocused] = useState(false);
  const boxes = useRef({});
  const camera = useRef(null);

  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    api('/member/profile')
      .then((data) => {
        const p = data.profile ?? {};
        setProfile(p);
        setForm(Object.fromEntries(Object.keys(EMPTY).map((key) => [key, p[key] ?? ''])));
      })
      .catch(setLoadError);
  }, []);

  // the hint sheet closes on Escape, the way every other sheet in the app does
  useEffect(() => {
    if (help === null) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setHelp(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [help]);

  const pending = profile ? !profile.profile_completed : false;

  const hasPhoto = Boolean(profile?.photo);
  const isEmpty = (field) => (field === 'photo' ? !hasPhoto : String(form[field] ?? '').trim() === '');
  // wrong data turns the box red once the cursor has left it; an empty required box only once a
  // save is tried; a box the api refused stays red until it is edited
  const invalid = (field) =>
    Boolean(serverMark[field])
    || (fieldProblem(field, form[field], today) !== null && (touched[field] || tried))
    || (tried && REQUIRED.includes(field) && isEmpty(field));

  const set = (field) => (event) => {
    const value = event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
    setServerMark((current) => (current[field] ? { ...current, [field]: false } : current));
  };

  const touch = (field) => () => setTouched((current) => (current[field] ? current : { ...current, [field]: true }));

  const focusFirst = (fields) => {
    const first = ORDER.find((field) => fields.includes(field));
    if (first === 'photo') camera.current?.focus();
    else if (first) boxes.current[first]?.focus();
  };

  const submit = async (event) => {
    event.preventDefault();
    setTried(true);
    setServerMark({});

    // wrong or missing data never reaches the api: the boxes turn red and the cursor goes there
    const wrong = ORDER.filter(
      (field) => fieldProblem(field, form[field], today) !== null || (REQUIRED.includes(field) && isEmpty(field)),
    );
    if (wrong.length > 0) {
      focusFirst(wrong);
      return;
    }

    setFirstSave(pending);
    const result = await action.run('accountSettings', () =>
      api('/member/profile', { method: 'PUT', body: form }),
    );

    if (result.ok) {
      setProfile(result.value.profile);
      await refresh();
      return;
    }

    // a field the api turns down is a red box, not a sheet: nothing is printed beside it
    const refused = Object.keys(result.failure?.payload?.errors ?? {}).filter((field) => field in EMPTY || field === 'photo');
    if (result.failure?.status === 422 && refused.length > 0) {
      action.close();
      setServerMark(Object.fromEntries(refused.map((field) => [field, true])));
      focusFirst(refused);
    }
    // anything else is the connection or the server: the failure sheet says so
  };

  /** The cross of the saved sheet: a first save walks the member on to their dashboard. */
  const leaveSheet = async () => {
    const saved = action.done;
    action.close();
    if (saved && firstSave) {
      const me = await refresh();
      navigate(landingPath(me ?? session), { replace: true });
    }
  };

  // the leading icon of a field is its help trigger. Its name carries "help" so it never answers
  // to the field's own name.
  const hintIcon = (field, icon) => (
    <span
      className="field-icon"
      role="button"
      tabIndex={0}
      aria-label={`${ACCOUNT_HINTS[field].title} help`}
      onClick={() => setHelp(field)}
      onKeyDown={activate(() => setHelp(field))}
    >
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );

  /** A read-only box: what the Org Admin set, shown but never sent. */
  const locked = (field, icon, placeholder, value) => (
    <div className="field" key={field}>
      <div className="field-wrap">
        {hintIcon(field, icon)}
        <input value={value ?? ''} placeholder={placeholder} aria-label={placeholder} readOnly disabled />
      </div>
    </div>
  );

  /** An editable box: no label, the placeholder names it, the leading icon explains it. */
  const box = (field, icon, placeholder, extra = {}) => (
    <div className="field" key={field}>
      <div className="field-wrap">
        {hintIcon(field, icon)}
        <input
          ref={(node) => { boxes.current[field] = node; }}
          value={form[field]}
          onChange={set(field)}
          onBlur={touch(field)}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-invalid={invalid(field)}
          {...extra}
        />
      </div>
    </div>
  );

  // a date box shows its placeholder while empty; it turns into the calendar once it is used
  const dateType = dateFocused || form.date_of_birth ? 'date' : 'text';

  // every cell of the form, in reading order; Save takes the cell after the last of them
  const cells = [
    locked('name', faUser, 'Name', profile?.name),
    locked('login_id', faUserTag, 'User id', profile?.login_id),
    locked('nid', faIdCard, 'NID', profile?.nid),
    locked('role', faUserShield, 'Role', profile?.role_label),
    box('phone', faPhone, 'Phone', { inputMode: 'tel', autoComplete: 'tel' }),
    locked('email', faEnvelope, 'Email', profile?.email),
    locked('short_address', faLocationDot, 'Short address', profile?.short_address),
    box('date_of_birth', faCakeCandles, 'Date of birth', {
      type: dateType,
      max: today,
      onFocus: () => setDateFocused(true),
      onBlur: () => {
        setDateFocused(false);
        touch('date_of_birth')();
      },
    }),
    <div className="field" key="blood_group">
      <div className="field-wrap">
        {hintIcon('blood_group', faDroplet)}
        <select
          ref={(node) => { boxes.current.blood_group = node; }}
          value={form.blood_group}
          onChange={set('blood_group')}
          onBlur={touch('blood_group')}
          aria-label="Blood group"
          aria-invalid={invalid('blood_group')}
        >
          <option value="">Blood group</option>
          {BLOOD_GROUPS.map((group) => (
            <option key={group} value={group}>{group}</option>
          ))}
        </select>
      </div>
    </div>,
    box('profession', faBriefcase, 'Profession / institution (optional)'),
    box('room_no', faDoorOpen, 'Room / seat no. (optional)'),
    box('emergency_contact_name', faUser, 'Emergency contact name'),
    box('emergency_contact_phone', faPhone, 'Emergency contact phone', { inputMode: 'tel' }),
    box('emergency_contact_relation', faPeopleArrows, 'Relation, e.g. Father'),
  ];

  return (
    <>
      <Card
        title="Account settings"
        subtitle={
          pending
            ? 'Check the details your canteen entered, fill in the rest and save. The other menus open right after.'
            : 'Keep your details up to date.'
        }
      >
        <ErrorNote error={loadError} />

        <MemberPhoto
          photo={profile?.photo ?? null}
          name={profile?.name ?? session?.user?.name}
          invalid={invalid('photo')}
          cameraRef={camera}
          onSaved={(photo) => {
            setProfile((current) => ({ ...current, photo }));
            setServerMark((current) => (current.photo ? { ...current, photo: false } : current));
          }}
        />

        <form className="form account-form" onSubmit={submit} noValidate>
          {/* one grid, three to a row, no section headings: the fields, then Save */}
          <div className="grid three">
            {cells}
            <div className={submitCellClass(cells.length)}>
              <button type="submit" className="setup-submit" disabled={action.busy || !profile}>
                {pending ? 'Save and open my menus' : 'Save changes'}
              </button>
            </div>
          </div>
        </form>

        <ActionOverlays
          action={action}
          label="Account settings"
          waiting="Saving your account settings."
          onClose={leaveSheet}
        />

        {help !== null && <AuthHintSheet sheet={ACCOUNT_HINTS[help]} onClose={() => setHelp(null)} />}
      </Card>

      {/* the member's own password, in a form of its own under the profile */}
      <PasswordChangeForm />
    </>
  );
}
