import { useEffect, useRef } from 'react';
import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

/**
 * One pop-up ad over a dimmed page: its picture at 500 × 500 (smaller on a small screen), and a
 * cross at its top right that closes it. The Escape key closes it too, and the cross takes the
 * keyboard focus when it opens.
 */
export default function AdPopup({ ad, onClose }) {
  const cross = useRef(null);

  useEffect(() => {
    cross.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="ad-popup-backdrop" role="dialog" aria-modal="true" aria-label={`Ad: ${ad.title}`}>
      <div className="ad-popup">
        <img src={ad.image_url} alt={ad.title} />
        <button ref={cross} type="button" className="ad-popup-close" aria-label="Close the ad" onClick={onClose}>
          <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
