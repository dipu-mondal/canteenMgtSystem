/**
 * Locks the look of the two sign-in pages: every rule in index.css whose selector names an
 * `auth-` or `signup-` block is written, in order, to src/__tests__/authStyles.lock.json.
 *
 * Run it only when the design is meant to change:
 *   node scripts/lockAuthStyles.mjs
 * The test `authStyleLock.test.js` fails on any other change, so an accidental edit to the
 * sign-in or the create-canteen card cannot slip in unnoticed.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const cssPath = resolve(here, '..', 'src', 'index.css');
const lockPath = resolve(here, '..', 'src', '__tests__', 'authStyles.lock.json');

/** The rules of the two auth cards and the sheet every overlay is built on. */
const names = /(^|[^a-z0-9-])(auth-|signup-|slogan|form-heading|overlay-card)/;

export function lockableRules(css) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];

  for (const [, list, body] of stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = list.replace(/\s+/g, ' ').trim();
    if (selector.startsWith('@') || !names.test(selector)) continue;

    rules.push({
      selector,
      declarations: body
        .split(';')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .map((line) => {
          const at = line.indexOf(':');
          return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
        }),
    });
  }

  return rules;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { readFileSync } = await import('node:fs');
  const rules = lockableRules(readFileSync(cssPath, 'utf8'));
  writeFileSync(lockPath, `${JSON.stringify(rules, null, 2)}\n`, 'utf8');
  console.log(`locked ${rules.length} rules into ${lockPath}`);
}
