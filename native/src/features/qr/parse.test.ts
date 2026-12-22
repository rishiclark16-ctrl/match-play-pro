import { describe, it, expect } from 'bun:test';
import { friendQrValue, joinQrValue, parseQr } from './parse';

describe('parseQr', () => {
  it('reads what this app shows', () => {
    expect(parseQr(joinQrValue('FARE42'))).toEqual({ kind: 'join', code: 'FARE42' });
    expect(parseQr(friendQrValue('AB12CD'))).toEqual({ kind: 'friend', code: 'AB12CD' });
  });
  it("reads the web app's QR codes", () => {
    expect(parseQr('capacitor://localhost/join?code=FARE42')).toEqual({ kind: 'join', code: 'FARE42' });
    expect(parseQr('https://matchgolf.info/friends?add=ab12cd')).toEqual({ kind: 'friend', code: 'AB12CD' });
    expect(parseQr('matchgolf://join/fare42')).toEqual({ kind: 'join', code: 'FARE42' });
  });
  it('leaves a bare code to the screen that scanned it', () => {
    expect(parseQr(' fare42 ')).toEqual({ kind: 'code', code: 'FARE42' });
  });
  it('ignores other QR codes', () => {
    for (const t of ['', 'hello', 'https://example.com', 'https://example.com/join', 'matchgolf://join?code=TOOLONG1', 'WIFI:S:x;;']) expect(parseQr(t)).toBeNull();
  });
});
