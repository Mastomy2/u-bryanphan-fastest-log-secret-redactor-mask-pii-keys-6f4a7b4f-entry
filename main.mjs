// Fastest Log Secret Redactor: mask API keys, emails and card numbers in
// that exact order, leaving every other byte untouched. main.ts is a
// one-line shim importing this file, so the entry runs as plain ESM
// without the TypeScript type-stripping loader on the hot path.
//
// The input is valid UTF-8 and every character the three patterns name is
// ASCII, so the text is handled as latin1 (one byte = one char): decoding
// and re-encoding then preserve all bytes exactly, and non-ASCII bytes are
// never word characters, exactly as the patterns read them.
//
// Pass 1 (keys) is the pattern itself. Pass 2 (emails) avoids the full
// email pattern, whose local-part class backtracks quadratically over
// long tokens: a domain-only regex anchored at "@" finds each candidate
// domain natively, and only the local part is expanded by hand. Pass 3
// (cards) is the pattern itself as a native replace. Each pass reproduces
// its regex's leftmost, greedy, non-overlapping matches on the previous
// pass's output.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// Email local-part characters: [A-Za-z0-9._%+-]
const LOCAL = new Uint8Array(256);
for (let c = 48; c <= 57; c++) LOCAL[c] = 1; // 0-9
for (let c = 65; c <= 90; c++) LOCAL[c] = 1; // A-Z
for (let c = 97; c <= 122; c++) LOCAL[c] = 1; // a-z
LOCAL[46] = 1; // .
LOCAL[95] = 1; // _
LOCAL[37] = 1; // %
LOCAL[43] = 1; // +
LOCAL[45] = 1; // -

// (2) /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g -> [EMAIL]
// The domain regex finds "@" candidates in order with the same greedy
// domain end the full pattern would take. The local part is the maximal
// local run before the "@", not crossing the previous match's end. A
// candidate with no local part is skipped and the search resumes right
// after its "@", so a later "@" inside its domain can still match.
const DOMAIN = /@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
function emailPass(s) {
  const parts = [];
  let last = 0;
  let m;
  DOMAIN.lastIndex = 0;
  while ((m = DOMAIN.exec(s)) !== null) {
    const p = m.index;
    let start = p;
    while (start > last && LOCAL[s.charCodeAt(start - 1)]) start--;
    if (start === p) {
      DOMAIN.lastIndex = p + 1;
      continue;
    }
    const e = p + m[0].length;
    parts.push(s.slice(last, start), '[EMAIL]');
    last = e;
    DOMAIN.lastIndex = e;
  }
  if (last === 0) return s;
  parts.push(s.slice(last));
  return parts.join('');
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
const text = readFileSync(inDir + '/' + name, 'latin1');
const masked = emailPass(
  text.replace(/(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g, '[KEY]'),
).replace(/\b\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}\b/g, '[CARD]');
writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), masked, 'latin1');
