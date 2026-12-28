import { faCamera, faCircleInfo } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '../auth/AuthContext';
import { api } from '../lib/api';
import { PHOTO_HINT } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import ActionOverlays from './ActionOverlays';
import AuthHintSheet from './AuthHintSheet';

/**
 * The member's own photo on Account Settings, worked exactly like the canteen logo in the sidebar
 * (SidebarBrand): the camera in its lower right corner uploads a new photo on the spot, and the
 * info icon on its left explains what that photo may be. While there is none, the first letter of
 * the member's name is drawn in the circle. The photo is required: when it is missing on a save the
 * circle wears the sign-in form's red edge, like any other wrong box.
 */
export default function MemberPhoto({ photo, name, onSaved, invalid = false, cameraRef }) {
  const { refresh } = useAuth();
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
    body.append('photo', file);

    setPreview(URL.createObjectURL(file));
    const result = await action.run('memberPhoto', () => api('/member/photo', { method: 'POST', body }));
    if (!result.ok) {
      setPreview(null);
      return;
    }
    onSaved?.(result.value?.photo ?? null);
    await refresh();
    setPreview(null);
  };

  const shown = preview ?? photo;
  const initial = (name ?? '').trim().charAt(0).toUpperCase() || '.';

  const openPicker = () => fileBox.current?.click();
  const onKey = (run) => (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      run();
    }
  };

  return (
    <div className={`tenant-brand member-photo${invalid ? ' member-photo--error' : ''}`} data-invalid={invalid}>
      <span
        className="tenant-info"
        role="button"
        tabIndex={0}
        aria-label="Photo rules"
        onClick={() => setHelp(true)}
        onKeyDown={onKey(() => setHelp(true))}
      >
        <FontAwesomeIcon icon={faCircleInfo} aria-hidden="true" />
      </span>

      {shown ? (
        <img className="tenant-logo" src={shown} alt="Your photo" />
      ) : (
        <div className="tenant-logo tenant-logo--initial" role="img" aria-label="Your photo">
          {initial}
        </div>
      )}

      <span
        ref={cameraRef}
        className="tenant-camera"
        role="button"
        tabIndex={0}
        aria-label="Change your photo"
        title="Change your photo"
        onClick={openPicker}
        onKeyDown={onKey(openPicker)}
      >
        <FontAwesomeIcon icon={faCamera} aria-hidden="true" />
      </span>

      <input ref={fileBox} type="file" accept="image/*" onChange={upload} className="tenant-file" aria-label="Photo file" />

      {help && <AuthHintSheet sheet={PHOTO_HINT} onClose={() => setHelp(false)} />}
      <ActionOverlays action={action} label="Your photo" waiting="Uploading your photo." />
    </div>
  );
}
