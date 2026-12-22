// @vitest-environment jsdom
// Whose brand a sheet opens on. At the portal — signed out — every sheet's head is the app's own
// logo, title and slogan. Once an account is signed in, the same three lines in every sheet are
// that canteen's: its uploaded logo (or drawn initial), its name and its slogan, taken from the
// session the login answer carries.
import { cleanup, render, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import AuthHintSheet from '../components/AuthHintSheet';
import GeneralMessageOverlay from '../components/GeneralMessageOverlay';
import PendingOverlay from '../components/PendingOverlay';
import ResultOverlay from '../components/ResultOverlay';
import { APP_SLOGAN, APP_TITLE, signedInBrand } from '../lib/branding';
import { LOGIN_ID_HINT } from '../lib/hintSheets';
import { RESULT_MESSAGES } from '../lib/resultMessages';

const TOKEN_KEY = 'canteen.token';

const CANTEEN = {
  name: 'Green Leaf Canteen',
  slogan: 'Fresh & Tasty',
  logo: 'http://localhost/storage/logos/leaf.png',
  initial: 'G',
};

/** What the api answers for a signed-in org admin: the login payload carries the canteen on user. */
function signedIn(canteen = CANTEEN, role = 'ORG_ADMIN') {
  return {
    user: {
      id: 12,
      name: 'Ruma Akter',
      role,
      canteen_name: canteen.name ?? null,
      canteen_slogan: canteen.slogan ?? null,
      canteen_logo: canteen.logo ?? null,
      canteen_initial: canteen.initial ?? null,
    },
    role,
    allowed_modules: [role],
    setup_completed: true,
    dashboard: '/admin/dashboard',
  };
}

/** Every sheet the app can put over a page, all four built on the same modal. */
const SHEETS = [
  ['pending', () => h(PendingOverlay, { label: 'Working' })],
  ['result', () => h(ResultOverlay, { tone: 'success', operation: 'createCanteen', label: 'Done', onClose: () => {} })],
  [
    'general',
    () =>
      h(GeneralMessageOverlay, {
        tone: 'info',
        title: 'Information',
        message: 'Nothing needs your attention right now.',
        onClose: () => {},
      }),
  ],
  ['hint', () => h(AuthHintSheet, { sheet: LOGIN_ID_HINT, onClose: () => {} })],
];

function signInWith(answer) {
  window.localStorage.setItem(TOKEN_KEY, 'signed-in-token');
  globalThis.fetch = (url) => {
    const body = String(url).includes('/auth/me') ? answer : {};
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(body)) });
  };
}

function openSheet(makeSheet) {
  return render(h(AuthProvider, null, h(MemoryRouter, null, makeSheet())));
}

const headOf = () => document.querySelector('.auth-overlay-head');

/** The rules that must hold for any head: three lines over the rule, and never both brands at once. */
function brandChecker(head, expected) {
  expect(head, 'the sheet has a head').not.toBeNull();

  const lines = [...head.children];
  expect(lines.length, 'exactly three lines: mark, title, slogan').toBe(3);
  expect(head.querySelectorAll('.auth-app-title').length, 'one title line').toBe(1);
  expect(head.querySelectorAll('.slogan').length, 'one slogan line').toBe(1);

  expect(head.querySelector('.auth-app-title').textContent).toBe(expected.name);
  expect(head.querySelector('.slogan').textContent).toBe(expected.slogan);

  if (expected.canteen) {
    expect(head.querySelector('.brand-mark'), 'the app logo is gone').toBeNull();
    expect(head.querySelector('img').getAttribute('src')).toBe(expected.logo);
    expect(head.querySelector('img').className).toContain('tenant-logo--overlay');
  } else {
    expect(head.querySelector('.tenant-logo'), 'no canteen mark while signed out').toBeNull();
    expect(head.querySelector('.brand-mark'), 'the app logo sits there').not.toBeNull();
  }

  // never both brands in one sheet
  expect(head.querySelectorAll('img').length, 'one mark, not two').toBe(1);
}

const APP_BRAND = { canteen: false, name: APP_TITLE, slogan: APP_SLOGAN };
const CANTEEN_BRAND = { canteen: true, logo: CANTEEN.logo, name: CANTEEN.name, slogan: CANTEEN.slogan };

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe('signed out: every sheet opens on the app', () => {
  for (const [label, makeSheet] of SHEETS) {
    it(`${label}: app logo, app title, app slogan`, () => {
      globalThis.fetch = () => Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') });
      openSheet(makeSheet);

      brandChecker(headOf(), APP_BRAND);
    });
  }
});

describe('a sheet stands on its own', () => {
  it('opens on the app even with no auth provider above it, instead of crashing', () => {
    for (const [, makeSheet] of SHEETS) {
      render(h(MemoryRouter, null, makeSheet()));
      brandChecker(headOf(), APP_BRAND);
      cleanup();
    }
  });
});

describe('signed in: every sheet opens on the canteen', () => {
  for (const [label, makeSheet] of SHEETS) {
    it(`${label}: canteen logo, canteen name, canteen slogan`, async () => {
      signInWith(signedIn());
      openSheet(makeSheet);

      await waitFor(() => expect(headOf().querySelector('img')?.getAttribute('src')).toBe(CANTEEN.logo));
      brandChecker(headOf(), CANTEEN_BRAND);
    });
  }

  it('draws the canteen initial while no logo was uploaded', async () => {
    signInWith(signedIn({ ...CANTEEN, logo: null, initial: 'G' }));
    openSheet(SHEETS[0][1]);

    await waitFor(() => expect(headOf().querySelector('.tenant-logo--overlay')?.textContent).toBe('G'));
    const mark = headOf().querySelector('.tenant-logo--overlay');
    expect(mark.className, 'the drawn mark is the same circle').toContain('tenant-logo--initial');
    expect(mark.getAttribute('aria-label')).toBe(`${CANTEEN.name} logo`);
    expect(headOf().querySelector('img'), 'no logo image while none is uploaded').toBeNull();
  });

  it('falls back to the app slogan when the canteen wrote none', async () => {
    signInWith(signedIn({ ...CANTEEN, slogan: null }));
    openSheet(SHEETS[0][1]);

    await waitFor(() => expect(headOf().querySelector('.auth-app-title').textContent).toBe(CANTEEN.name));
    expect(headOf().querySelector('.slogan').textContent, 'the line stays, never blank').toBe(APP_SLOGAN);
  });

  it('keeps the app brand for a super admin, who belongs to no canteen', async () => {
    signInWith(signedIn({ name: null, slogan: null, logo: null, initial: null }, 'SUPER_ADMIN'));
    openSheet(SHEETS[0][1]);

    // the session settles first: /auth/me has answered
    await waitFor(() => expect(window.localStorage.getItem(TOKEN_KEY)).toBe('signed-in-token'));
    await new Promise((done) => setTimeout(done, 0));

    brandChecker(headOf(), APP_BRAND);
  });

  it('gives every sheet the very same head for the same account', async () => {
    signInWith(signedIn());

    const heads = [];
    for (const [, makeSheet] of SHEETS) {
      openSheet(makeSheet);
      await waitFor(() => expect(headOf().querySelector('img')?.getAttribute('src')).toBe(CANTEEN.logo));
      heads.push(headOf().innerHTML);
      brandChecker(headOf(), CANTEEN_BRAND);
      cleanup();
    }

    expect(new Set(heads).size, 'one head, four sheets').toBe(1);
  });
});

describe('what the head reads from the session', () => {
  it('names the canteen the session belongs to, not the person signed in', () => {
    const brand = signedInBrand(signedIn());
    expect(brand).toEqual({
      logo: CANTEEN.logo,
      initial: CANTEEN.initial,
      name: CANTEEN.name,
      slogan: CANTEEN.slogan,
    });
    expect(JSON.stringify(brand)).not.toContain('Ruma Akter');
  });

  it('answers null while signed out and for a session with no canteen', () => {
    expect(signedInBrand(null)).toBeNull();
    expect(signedInBrand(undefined)).toBeNull();
    expect(signedInBrand({ user: { name: 'Platform Owner', role: 'SUPER_ADMIN' } })).toBeNull();
  });

  it('never borrows a name or slogan from the user object', () => {
    const brand = signedInBrand({ user: { name: 'Ruma Akter', canteen_name: 'Green Leaf Canteen' } });
    expect(brand.name).toBe('Green Leaf Canteen');
    expect(brand.name).not.toBe('Ruma Akter');
  });
});

describe('the canteen mark in a head is the 50px circle the app logo takes', () => {
  const css = readFileSync(
    [resolve(process.cwd(), 'src', 'index.css'), resolve(process.cwd(), 'frontend', 'src', 'index.css')].find((path) => {
      try {
        return readFileSync(path, 'utf8');
      } catch {
        return false;
      }
    }),
    'utf8',
  );

  it('sizes the overlay variant at 50px, like the logo it replaces', () => {
    const rule = css.match(/\.tenant-logo--overlay\s*\{([^}]*)\}/);
    expect(rule, '.tenant-logo--overlay is styled').not.toBeNull();
    expect(rule[1]).toMatch(/width:\s*50px/);
    expect(rule[1]).toMatch(/height:\s*50px/);
  });

  it('leaves the 80px sidebar logo alone', () => {
    expect(css).toMatch(/\.tenant-logo\s*\{[^}]*width:\s*80px/);
  });

  it('holds the logo 10px off the title under it, whichever logo it is', () => {
    // the app logo (an <img> in the head) and the canteen mark (an <img> or a drawn circle)
    const headMark = css.match(/\.auth-overlay-head[^{]*\{([^}]*)\}/g).find((rule) => rule.includes('brand-mark'));
    expect(headMark, 'the head mark rule exists').toBeTruthy();
    expect(headMark).toMatch(/margin:\s*0 0 10px/);

    const tenantMark = css.match(/\.tenant-logo--overlay\s*\{([^}]*)\}/);
    expect(tenantMark[1], 'the drawn canteen circle carries the same 10px').toMatch(/margin:\s*0 0 10px/);
  });
});

describe('the sheet body is one flush column', () => {
  const css = readFileSync(
    [resolve(process.cwd(), 'src', 'index.css'), resolve(process.cwd(), 'frontend', 'src', 'index.css')].find((path) => {
      try {
        return readFileSync(path, 'utf8');
      } catch {
        return false;
      }
    }),
    'utf8',
  );

  it('sets no gap between its children', () => {
    const body = css.match(/\.auth-overlay-body\s*\{([^}]*)\}/);
    expect(body, '.auth-overlay-body is styled').not.toBeNull();
    expect(body[1], 'the body carries no gap property').not.toMatch(/(^|[;{\s])gap\s*:/);
  });

  it('keeps the rest of the column: centred, 13px, flush', () => {
    const body = css.match(/\.auth-overlay-body\s*\{([^}]*)\}/)[1];
    expect(body).toMatch(/flex-direction:\s*column/);
    expect(body).toMatch(/align-items:\s*center/);
    expect(body).toMatch(/font-size:\s*13px/);
  });
});

describe('a signed-in sheet keeps its own body', () => {
  it('shows the canteen head and still prints the work it was opened for', async () => {
    signInWith(signedIn());
    openSheet(SHEETS[1][1]);

    await waitFor(() => expect(headOf().querySelector('img')?.getAttribute('src')).toBe(CANTEEN.logo));
    const body = document.querySelector('.auth-overlay-body');
    expect(body.textContent).toContain('SUCCESS !');
    expect(body.textContent).toContain(RESULT_MESSAGES.createCanteen.success);
    expect(body.querySelector('.auth-overlay-head'), 'the head is not repeated in the body').toBeNull();
  });
});
