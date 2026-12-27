import { useEffect, useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { Card, ErrorNote, Field, Stat } from '../components/ui';
import { api } from '../lib/api';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

const SLOTS = [
  { key: 'breakfast', label: 'Breakfast 🍳' },
  { key: 'lunch', label: 'Lunch 🍛' },
  { key: 'dinner', label: 'Dinner 🍽' },
];

const ONE_MEAL_ON = 'Keep at least one meal on: members need something to book.';

const slotsFrom = (data) =>
  Object.fromEntries(
    SLOTS.map(({ key }) => {
      const slot = data?.slots?.[key] ?? {};
      return [
        key,
        {
          enabled: Boolean(slot.enabled),
          max_meals: slot.max_meals ?? 3,
          time: slot.cutoff?.time ?? '',
          offset_days: slot.cutoff?.offset_days ?? 0,
        },
      ];
    }),
  );

const windowText = (days) => {
  const n = Number(days);
  if (n === 0) return 'Members can book for today only.';
  return `Members can book today and up to ${n} day${n === 1 ? '' : 's'} ahead, within the current month.`;
};

/**
 * Meal Management: the Org Admin predefines the booking rules every member follows. The booking
 * window (how many days ahead; 0 = today only) and the meal slots (which meals the canteen offers,
 * the most meals per slot per day, and each slot's cut-off) each save on their own button.
 * Past days stay locked.
 */
export default function MealManagement() {
  const { data, error, reload } = useApi('/admin/meal-settings');
  const [days, setDays] = useState(7);
  const [slots, setSlots] = useState(() => slotsFrom(null));
  const action = useAction();

  useEffect(() => {
    if (!data) return;
    setDays(data.advance_booking_days ?? 7);
    setSlots(slotsFrom(data));
  }, [data]);

  const session = data?.session ?? null;
  const saved = slotsFrom(data);
  const savedDays = Number(data?.advance_booking_days ?? 7);
  const noneOn = SLOTS.every(({ key }) => !slots[key].enabled);

  const setSlot = (key, field, value) =>
    setSlots((current) => ({ ...current, [key]: { ...current[key], [field]: value } }));

  const saveWindow = async (event) => {
    event.preventDefault();
    const result = await action.run('saveBookingWindow', () =>
      api('/admin/meal-settings', { method: 'PUT', body: { advance_booking_days: Number(days) } }),
    );
    if (result.ok) await reload();
  };

  const saveSlots = async (event) => {
    event.preventDefault();
    const body = {
      enabled: Object.fromEntries(SLOTS.map(({ key }) => [key, slots[key].enabled])),
      max_meals: Object.fromEntries(SLOTS.map(({ key }) => [key, Number(slots[key].max_meals)])),
    };

    if (session) {
      body.cutoffs = Object.fromEntries(
        SLOTS.filter(({ key }) => slots[key].enabled && slots[key].time).map(({ key }) => [
          key,
          { time: slots[key].time, offset_days: Number(slots[key].offset_days) },
        ]),
      );
    }

    const result = await action.run('saveMealSlots', () => api('/admin/meal-settings', { method: 'PUT', body }));
    if (result.ok) await reload();
  };

  return (
    <>
      <Card title="Meal Management summary" subtitle="The booking rules every member follows, as saved now.">
        <ErrorNote error={error} />
        <div className="stats member-stats">
          <Stat label="Book ahead" value={savedDays === 0 ? 'Today only' : `${savedDays} day${savedDays === 1 ? '' : 's'}`} tone="accent" />
          {SLOTS.map(({ key }) => (
            <Stat key={key} label={`${key} max`} value={saved[key].enabled ? saved[key].max_meals : 'Off'} />
          ))}
          <Stat label="Cut-offs" value={session?.month_year ?? '—'} />
        </div>
      </Card>

      <Card title="Booking window" subtitle="How far ahead members may book. Past days always stay locked.">
        <form className="form" onSubmit={saveWindow}>
          {/* the box and its save button share one row, the button on the right */}
          <div className="booking-window-row">
            <Field label="Days in advance">
              <input type="number" min="0" max="31" required value={days} onChange={(event) => setDays(event.target.value)} />
            </Field>
            <button type="submit" disabled={action.busy || !data}>
              Save booking window
            </button>
          </div>
          <p className="muted small">{windowText(days)} Set 0 to allow today only.</p>
        </form>
      </Card>

      <Card
        title="Meal slots"
        subtitle={
          session
            ? `Tick the meals your canteen offers, with the most meals per day and the last time to book. Cut-offs apply to ${session.month_year} and carry into the next month.`
            : 'Tick the meals your canteen offers and the most meals per day. Cut-offs can be set once a monthly session is open.'
        }
      >
        <form className="form" onSubmit={saveSlots}>
          <div className="meal-slots">
            {SLOTS.map(({ key, label }) => {
              const slot = slots[key];
              const off = !slot.enabled;
              return (
                <div key={key} className={`meal-slot-row${off ? ' is-off' : ''}`}>
                  <label className="meal-offer">
                    <input type="checkbox" checked={slot.enabled} onChange={(event) => setSlot(key, 'enabled', event.target.checked)} />
                    <span>Offer {label}</span>
                  </label>
                  <Field label="Max meals">
                    <input
                      type="number"
                      min="1"
                      max="10"
                      required={!off}
                      disabled={off}
                      aria-label={`${label} · max meals`}
                      value={slot.max_meals}
                      onChange={(event) => setSlot(key, 'max_meals', event.target.value)}
                    />
                  </Field>
                  <Field label="Cut-off time">
                    <input
                      type="time"
                      disabled={off || !session}
                      required={!off && Boolean(session)}
                      value={slot.time}
                      onChange={(event) => setSlot(key, 'time', event.target.value)}
                    />
                  </Field>
                  <Field label="Cut-off day">
                    <select disabled={off || !session} value={String(slot.offset_days)} onChange={(event) => setSlot(key, 'offset_days', event.target.value)}>
                      <option value="0">Same day</option>
                      <option value="-1">Day before</option>
                    </select>
                  </Field>
                </div>
              );
            })}
          </div>
          {noneOn && <p className="muted small">{ONE_MEAL_ON}</p>}
          <button type="submit" disabled={action.busy || !data || noneOn}>
            Save meal slots
          </button>
        </form>
      </Card>

      <ActionOverlays action={action} label="Meal rules" waiting="Saving the booking rules for every member." />
    </>
  );
}
