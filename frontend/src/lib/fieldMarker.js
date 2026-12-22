// General rule: a form element that holds a value wears a soft tone of the app colour.
// The stylesheet reads that from the browser itself, through :placeholder-shown — which only
// exists on a field that declares a placeholder. So every field gets an invisible one, and the
// rule covers the whole app without a single page having to remember anything.

/** every field whose emptiness the browser can report through :placeholder-shown */
const FIELDS = [
  'input:not([type])',
  'input[type="text"]',
  'input[type="search"]',
  'input[type="url"]',
  'input[type="tel"]',
  'input[type="email"]',
  'input[type="password"]',
  'input[type="number"]',
  'textarea',
].join(', ');

/** Gives every field without one the empty-looking marker; a real placeholder is left alone. */
export function markFields(root = document) {
  const marked = [];
  for (const field of root.querySelectorAll(FIELDS)) {
    if (field.hasAttribute('placeholder')) continue;
    field.setAttribute('placeholder', ' ');
    marked.push(field);
  }
  return marked;
}

/**
 * Marks the fields of the first paint and every field React mounts later. The observer only
 * watches for new nodes, so writing the marker on a field never feeds the observer again.
 */
export function watchFields(root = document) {
  markFields(root);
  const observer = new MutationObserver(() => markFields(root));
  observer.observe(root.documentElement ?? root, { childList: true, subtree: true });
  return observer;
}
