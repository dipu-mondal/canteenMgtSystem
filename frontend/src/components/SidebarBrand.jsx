import { faCamera, faCircleInfo } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '../auth/AuthContext';
import { api } from '../lib/api';
import useAction from '../lib/useAction';
import ActionOverlays from './ActionOverlays';
import AuthHintSheet from './AuthHintSheet';
import TenantMark from './TenantMark';

/** What the info icon beside the tenant logo explains: what a logo may be. */
const LOGO_HINT = {
  title: 'HINT FOR CANTEEN LOGO',
  points: [
    'A square image, png or jpg',
    'Up to 2 MB',
    'Shown here at 80px by 80px',
    'When empty the first letter of the name is drawn',
  ],
};

/**
 * The tenant's mark at the top of the sidebar, with the two small controls that belong to it:
 * the camera in its lower right corner uploads a new logo on the spot, and the info icon on its
 * left explains what that image may be. Only the Org Admin changes the logo: for a Manager or a
 * Member the mark is shown alone, with neither control (the api refuses them too).
 */
export default function SidebarBrand({ logo, initial, name }) {
  const { session, refresh } = useAuth();
  const canChange = session?.user?.role === 'ORG_ADMIN';
  const action = useAction();
  const [help, setHelp] = useState(false);
  const [preview, setPreview] = useState(null);
  const fileBox = useRef(null);

  // a sheet closes on Escape, the way every other sheet in the app does
  useEffect(() => {
    if (!help) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setHelp(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [help]);

  const upload = async (event) => {
    const file = event.target.files?.[0] ?? null;
    // the same file may be picked twice in a row, so the box is emptied after every read
    event.target.value = '';
    if (file === null) return;

    const body = new FormData();
    body.append('logo', file);

    setPreview(URL.createObjectURL(file));
    const result = await action.run('tenantLogo', () => api('/admin/logo', { method: 'POST', body }));
    if (!result.ok) {
      setPreview(null);
      return;
    }
    await refresh();
    setPreview(null);
  };

  if (!canChange) {
    return (
      <div className="tenant-brand">
        <TenantMark logo={logo} initial={initial} name={name} />
      </div>
    );
  }

  return (
    <div className="tenant-brand">
      <span
        className="tenant-info"
        role="button"
        tabIndex={0}
        aria-label="Logo rules"
        onClick={() => setHelp(true)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setHelp(true);
          }
        }}
      >
        <FontAwesomeIcon icon={faCircleInfo} aria-hidden="true" />
      </span>

      <TenantMark logo={preview ?? logo} initial={initial} name={name} />

      <span
        className="tenant-camera"
        role="button"
        tabIndex={0}
        aria-label="Change canteen logo"
        title="Change canteen logo"
        onClick={() => fileBox.current?.click()}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            fileBox.current?.click();
          }
        }}
      >
        <FontAwesomeIcon icon={faCamera} aria-hidden="true" />
      </span>

      <input ref={fileBox} type="file" accept="image/*" onChange={upload} className="tenant-file" />

      {help && <AuthHintSheet sheet={LOGO_HINT} onClose={() => setHelp(false)} />}
      <ActionOverlays action={action} label="Canteen logo" waiting="Uploading the logo." />
    </div>
  );
}
