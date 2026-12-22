import { describe, test, expect } from 'bun:test';
import { canonical, diff, formFromRow, validateForm, hasErrors, normalizePhone, canDelete, type ProfileRow } from './model';

const row: ProfileRow = { full_name: 'Sam Lee', handicap: 12.4, phone: '5551234567', home_course_id: 'c1', home_course_name: 'Sonoma Gc', friend_code: 'ABC123', email: 'sam@example.com', tee_preference: null, avatar_url: null };

describe('profile model', () => {
  test('phone digits only', () => { expect(normalizePhone('(555) 123-4567')).toBe('5551234567'); });
  test('unchanged form is clean, even with formatted phone', () => {
    expect(diff(formFromRow(row), row)).toBeNull();
    expect(diff({ ...formFromRow(row), phone: '(555) 123-4567', name: ' Sam Lee ' }, row)).toBeNull();
  });
  test('handicap rounds to one decimal and empty is null', () => {
    expect(canonical({ ...formFromRow(row), handicap: '8.25' }).handicap).toBe(8.3);
    expect(diff({ ...formFromRow(row), handicap: '' }, row)).toEqual({ handicap: null });
  });
  test('clearing home course clears its id and name', () => {
    expect(diff({ ...formFromRow(row), homeCourseId: null, homeCourseName: null }, row)).toEqual({ home_course_id: null, home_course_name: null });
  });
  test('a saved course name without an id is left alone', () => {
    const legacy = { ...row, home_course_id: null };
    expect(diff(formFromRow(legacy), legacy)).toBeNull();
  });
  test('validation', () => {
    expect(hasErrors(validateForm(formFromRow(row)))).toBe(false);
    expect(validateForm({ ...formFromRow(row), name: '  ' }).name).toBeDefined();
    expect(validateForm({ ...formFromRow(row), handicap: '60' }).handicap).toBeDefined();
    expect(validateForm({ ...formFromRow(row), handicap: 'abc' }).handicap).toBeDefined();
    expect(validateForm({ ...formFromRow(row), handicap: '+2' }).handicap).toBeUndefined();
    expect(validateForm({ ...formFromRow(row), phone: '123' }).phone).toBeDefined();
  });
  test('email is lowercased; a half-typed one is not saved', () => {
    expect(diff({ ...formFromRow(row), email: ' Sam@Example.COM ' }, row)).toBeNull();
    expect(diff({ ...formFromRow(row), email: 'New@Mail.com' }, row)).toEqual({ email: 'new@mail.com' });
    expect(validateForm({ ...formFromRow(row), email: 'sam@' }).email).toBeDefined();
  });
  test('tee preference saves and clears', () => {
    expect(diff({ ...formFromRow(row), teePreference: 'blue' }, row)).toEqual({ tee_preference: 'blue' });
  });
  test('delete needs the word', () => { expect(canDelete('DELETE')).toBe(true); expect(canDelete('delete')).toBe(false); });
});
