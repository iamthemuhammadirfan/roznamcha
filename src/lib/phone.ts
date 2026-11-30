// Phone numbers as sign-in names. Accounts are keyed by phone: a munshi added with only a
// number gets a login email made from it (923001234567@phone.roznamcha.app). It is never
// shown and never mailed: sign-in turns the typed number back into it, and the screens
// show the number instead. The number is the WhatsApp form, so a later WhatsApp OTP can
// use the same key. supabase/functions/team/index.ts repeats loginPhone and
// phoneLoginEmail (Edge Functions can't import app code); keep the two in step.
import { toWhatsAppNumber } from './money';

export const PHONE_LOGIN_DOMAIN = 'phone.roznamcha.app';

/**
 * A number as one canonical string of digits: a Pakistani mobile in any usual spelling
 * (0300-1234567, +92 300 1234567) → 923001234567; another country's number only when
 * typed with its code (+971…, 00971…), 10–15 digits. Anything else is null.
 */
export function loginPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  const pk = toWhatsAppNumber(input);
  if (pk) return pk;
  const trimmed = input.trim();
  const digits = trimmed.replace(/\D/g, '');
  const international = trimmed.startsWith('+') ? digits : digits.startsWith('00') ? digits.slice(2) : null;
  return international && international.length >= 10 && international.length <= 15 ? international : null;
}

export function phoneLoginEmail(phone: string): string | null {
  const p = loginPhone(phone);
  return p ? `${p}@${PHONE_LOGIN_DOMAIN}` : null;
}

/** The number behind a phone-login email, or null for a real email. */
export function phoneOfLoginEmail(email: string | null | undefined): string | null {
  const m = email?.toLowerCase().match(/^(\d{10,15})@phone\.roznamcha\.app$/);
  return m ? m[1] : null;
}

/** What the sign-in box holds → the email Supabase signs in with (null: not usable). */
export function signInEmail(identifier: string): string | null {
  const id = identifier.trim();
  if (id.includes('@')) return id.toLowerCase();
  return phoneLoginEmail(id);
}

/** 923001234567 → +92 300 1234567; other canonical numbers as +digits. */
export function formatPhone(phone: string): string {
  const p = loginPhone(phone) ?? (/^\d{10,15}$/.test(phone) ? phone : null);
  if (!p) return phone;
  return p.startsWith('92') && p.length === 12 ? `+92 ${p.slice(2, 5)} ${p.slice(5)}` : `+${p}`;
}

/** How to show a login: the number for a phone login, otherwise the email itself. */
export function displayLogin(email: string | null | undefined): string | null {
  const p = phoneOfLoginEmail(email);
  return p ? formatPhone(p) : (email ?? null);
}

/**
 * A member's number as saved on membership.phone: +923001234567, so every number is
 * stored one way. Null when it isn't a usable mobile number.
 */
export function memberPhone(input: string | null | undefined): string | null {
  const p = loginPhone(input);
  return p ? `+${p}` : null;
}
