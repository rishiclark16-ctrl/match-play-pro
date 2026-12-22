import { describe, expect, test } from 'bun:test';
import { passwordStrength, validateAuth } from './model';

const f = { fullName: '', email: 'a@b.co', password: 'Golfgolf1' };

describe('auth form', () => {
  test('sign in only needs an email and a password', () => {
    expect(validateAuth('signin', { ...f, password: 'x' })).toEqual({});
    expect(validateAuth('signin', { ...f, email: 'nope', password: '' })).toEqual({ email: 'Please enter a valid email', password: 'Password is required' });
  });
  test('sign up rules', () => {
    expect(validateAuth('signup', f)).toEqual({});
    expect(validateAuth('signup', { ...f, fullName: 'A' }).fullName).toBeDefined();
    expect(validateAuth('signup', { ...f, password: 'short' }).password).toBe('Password must be at least 8 characters');
    expect(validateAuth('signup', { ...f, password: 'golfgolf1' }).password).toBe('Must contain an uppercase letter');
    expect(validateAuth('signup', { ...f, password: 'Golfgolfg' }).password).toBe('Must contain a number');
  });
  test('strength', () => {
    expect(passwordStrength('a').label).toBe('Weak');
    expect(passwordStrength('Golfgolf1').label).toBe('Good');
    expect(passwordStrength('Golfgolf1234!').label).toBe('Strong');
  });
});
