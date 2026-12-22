import logo from '../assets/logo.png';
import { LOGO_LABEL } from '../lib/branding';

/** App logo: the company mark as a png image, 80px square and centred wherever it opens a page. */
export default function BrandMark() {
  return <img className="brand-mark" src={logo} alt={LOGO_LABEL} width="80" height="80" />;
}
