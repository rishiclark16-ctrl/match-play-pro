import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTACTS, docStrings, FAQS, PRIVACY, SUPPORT_EMAIL, TERMS } from './content';

/** The words a web page shows: tags and JSX spacers removed, whitespace collapsed. */
const webText = (file: string) => readFileSync(join(import.meta.dir, '../../../../src/pages', file), 'utf8')
  .replace(/\{' '\}/g, ' ')
  .replace(/<\/?[a-zA-Z][^<>]*?>/gs, '')
  .replace(/&apos;/g, "'")
  .replace(/\s+/g, ' ');

describe('legal copy matches the web', () => {
  for (const [doc, file] of [[PRIVACY, 'PrivacyPolicy.tsx'], [TERMS, 'TermsOfService.tsx']] as const) {
    test(file, () => {
      const web = webText(file);
      for (const s of docStrings(doc)) expect(web).toContain(s);
      // Nothing on the web is missing here: same number of sections and list items.
      const raw = readFileSync(join(import.meta.dir, '../../../../src/pages', file), 'utf8');
      expect(raw).toContain(`updated="${doc.updated}"`);
      expect(doc.sections.length).toBe(raw.match(/<h2/g)!.length);
      expect(doc.sections.flatMap(s => s.blocks).reduce((n, b) => n + ('list' in b ? b.list.length : 0), 0)).toBe(raw.match(/<li>/g)!.length);
    });
  }
  test('Support.tsx', () => {
    const raw = readFileSync(join(import.meta.dir, '../../../../src/pages/Support.tsx'), 'utf8');
    // Home differs: native has a "Say the round" card, the web a mic button and an "or set up by hand" link.
    const nativeOnly = ['How do I start a new round?'];
    for (const f of FAQS) {
      expect(raw).toContain(f.question);
      if (nativeOnly.includes(f.question)) {
        expect(f.answer).toContain('Set up by hand');
        expect(raw).toContain('or set up by hand');
      }
      else expect(raw).toContain(f.answer);
    }
    expect(FAQS.length).toBe(raw.match(/question: /g)!.length);
    for (const c of CONTACTS) expect(raw).toContain(c.url);
    expect(raw).toContain(`mailto:${SUPPORT_EMAIL}`);
  });
});
