// Muted copy stays short: every card subtitle (painted in the muted ink) and every muted paragraph
// says what it has to in two sentences at most. The check reads the page sources, so a long line
// is caught the moment it is written, whichever page it is on.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOTS = ['../pages', '../components'].map((dir) => resolve(__dirname, dir));
const FILES = ROOTS.flatMap((root) => readdirSync(root)
  .filter((name) => name.endsWith('.jsx'))
  .map((name) => join(root, name)));

/** The text inside the braces that open at `start`, balanced. */
function braced(source, start) {
  let depth = 0;
  for (let at = start; at < source.length; at += 1) {
    if (source[at] === '{') depth += 1;
    if (source[at] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start + 1, at);
    }
  }
  return '';
}

/** Every quoted string in a piece of code. */
const literals = (code) => [...code.matchAll(/(["'`])((?:(?!\1)[^\\]|\\.)*)\1/g)].map((match) => match[2]);

/** Each subtitle and each muted paragraph of a source, as the words it can print. */
function mutedTexts(source) {
  const texts = [];
  for (const match of source.matchAll(/subtitle=/g)) {
    const at = match.index + match[0].length;
    if (source[at] === '"') texts.push(source.slice(at + 1, source.indexOf('"', at + 1)));
    // a subtitle worked out in code: each of its strings can be the one printed
    else if (source[at] === '{') texts.push(...literals(braced(source, at)));
  }
  for (const match of source.matchAll(/<(p|small|span|div) className="muted[^"]*">([\s\S]*?)<\/\1>/g)) {
    // the paragraph's own words, with each expression read for the strings it may print
    const words = match[2].replace(/\{([^{}]*)\}/g, (_, code) => ` ${literals(code).join(' ')} `);
    texts.push(words.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  }
  return texts.filter(Boolean);
}

const sentences = (text) => (text.match(/[.!?](?=\s|$)/g) ?? []).length;

describe('muted copy', () => {
  it('finds the subtitles and muted lines it checks', () => {
    const all = FILES.flatMap((file) => mutedTexts(readFileSync(file, 'utf8')));
    expect(all.length, 'the scan reaches the pages').toBeGreaterThan(20);
  });

  for (const file of FILES) {
    const name = file.split(/[\\/]/).pop();
    it(`${name}: every muted line ends within two sentences`, () => {
      for (const text of mutedTexts(readFileSync(file, 'utf8'))) {
        expect(sentences(text), `"${text}"`).toBeLessThanOrEqual(2);
      }
    });
  }
});
