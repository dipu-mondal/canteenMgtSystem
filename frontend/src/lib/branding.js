import { getToken } from './api';

/** The app's own name and its line, spelled once so every place the app introduces itself agrees. */
export const APP_TITLE = 'Canteen Management System';
export const APP_SLOGAN = 'Manage your canteen with professional touch.';

/** Where the last signed-in canteen's three head fields wait, beside the token. */
const BRAND_KEY = 'canteen.brand';

/** What sits beside the name: the fields the login card and the modal head both show. */
export const LOGO_LABEL = 'Canteen logo';

/**
 * Whose brand a sheet opens on: once an account is signed in, the canteen it belongs to, so the
 * head prints that canteen's logo, its name and its slogan; while the visitor is still at the
 * portal there is no canteen, so the sheet opens on the app. The sign-in answer carries the
 * canteen's four fields on the user, and a canteen with no slogan of its own falls back to the
 * app's line, the way the sidebar does.
 */
export function signedInBrand(session) {
  const user = session?.user;
  const name = user?.canteen_name;
  if (!name) return null;

  return {
    logo: user.canteen_logo || null,
    initial: user.canteen_initial || null,
    name,
    slogan: user.canteen_slogan || APP_SLOGAN,
  };
}

/** The three head fields inside a brand, or null where they are not a canteen's. */
function usable(brand) {
  if (!brand || typeof brand.name !== 'string' || brand.name.trim() === '') return null;

  return {
    logo: brand.logo || null,
    initial: brand.initial || null,
    name: brand.name,
    slogan: brand.slogan || APP_SLOGAN,
  };
}

/**
 * The browser keeps the canteen it just signed in, so a page that is reloaded can open its pending
 * sheet on that canteen before the api has answered. Storage can be shut off or full; then nothing
 * is kept and the sheet simply opens on the app until the session arrives.
 */
export function rememberBrand(session) {
  const brand = signedInBrand(session);
  try {
    if (brand) window.localStorage.setItem(BRAND_KEY, JSON.stringify(brand));
    else window.localStorage.removeItem(BRAND_KEY);
  } catch {
    /* nothing kept */
  }
  return brand;
}

/** Signed out: the canteen that was kept is no longer anybody's. */
export function forgetBrand() {
  try {
    window.localStorage.removeItem(BRAND_KEY);
  } catch {
    /* nothing kept */
  }
}

/** The canteen last signed in on this browser, or null. */
export function rememberedBrand() {
  try {
    const kept = window.localStorage.getItem(BRAND_KEY);
    return kept ? usable(JSON.parse(kept)) : null;
  } catch {
    return null;
  }
}

/**
 * Whose brand a sheet opens on: the session where there is one, the canteen this browser signed in
 * a moment ago while that session is still on its way back, and the app when no token is waiting
 * for one — a visitor at the portal is nobody's canteen, whatever a previous visit left behind.
 */
export function sheetBrand(session) {
  const live = signedInBrand(session);
  if (live) return live;

  let waiting = false;
  try {
    waiting = Boolean(getToken());
  } catch {
    waiting = false;
  }

  return waiting ? rememberedBrand() : null;
}
