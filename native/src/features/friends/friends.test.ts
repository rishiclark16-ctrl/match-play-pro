import { describe, expect, test } from 'bun:test';
import { pairContacts, phoneKey, phoneVariants, toContacts } from './contacts';

describe('contacts', () => {
  test('phones compare by the last ten digits', () => {
    expect(phoneKey('+1 (515) 249-6053')).toBe('5152496053');
    expect(phoneKey('911')).toBe('');
    expect(phoneVariants('515.249.6053').join()).toBe('5152496053,15152496053');
  });
  test('email first, then phone; one row per profile', () => {
    const contacts = toContacts([
      { id: '1', name: 'Jack', emails: [{ email: 'Jack@X.com ' }] },
      { id: '2', name: 'Jack mobile', phoneNumbers: [{ number: '+1 515 249 6053' }] },
      { id: '3', name: 'Nobody', phoneNumbers: [{ number: '999 999 9999' }] },
      { id: '4', name: 'No details' },
    ]);
    const { pairs, unmatched } = pairContacts(contacts, [{ id: 'u', full_name: 'Jack T', handicap: null, email: 'jack@x.com', phone: '5152496053' }]);
    expect(pairs.map(([c]) => c.name).join()).toBe('Jack');
    expect(unmatched.map((c) => c.name).join()).toBe('Nobody');
  });
});
