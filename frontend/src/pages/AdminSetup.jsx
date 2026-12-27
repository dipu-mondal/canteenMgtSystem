import {
  faBuilding,
  faCity,
  faEnvelope,
  faLocationDot,
  faMap,
  faPhone,
  faRoad,
  faTag,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import { Card, Field } from '../components/ui';
import { api } from '../lib/api';
import { composeAddress, districtNames, divisionNames, readAddress, thanaNames } from '../lib/bdLocations';
import { monthOfNow } from '../lib/format';
import { SETUP_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';

/** Keyboard activation for the icon controls, which are spans and not native inputs. */
const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/** BR-01: the organization profile is configured once. */
export default function AdminSetup() {
  const { session, refresh } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    slogan: '',
    email: '',
    address: '',
    area: '',
    division: '',
    district: '',
    thana: '',
    phone: '',
    month_year: monthOfNow(),
    breakfast_rate: 40,
    lunch_rate: 70,
    dinner_rate: 65,
  });
  const action = useAction();
  const [help, setHelp] = useState(null);

  useEffect(() => {
    api('/admin/setup')
      .then((data) => {
        const c   = data.canteen;
        const raw = c?.address || '';
        const parsed = readAddress(raw);
        setForm((current) => ({
          ...current,
          name: c?.name ?? '',
          slogan: c?.slogan ?? '',
          email: c?.email ?? '',
          address: raw,
          // stored columns win; a canteen saved before they existed is split out of its address
          division: (c?.division && c.division.trim()) || parsed.division,
          district: (c?.district && c.district.trim()) || parsed.district,
          thana: (c?.thana && c.thana.trim()) || parsed.thana,
          area: (c?.area && c.area.trim()) || parsed.area,
          phone: c?.phone ?? '',
        }));
      })
      .catch(() => {});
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

  const set = (key) => (event) => {
    const value = event.target.value;
    setForm((current) => ({ ...current, [key]: value }));
  };

  // a narrower unit cannot survive a wider one changing, so it is cleared with it
  const setDivision = (event) => {
    const division = event.target.value;
    setForm((current) => ({ ...current, division, district: '', thana: '' }));
  };

  const setDistrict = (event) => {
    const district = event.target.value;
    setForm((current) => ({ ...current, district, thana: '' }));
  };

  const submit = async (event) => {
    event.preventDefault();

    const body = new FormData();
    Object.entries({
      ...form,
      address: composeAddress(form),
      breakfast_rate: Number(form.breakfast_rate),
      lunch_rate: Number(form.lunch_rate),
      dinner_rate: Number(form.dinner_rate),
    }).forEach(([key, value]) => body.append(key, value === null ? '' : String(value)));
    // cut-offs are Meal Management's: the server gives a new month its defaults, and sending
    // them from here would undo what the admin set there
    // php only reads multipart on POST, so the verb travels with the body
    body.append('_method', 'PUT');

    const result = await action.run('generalSetup', () => api('/admin/setup', { method: 'POST', body }));
    if (!result.ok) return;
    // the sheet stays until its cross is pressed: no timer, no walk away on its own
    await refresh();
  };

  /** The cross of the saved sheet is what walks the Org Admin on to the dashboard. */
  const leaveSheet = () => {
    const saved = action.done;
    action.close();
    if (saved) navigate('/admin/dashboard', { replace: true });
  };

  /** The leading icon of a field opens that field's hint sheet; it never touches the value. */
  const hintIcon = (key, icon) => (
    <span
      className="field-icon"
      role="button"
      tabIndex={0}
      aria-label={`${SETUP_HINTS[key].title} help`}
      onClick={() => setHelp(key)}
      onKeyDown={activate(() => setHelp(key))}
    >
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );

  return (
    <Card title="Organization setup" subtitle="Saved once; the dashboard unlocks right after.">
      <form className="form" onSubmit={submit}>
        <div className="grid three">
          <Field label="Organization name">
            <div className="field-wrap">
              {hintIcon('name', faBuilding)}
              <input value={form.name} readOnly disabled aria-label="Organization name" />
            </div>
          </Field>
          <Field label="Slogan">
            <div className="field-wrap">
              {hintIcon('slogan', faTag)}
              <input value={form.slogan} onChange={set('slogan')} placeholder="Your canteen tagline" />
            </div>
          </Field>
          <Field label="Email">
            <div className="field-wrap">
              {hintIcon('email', faEnvelope)}
              <input
                type="email"
                value={form.email}
                onChange={set('email')}
                placeholder="canteen@example.com"
                autoComplete="email"
              />
            </div>
          </Field>
          <Field label="Phone">
            <div className="field-wrap">
              {hintIcon('phone', faPhone)}
              <input
                value={form.phone}
                onChange={set('phone')}
                placeholder="01XXXXXXXXX"
                inputMode="tel"
                autoComplete="tel"
              />
            </div>
          </Field>
          <Field label="Division">
            <div className="field-wrap">
              {hintIcon('division', faMap)}
              <select value={form.division} onChange={setDivision}>
                <option value="">Select division</option>
                {divisionNames().map((division) => (
                  <option key={division} value={division}>{division}</option>
                ))}
              </select>
            </div>
          </Field>
          <Field label="District">
            <div className="field-wrap">
              {hintIcon('district', faCity)}
              <select value={form.district} onChange={setDistrict} disabled={!form.division}>
                <option value="">Select district</option>
                {districtNames(form.division).map((district) => (
                  <option key={district} value={district}>{district}</option>
                ))}
              </select>
            </div>
          </Field>
          <Field label="Thana / Upazila">
            <div className="field-wrap">
              {hintIcon('thana', faLocationDot)}
              <select value={form.thana} onChange={set('thana')} disabled={!form.district}>
                <option value="">Select thana</option>
                {thanaNames(form.division, form.district).map((thana) => (
                  <option key={thana} value={thana}>{thana}</option>
                ))}
              </select>
            </div>
          </Field>
          <Field label="Area">
            <div className="field-wrap">
              {hintIcon('area', faRoad)}
              <input value={form.area} onChange={set('area')} placeholder="Road, block, landmark" />
            </div>
          </Field>
          <Field label="Setup">
            <button type="submit" className="setup-submit" disabled={action.busy}>
              {session?.setup_completed ? 'Save settings' : 'Finish setup'}
            </button>
          </Field>
        </div>
      </form>

      <ActionOverlays action={action} label="Canteen setup" waiting="Saving the setup." onClose={leaveSheet} />

      {help !== null && <AuthHintSheet sheet={SETUP_HINTS[help]} onClose={() => setHelp(null)} />}
    </Card>
  );
}
