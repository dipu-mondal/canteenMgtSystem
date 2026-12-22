import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import ActionOverlays from '../components/ActionOverlays';
import { Card, Field } from '../components/ui';
import { api } from '../lib/api';
import { monthOfNow } from '../lib/format';
import useAction from '../lib/useAction';

/** BR-01: the organization profile, slots, prices and cut-offs are configured once. */
export default function AdminSetup() {
  const { session, refresh } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    slogan: '',
    address: '',
    phone: '',
    breakfast_enabled: true,
    lunch_enabled: true,
    dinner_enabled: true,
    month_year: monthOfNow(),
    breakfast_rate: 40,
    lunch_rate: 70,
    dinner_rate: 65,
    breakfast_cutoff: '22:00',
    lunch_cutoff: '09:00',
    dinner_cutoff: '15:00',
  });
  const [logo, setLogo] = useState(null);
  const action = useAction();
  const [logoPreview, setLogoPreview] = useState(null);

  useEffect(() => {
    api('/admin/setup')
      .then((data) => {
        setForm((current) => ({
          ...current,
          name: data.canteen?.name ?? '',
          slogan: data.canteen?.slogan ?? '',
          address: data.canteen?.address ?? '',
          phone: data.canteen?.phone ?? '',
          breakfast_enabled: data.canteen?.slots?.breakfast ?? true,
          lunch_enabled: data.canteen?.slots?.lunch ?? true,
          dinner_enabled: data.canteen?.slots?.dinner ?? true,
        }));
        setLogoPreview(data.canteen?.logo ?? null);
      })
      .catch(() => {});
  }, []);

  const set = (key) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event) => {
    event.preventDefault();

    const body = new FormData();
    Object.entries({
      ...form,
      breakfast_rate: Number(form.breakfast_rate),
      lunch_rate: Number(form.lunch_rate),
      dinner_rate: Number(form.dinner_rate),
    }).forEach(([key, value]) => body.append(key, value === null ? '' : String(value)));
    body.append(
      'cutoffs_json',
      JSON.stringify({
        breakfast: { time: form.breakfast_cutoff, offset_days: -1 },
        lunch: { time: form.lunch_cutoff, offset_days: 0 },
        dinner: { time: form.dinner_cutoff, offset_days: 0 },
      }),
    );
    if (logo) {
      body.append('logo', logo);
    }
    // a file must travel as multipart, and php only reads multipart on POST: spoof the verb
    body.append('_method', 'PUT');

    const result = await action.run('generalSetup', () => api('/admin/setup', { method: 'POST', body }));
    if (!result.ok) return;
    await refresh();
    navigate('/admin/dashboard', { replace: true });
  };

  return (
    <Card title="Organization setup" subtitle="Saved once; the dashboard unlocks right after.">
      <form className="form" onSubmit={submit}>
        <div className="logo-field">
          {logoPreview === null ? (
            <div className="logo-preview logo-preview--empty">{(form.name.trim()[0] ?? '.').toUpperCase()}</div>
          ) : (
            <img className="logo-preview" src={logoPreview} alt="Canteen logo" />
          )}
          <Field label="Canteen logo">
            <input
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setLogo(file);
                setLogoPreview(file === null ? null : URL.createObjectURL(file));
              }}
            />
          </Field>
        </div>

        <div className="grid two">
          <Field label="Organization name">
            <input value={form.name} onChange={set('name')} required />
          </Field>
          <Field label="Slogan">
            <input value={form.slogan} onChange={set('slogan')} placeholder="Your canteen tagline" />
          </Field>
        </div>

        <Field label="Phone">
          <input value={form.phone} onChange={set('phone')} />
        </Field>

        <Field label="Address">
          <input value={form.address} onChange={set('address')} />
        </Field>

        <h3>Active meal slots</h3>
        <div className="row">
          {['breakfast', 'lunch', 'dinner'].map((slot) => (
            <label key={slot} className="check">
              <input type="checkbox" checked={form[`${slot}_enabled`]} onChange={set(`${slot}_enabled`)} />
              {slot}
            </label>
          ))}
        </div>

        <h3>First monthly session</h3>
        <div className="grid four">
          <Field label="Month">
            <input value={form.month_year} onChange={set('month_year')} placeholder="2026-12" />
          </Field>
          <Field label="Breakfast rate">
            <input type="number" min="0" value={form.breakfast_rate} onChange={set('breakfast_rate')} />
          </Field>
          <Field label="Lunch rate">
            <input type="number" min="0" value={form.lunch_rate} onChange={set('lunch_rate')} />
          </Field>
          <Field label="Dinner rate">
            <input type="number" min="0" value={form.dinner_rate} onChange={set('dinner_rate')} />
          </Field>
        </div>

        <div className="grid three">
          <Field label="Breakfast cut-off (previous day)">
            <input value={form.breakfast_cutoff} onChange={set('breakfast_cutoff')} />
          </Field>
          <Field label="Lunch cut-off">
            <input value={form.lunch_cutoff} onChange={set('lunch_cutoff')} />
          </Field>
          <Field label="Dinner cut-off">
            <input value={form.dinner_cutoff} onChange={set('dinner_cutoff')} />
          </Field>
        </div>

        <button type="submit" disabled={action.busy}>
          {session?.setup_completed ? 'Save settings' : 'Finish setup'}
        </button>
      </form>

      <ActionOverlays action={action} label="Canteen setup" waiting="Saving the setup." />
    </Card>
  );
}
