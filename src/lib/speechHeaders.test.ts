import { describe, it, expect } from 'vitest';
import { headerNames } from './speechHeaders';

describe('headerNames', () => {
  it('leaves ASCII names unchanged', () => {
    expect(headerNames(["Jack O'Neil", 'Sam'])).toBe("Jack O'Neil,Sam");
  });

  it('folds accented and non-decomposing letters to ASCII', () => {
    expect(headerNames(['Łukasz', 'José', 'Søren', 'Æsa', 'O’Brien'])).toBe("Lukasz,Jose,Soren,Aesa,O'Brien");
  });

  it('leaves out names with no Latin letters and strips commas', () => {
    expect(headerNames(['李', 'Smith, Jr', '  ', 'Ann'])).toBe('Smith Jr,Ann');
  });

  it('gives a value fetch accepts as a header', () => {
    const value = headerNames(['Łukasz', 'Zoë 🏌️', 'Ян', 'a\r\nb']);
    expect(value).toMatch(/^[\x20-\x7e]*$/);
    expect(() => new Headers({ 'X-Player-Names': value })).not.toThrow();
  });
});
