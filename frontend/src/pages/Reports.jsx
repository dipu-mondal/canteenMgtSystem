import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowRightArrowLeft,
  faCalendarDay,
  faCalendarDays,
  faChevronRight,
  faFilter,
  faMoneyBillWave,
  faUserGear,
  faUserPlus,
  faScaleBalanced,
  faToggleOn,
  faUser,
  faUserTag,
  faUtensils,
} from '@fortawesome/free-solid-svg-icons';

import { useAuth } from '../auth/AuthContext';
import AuthHintSheet from '../components/AuthHintSheet';
import { Line, Sheet } from '../components/StaffSheet';
import { Card } from '../components/ui';
import {
  BALANCE_LABELS,
  BOOKING_STATUS_LABELS,
  EVENT_LABELS,
  METHOD_LABELS,
  REPORT_GROUPS,
  REPORT_HINTS,
  ROLE_LABELS,
  STATUS_LABELS,
  TXN_TYPE_LABELS,
  defaultOptions,
  optionsQuery,
  reportsFor,
} from '../lib/reportCatalog';
import { isReportLocked, roleOf } from '../lib/routing';
import { useApi } from '../lib/useApi';

/** The first and last day of a YYYY-MM month, for the date pickers' limits. */
function monthBounds(month) {
  if (!/^\d{4}-\d{2}$/.test(month ?? '')) return {};
  const [year, mon] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return { min: `${month}-01`, max: `${month}-${String(last).padStart(2, '0')}` };
}

const monthLabel = (month) => {
  if (!/^\d{4}-\d{2}$/.test(month ?? '')) return month;
  const [year, mon] = month.split('-').map(Number);
  return new Date(Date.UTC(year, mon - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

/** A tile on the page: the report's icon, its name and one line on what it prints. */
function ReportTile({ report, onOpen }) {
  return (
    <button type="button" className="report-tile" onClick={() => onOpen(report)} aria-label={`${report.title} report`}>
      <span className="report-tile-icon" aria-hidden="true">
        <FontAwesomeIcon icon={report.icon} />
      </span>
      <span className="report-tile-text">
        <span className="report-tile-title">{report.title}</span>
        <span className="report-tile-blurb">{report.blurb}</span>
      </span>
      <FontAwesomeIcon icon={faChevronRight} className="report-tile-go" aria-hidden="true" />
    </button>
  );
}

/**
 * The options sheet a tile opens: only the fields that report reads, each already on a sensible
 * pick, so Generate report works straight away. Generate report leaves for the print preview.
 */
function OptionsSheet({ report, context, onClose }) {
  const navigate = useNavigate();
  const months = context?.months ?? [];
  const people = context?.people ?? [];
  const staff = context?.staff ?? [];
  const [options, setOptions] = useState(() => defaultOptions(report, months));
  const [help, setHelp] = useState(null);
  const [problem, setProblem] = useState('');

  const has = (field) => report.fields.includes(field);
  const set = (key) => (event) => {
    setProblem('');
    const value = event.target.value;
    // a new month moves the day range with it, so a stale day never points outside the month
    setOptions((current) => (key === 'month' ? { ...current, month: value, from: has('from') ? '' : undefined, to: has('to') ? '' : undefined } : { ...current, [key]: value }));
  };
  // the day pickers stay inside the picked month; a period report runs across months
  const bounds = has('month') ? monthBounds(options.month) : {};
  const needsMonth = has('month') && months.length === 0;
  const period = Boolean(report.period);

  const generate = (event) => {
    event.preventDefault();
    if (period && (!options.from || !options.to)) {
      setProblem('Pick both the From and the To date.');
      return;
    }
    if (options.from && options.to && options.from > options.to) {
      setProblem('The From date must be on or before the To date.');
      return;
    }
    const query = optionsQuery(options);
    navigate(`/reports/print/${report.key}${query ? `?${query}` : ''}`);
  };

  const line = (hint, icon, control) => (
    <Line hint={hint} icon={icon} onHint={setHelp} hints={REPORT_HINTS}>{control}</Line>
  );

  return (
    <>
      <Sheet label={`${report.title} options`} title={`${report.title} report`} wide onClose={onClose}>
        <p className="report-sheet-note">{report.blurb}</p>
        <form className="member-form report-form" onSubmit={generate}>
          {has('month') && line('month', faCalendarDays,
            <select aria-label="Month" title="Month" value={options.month} onChange={set('month')} required disabled={needsMonth}>
              {needsMonth && <option value="">No monthly session yet</option>}
              {months.map((month) => (
                <option key={month.month_year} value={month.month_year}>
                  {monthLabel(month.month_year)}{month.status === 'CLOSED' ? ' (closed)' : ''}
                </option>
              ))}
            </select>)}

          {has('member') && line('member', faUser,
            <select aria-label="Member" title="Member" value={options.member} onChange={set('member')}>
              <option value="">Everyone</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>{person.name}{person.role === 'MANAGER' ? ' (manager)' : ''}</option>
              ))}
            </select>)}

          {has('from') && line('from', faCalendarDay,
            <input type="date" aria-label="From date" title="From date" value={options.from} min={bounds.min} max={bounds.max} onChange={set('from')} required={period} />)}

          {has('to') && line('to', faCalendarDay,
            <input type="date" aria-label="To date" title="To date" value={options.to} min={bounds.min} max={bounds.max} onChange={set('to')} required={period} />)}

          {has('txn_type') && line('txn_type', faArrowRightArrowLeft,
            <select aria-label="Transaction type" title="Transaction type" value={options.txn_type} onChange={set('txn_type')}>
              {Object.entries(TXN_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>)}

          {has('event') && line('event', faUserPlus,
            <select aria-label="Event" title="Event" value={options.event} onChange={set('event')}>
              {Object.entries(EVENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>)}

          {has('staff') && line('staff', faUserGear,
            <select aria-label="Staff member" title="Staff member" value={options.staff} onChange={set('staff')}>
              <option value="">All staff</option>
              {staff.map((person) => (
                <option key={person.id} value={person.id}>{person.name} · {person.job_label}{person.status === 'INACTIVE' ? ' (left)' : ''}</option>
              ))}
            </select>)}

          {has('method') && line('method', faMoneyBillWave,
            <select aria-label="Method" title="Method" value={options.method} onChange={set('method')}>
              {Object.entries(METHOD_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>)}

          {has('balance') && line('balance', faScaleBalanced,
            <select aria-label="Balance" title="Balance" value={options.balance} onChange={set('balance')}>
              {Object.entries(BALANCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>)}

          {has('booking_status') && line('booking_status', faUtensils,
            <select aria-label="Bookings" title="Bookings" value={options.booking_status} onChange={set('booking_status')}>
              {Object.entries(BOOKING_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>)}

          {has('role') && line('role', faUserTag,
            <select aria-label="Role" title="Role" value={options.role} onChange={set('role')}>
              {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>)}

          {has('status') && line('status', faToggleOn,
            <select aria-label="Status" title="Status" value={options.status} onChange={set('status')}>
              {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>)}

          {report.fields.length === 0 && (
            <p className="report-sheet-empty">
              <FontAwesomeIcon icon={faFilter} aria-hidden="true" /> No options to set: this report prints everything it covers.
            </p>
          )}
          {needsMonth && <p className="note danger report-form-wide">Open the first monthly session before this report can be generated.</p>}
          {problem && <p className="note danger report-form-wide">{problem}</p>}

          <button type="submit" disabled={needsMonth}>Generate report</button>
        </form>
      </Sheet>

      {help !== null && <AuthHintSheet sheet={REPORT_HINTS[help]} onClose={() => setHelp(null)} />}
    </>
  );
}

/**
 * BR-14 Reports: every report the account may print, as tiles in three groups. A tile opens the
 * options sheet, and Generate report opens the print preview on a page of its own. In BR-17
 * phase 3 the whole module pauses until the subscription is renewed.
 */
export default function Reports() {
  const { session } = useAuth();
  const locked = isReportLocked(session);
  const role = roleOf(session);
  const { data: context, error } = useApi('/reports/context', !locked);
  const [open, setOpen] = useState(null);

  if (locked) {
    return (
      <Card title="Reports are locked" subtitle="BR-17 phase 3: the financial report module pauses here.">
        <p className="note danger">
          Renew the subscription from the subscription screen. Daily booking, bazar and deposits keep working; only
          reports are closed until the payment is recorded.
        </p>
      </Card>
    );
  }

  const reports = reportsFor(role);

  return (
    <>
      <Card title="Reports" subtitle="Pick a report, set its options, then print it or save it as a PDF.">
        {error && <p className="note danger">{error.message}</p>}
        <div className="report-intro">
          <span><strong>{reports.length}</strong> reports</span>
          <span><strong>{context?.months?.length ?? '—'}</strong> monthly sessions</span>
          <span><strong>{context?.people?.length ?? '—'}</strong> managers and members</span>
        </div>
      </Card>

      {REPORT_GROUPS.map((group) => {
        const tiles = reports.filter((report) => report.group === group.key);
        if (tiles.length === 0) return null;
        return (
          <Card key={group.key} title={group.label} subtitle={group.note}>
            <div className="report-grid">
              {tiles.map((report) => <ReportTile key={report.key} report={report} onOpen={setOpen} />)}
            </div>
          </Card>
        );
      })}

      {open && <OptionsSheet report={open} context={context} onClose={() => setOpen(null)} />}
    </>
  );
}
