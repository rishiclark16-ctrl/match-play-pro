import { describe, expect, test } from 'bun:test';
import { courseLabel, finishUpdate, handicapError, nameError, STEPS } from './model';

const none = { name: '', phone: '', handicap: '', tee: '', course: null };

describe('onboarding model', () => {
  test('name is the first step and required', () => {
    expect(STEPS[0]).toBe('name');
    expect(nameError('  ')).not.toBeNull();
    expect(nameError('<b></b>')).not.toBeNull();
    expect(nameError('Sam')).toBeNull();
    expect(nameError('x'.repeat(51))).not.toBeNull();
  });
  test('handicap range', () => {
    expect(handicapError('')).toBeNull();
    expect(handicapError('8,4')).toBeNull();
    expect(handicapError('-5')).toBeNull();
    expect(handicapError('55')).not.toBeNull();
    expect(handicapError('abc')).not.toBeNull();
  });
  test('skipped answers are left alone; phone is digits only', () => {
    expect(finishUpdate(none)).toEqual({ has_onboarded: true });
    expect(finishUpdate({ name: ' Sam ', phone: '(515) 249-6053', handicap: '8.44', tee: 'Blue', course: { id: '1', name: 'Sonoma' } }))
      .toEqual({ has_onboarded: true, full_name: 'Sam', phone: '5152496053', handicap: 8.4, tee_preference: 'Blue', home_course_id: '1', home_course_name: 'Sonoma' });
  });
  test('course label', () => {
    expect(courseLabel({ course_name: 'II', club_name: 'Sonoma' })).toBe('II - Sonoma');
    expect(courseLabel({ course_name: 'Harding' })).toBe('Harding');
  });
});
