import { useEffect, useMemo, useState } from 'react';
import { faEye, faHeading, faImage, faToggleOff, faToggleOn, faTrash, faUpload } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import ActionOverlays from '../components/ActionOverlays';
import AdPopup from '../components/AdPopup';
import AuthHintSheet from '../components/AuthHintSheet';
import { Sheet } from '../components/StaffSheet';
import { Card, ErrorNote, Stat, Table } from '../components/ui';
import { api } from '../lib/api';
import { monthOfNow, shortDate } from '../lib/format';
import { AD_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

const BASE = '/admin/advertisements';
const KINDS = 'image/png,image/jpeg,image/webp,image/gif';
// the largest picture the server takes: 500 KB, counted as Laravel counts kilobytes
const MAX_BYTES = 500 * 1024;
const tooBig = (file) => Boolean(file) && file.size > MAX_BYTES;

/** A picked file's size, short: 840 B, 120 KB, 1.4 MB. */
const sizeOf = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const press = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/** A field's leading icon: it opens the field's hint sheet. */
function HintIcon({ hint, icon, onHint }) {
  const open = () => onHint(hint);
  return (
    <span className="field-icon" role="button" tabIndex={0} aria-label={`${AD_HINTS[hint].title} help`} onClick={open} onKeyDown={press(open)}>
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );
}

/** A row's icon button: view an ad, switch it on or off, or remove it. */
function RowIcon({ label, icon, onPress, tone = '' }) {
  return (
    <span className={`row-icon ${tone}`} role="button" tabIndex={0} aria-label={label} title={label} onClick={onPress} onKeyDown={press(onPress)}>
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );
}

/**
 * The upload sheet's form: a title that names the ad in the list, and its picture, previewed as a
 * square once picked. A blank title, no picture, or a field the server refuses, takes the red mark
 * instead of a printed message, and loses it as soon as it is changed. A picture over 500 KB keeps
 * the mark, with its size printed in red beside the 500 KB cap, and is never sent.
 */
function UploadForm({ title, file, wrong, busy, onTitle, onFile, onHint, onSubmit }) {
  const preview = useMemo(() => (file && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  return (
    <form className="bazar-name-form ad-form" onSubmit={onSubmit} noValidate>
      <div className="field">
        <div className="field-wrap">
          <HintIcon hint="title" icon={faHeading} onHint={onHint} />
          <input aria-label="Title" placeholder="Title" maxLength={160} value={title} aria-invalid={Boolean(wrong.title)} onChange={(event) => onTitle(event.target.value)} />
        </div>
      </div>
      <div className="field">
        <div className="field-wrap">
          <HintIcon hint="image" icon={faImage} onHint={onHint} />
          <label className={`file-pick ${file ? 'picked' : ''}`}>
            <input type="file" aria-label="Image" accept={KINDS} aria-invalid={Boolean(wrong.image)} onChange={(event) => onFile(event.target.files?.[0] ?? null)} />
            <span className="file-pick-pill">
              <FontAwesomeIcon icon={faUpload} aria-hidden="true" />
              {file ? 'Change' : 'Choose image'}
            </span>
            <span className="file-pick-name" title={file?.name ?? ''}>{file ? file.name : 'No image picked'}</span>
            {file && <span className={`file-pick-size ${tooBig(file) ? 'over' : ''}`}>{tooBig(file) ? `${sizeOf(file.size)} · max 500 KB` : sizeOf(file.size)}</span>}
          </label>
        </div>
      </div>
      {preview && <img className="ad-preview" src={preview} alt="The picked image" />}
      <button type="submit" className="members-add" disabled={busy}>Upload ad</button>
    </form>
  );
}

/**
 * The Org Admin's Pop-Ups page. An image uploaded here becomes the canteen's pop-up ad, shown at
 * 500 × 500 on everyone's dashboard. Every ad stays in the list; one at a time is active, so
 * activating an older ad switches the others off, and the active one can be switched off too.
 */
export default function AdminPopups() {
  const action = useAction();
  const { data, error, reload } = useApi(BASE);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState(null);
  const [wrong, setWrong] = useState({});
  const [viewing, setViewing] = useState(null);
  const [help, setHelp] = useState(null);

  // the newest upload on top
  const ads = [...(data?.advertisements ?? [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id);
  const live = ads.find((ad) => ad.is_active);
  const count = (list) => (data ? list.length : '—');

  // every upload sheet opens clean: no title, no picture and no mark
  const openUploader = () => {
    setTitle('');
    setFile(null);
    setWrong({});
    setUploading(true);
  };

  const changeTitle = (value) => {
    setTitle(value);
    setWrong((now) => ({ ...now, title: false }));
  };

  const changeFile = (picked) => {
    setFile(picked);
    setWrong((now) => ({ ...now, image: tooBig(picked) }));
  };

  const upload = async (event) => {
    event.preventDefault();
    const name = title.trim();
    if (!name || !file || tooBig(file)) {
      setWrong({ title: !name, image: !file || tooBig(file) });
      return;
    }
    const body = new FormData();
    body.append('title', name);
    body.append('image', file);
    const result = await action.run('adUpload', () => api(`${BASE}/upload`, { method: 'POST', body }));
    if (!result.ok) {
      // the server names the field it refused: that field takes the mark
      const errors = result.failure?.payload?.errors ?? {};
      setWrong({ title: Boolean(errors.title), image: Boolean(errors.image) });
      return;
    }
    setUploading(false);
    await reload();
  };

  const switchOn = async (ad) => {
    const result = await action.run('adActivate', () => api(`${BASE}/${ad.id}/activate`, { method: 'POST' }));
    if (result.ok) await reload();
  };

  const switchOff = async (ad) => {
    const result = await action.run('adDeactivate', () => api(`${BASE}/${ad.id}`, { method: 'PATCH', body: { is_active: false } }));
    if (result.ok) await reload();
  };

  const remove = async (ad) => {
    const result = await action.run('adRemove', () => api(`${BASE}/${ad.id}`, { method: 'DELETE' }));
    if (result.ok) await reload();
  };

  return (
    <>
      <Card title="Pop-up ads summary" subtitle="Every ad you uploaded, and the one shown now.">
        <ErrorNote error={error} />
        <div className="stats member-stats">
          <Stat label="All ads" value={count(ads)} tone="accent" />
          <Stat label="Active" value={count(ads.filter((ad) => ad.is_active))} />
          <Stat label="Inactive" value={count(ads.filter((ad) => !ad.is_active))} />
          <Stat label="This month" value={count(ads.filter((ad) => String(ad.created_at).slice(0, 7) === monthOfNow()))} />
          <div className="stat stat-last">
            <span className="stat-label">Showing now</span>
            <strong title={live?.title ?? ''}>{data ? live?.title ?? 'None' : '—'}</strong>
          </div>
        </div>
      </Card>

      <Card title="Upload an ad" subtitle="It pops up at 500 × 500 on every dashboard.">
        <button type="button" className="members-add" onClick={openUploader}>Upload Ad</button>
      </Card>

      <Card title="Pop-up ads" subtitle="One ad is active at a time.">
        <Table head={['Sl', 'Ad', 'Title', 'Uploaded', 'Status', 'Action']} empty="No ad uploaded yet." className="table-scroll ad-table">
          {ads.map((ad, index) => (
            <tr key={ad.id}>
              <td>{index + 1}</td>
              <td>{ad.image_url ? <img className="ad-thumb" src={ad.image_url} alt="" /> : '—'}</td>
              <td>{ad.title}</td>
              <td>{shortDate(ad.created_at)}</td>
              <td><span className={`ad-status ${ad.is_active ? 'on' : ''}`}>{ad.is_active ? 'Active' : 'Inactive'}</span></td>
              <td>
                <span className="row-icons">
                  {ad.image_url && <RowIcon label={`View ${ad.title}`} icon={faEye} onPress={() => setViewing(ad)} />}
                  {ad.is_active
                    ? <RowIcon label={`Deactivate ${ad.title}`} icon={faToggleOn} tone="on" onPress={() => switchOff(ad)} />
                    : <RowIcon label={`Activate ${ad.title}`} icon={faToggleOff} onPress={() => switchOn(ad)} />}
                  <RowIcon label={`Remove ${ad.title}`} icon={faTrash} onPress={() => remove(ad)} />
                </span>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {uploading && (
        <Sheet label="Upload ad" title="Upload an ad" onClose={() => setUploading(false)}>
          <UploadForm
            title={title}
            file={file}
            wrong={wrong}
            busy={action.busy}
            onTitle={changeTitle}
            onFile={changeFile}
            onHint={setHelp}
            onSubmit={upload}
          />
        </Sheet>
      )}

      {viewing && <AdPopup ad={viewing} onClose={() => setViewing(null)} />}

      {help !== null && <AuthHintSheet sheet={AD_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Pop-up ad" waiting="Saving the ad." />
    </>
  );
}
