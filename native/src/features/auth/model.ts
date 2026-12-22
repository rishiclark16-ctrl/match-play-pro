/** Email sign-in / sign-up checks. Same rules and messages as web src/pages/Auth.tsx (keep in step). */
export type AuthMode = 'signin' | 'signup';
export interface AuthFields { fullName: string; email: string; password: string }
export interface AuthErrors { fullName?: string; email?: string; password?: string }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateAuth(mode: AuthMode, f: AuthFields): AuthErrors {
  const e: AuthErrors = {};
  if (!EMAIL.test(f.email.trim())) e.email = 'Please enter a valid email';
  if (mode === 'signin') {
    if (!f.password) e.password = 'Password is required';
    return e;
  }
  const name = f.fullName.trim();
  if (name && name.length < 2) e.fullName = 'Name must be at least 2 characters';
  if (f.password.length < 8) e.password = 'Password must be at least 8 characters';
  else if (!/[A-Z]/.test(f.password)) e.password = 'Must contain an uppercase letter';
  else if (!/[0-9]/.test(f.password)) e.password = 'Must contain a number';
  return e;
}

export const passwordRequirements = (password: string) => [
  { label: '8+ chars', met: password.length >= 8 },
  { label: 'Uppercase', met: /[A-Z]/.test(password) },
  { label: 'Number', met: /[0-9]/.test(password) },
];

export function passwordStrength(password: string): { score: number; label: 'Weak' | 'Fair' | 'Good' | 'Strong' } {
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  return { score, label: score <= 1 ? 'Weak' : score <= 2 ? 'Fair' : score <= 3 ? 'Good' : 'Strong' };
}
