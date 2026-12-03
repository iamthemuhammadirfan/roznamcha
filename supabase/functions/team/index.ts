// The owner manages munshi accounts from Settings → Team: add a munshi, set a munshi's
// password, or remove a munshi's access. All need the service-role key, which never
// ships in the app, so they run here. The caller must be the owner of the business named
// in the request; reset and revoke only ever touch a munshi of that same business who
// owns no business anywhere.
//
// Removing access never deletes the auth user: every row they entered points at it
// (created_by), so deleting would be refused — and the data must stay. Instead the
// membership goes and, if they belong nowhere else, their login is banned. Adding the
// same email again brings them back.
//
// Accounts are kept by mobile number. A munshi added with only a number signs in with
// it: the login is an email made from it (923001234567@phone.roznamcha.app), never shown
// or mailed; the app turns a typed number back into it (src/lib/phone.ts — loginPhone and
// phoneLoginEmail below repeat it; keep the two in step). An email is still accepted, as
// the login instead; the number is then the member's contact number. Apps from before
// this change may send an email and no number, which is still allowed.
//
// A new munshi starts on the projects the owner picked on the same form: "All projects"
// or a list (membership.all_projects and membership_project). Changing them later is a
// normal offline edit from the phone; see setMemberProjects in the app.
import { createClient } from '@supabase/supabase-js';

const url = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

/** Supabase's default minimum; the app checks the same before sending. */
const MIN_PASSWORD = 6;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Body =
  | {
      action: 'create';
      businessId: string;
      email?: string;
      password: string;
      name: string;
      phone?: string;
      allProjects?: boolean;
      projectIds?: string[];
    }
  | { action: 'reset'; businessId: string; userId: string; password: string }
  | { action: 'revoke'; businessId: string; userId: string };

/** Long enough to mean "until restored"; adding the munshi again lifts it. */
const BANNED = '876000h';

/** Error codes the app turns into Urdu/English messages (src/lib/team.ts). */
type Code =
  | 'unauthorized'
  | 'not_owner'
  | 'not_munshi'
  | 'invalid_email'
  | 'weak_password'
  | 'invalid_name'
  | 'invalid_phone'
  | 'exists'
  | 'bad_request'
  | 'failed';

/** Same limits as membership's check constraints. */
function cleanName(name: unknown) {
  const n = String(name ?? '').trim();
  return n.length >= 1 && n.length <= 80 ? n : null;
}
function cleanPhone(phone: unknown): string | null | false {
  const p = String(phone ?? '').replace(/[^\d+]/g, '');
  if (!p) return null;
  return p.length >= 7 && p.length <= 20 ? p : false;
}

const PHONE_LOGIN_DOMAIN = 'phone.roznamcha.app';

/** Same as src/lib/phone.ts loginPhone: one canonical string of digits, or null. */
function loginPhone(input: unknown): string | null {
  const raw = String(input ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('92') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 11) return `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith('3')) return `92${digits}`;
  const international = raw.startsWith('+') ? digits : digits.startsWith('00') ? digits.slice(2) : null;
  return international && international.length >= 10 && international.length <= 15 ? international : null;
}

/** Same as src/lib/phone.ts memberPhone: 03001234567 for Pakistan, +digits otherwise. */
function storedPhone(login: string): string {
  return login.startsWith('92') && login.length === 12 ? `0${login.slice(2)}` : `+${login}`;
}

type Access = { all: boolean; ids: string[] };

/** "All projects" or a list of project ids; nothing given means no project yet. */
function cleanAccess(all: unknown, ids: unknown): Access | null {
  if (all !== undefined && typeof all !== 'boolean') return null;
  if (ids !== undefined && (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string'))) return null;
  return { all: all === true, ids: [...new Set((ids as string[] | undefined) ?? [])] };
}

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
const fail = (status: number, error: Code) => reply(status, { error });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return fail(405, 'bad_request');

  // Who is asking: resolve the caller from their own JWT.
  const authorization = req.headers.get('Authorization');
  if (!authorization) return fail(401, 'unauthorized');
  const asCaller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const {
    data: { user },
  } = await asCaller.auth.getUser();
  if (!user) return fail(401, 'unauthorized');

  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body || typeof body.businessId !== 'string') return fail(400, 'bad_request');
  if (body.action !== 'revoke') {
    if (typeof body.password !== 'string') return fail(400, 'bad_request');
    if (body.password.length < MIN_PASSWORD) return fail(400, 'weak_password');
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: caller } = await admin
    .from('membership')
    .select('role')
    .eq('business_id', body.businessId)
    .eq('user_id', user.id)
    .maybeSingle();
  if (caller?.role !== 'owner') return fail(403, 'not_owner');

  if (body.action === 'create') {
    const typedEmail = String(body.email ?? '').trim().toLowerCase();
    if (typedEmail && !EMAIL.test(typedEmail)) return fail(400, 'invalid_email');
    const name = cleanName(body.name);
    if (!name) return fail(400, 'invalid_name');
    const login = loginPhone(body.phone);
    // With no email the number is the login, so it must be a real mobile number.
    if (!typedEmail && !login) return fail(400, 'invalid_phone');
    const phone = login ? storedPhone(login) : cleanPhone(body.phone);
    if (phone === false) return fail(400, 'invalid_phone');
    const email = typedEmail || `${login}@${PHONE_LOGIN_DOMAIN}`;
    const details = { name, phone };
    const access = cleanAccess(body.allProjects, body.projectIds);
    if (!access) return fail(400, 'bad_request');

    const { data, error } = await admin.auth.admin.createUser({ email, password: body.password, email_confirm: true });
    if (error?.code === 'email_exists') return restore(email, body.businessId, body.password, details, access);
    if (error || !data.user) {
      if (error?.code === 'email_address_invalid') return fail(400, 'invalid_email');
      if (error?.code === 'weak_password') return fail(400, 'weak_password');
      console.error('createUser', error);
      return fail(500, 'failed');
    }

    // membership.email is filled in by its insert trigger.
    const joined = await join(body.businessId, data.user.id, details, access);
    if (!joined) {
      // Don't leave an account that belongs to no business.
      await admin.auth.admin.deleteUser(data.user.id);
      return fail(500, 'failed');
    }
    return reply(200, { userId: data.user.id });
  }

  if (body.action === 'reset' || body.action === 'revoke') {
    if (typeof body.userId !== 'string') return fail(400, 'bad_request');
    if (!(await isMunshiOf(body.businessId, body.userId))) return fail(403, 'not_munshi');
  }

  if (body.action === 'revoke') {
    const { error } = await admin
      .from('membership')
      .delete()
      .eq('business_id', body.businessId)
      .eq('user_id', body.userId);
    if (error) {
      console.error('membership delete', error);
      return fail(500, 'failed');
    }
    // Still in another business: leave their login alone.
    const { count: elsewhere } = await admin
      .from('membership')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', body.userId);
    if (!elsewhere) {
      const { error: banError } = await admin.auth.admin.updateUserById(body.userId, { ban_duration: BANNED });
      if (banError) console.error('ban', banError); // Access is already gone with the membership.
    }
    return reply(200, { ok: true });
  }

  if (body.action === 'reset') {
    const { error } = await admin.auth.admin.updateUserById(body.userId, { password: body.password });
    if (error) {
      if (error.code === 'weak_password') return fail(400, 'weak_password');
      console.error('updateUserById', error);
      return fail(500, 'failed');
    }
    return reply(200, { ok: true });
  }

  return fail(400, 'bad_request');

  /**
   * Make the user a munshi of the business with these projects. A picked project of
   * another business is refused by membership_project's trigger; then the membership
   * goes too, so a munshi is never left half-made.
   */
  async function join(
    businessId: string,
    userId: string,
    details: { name: string; phone: string | null },
    access: Access,
  ) {
    const { data: member, error } = await admin
      .from('membership')
      .insert({ business_id: businessId, user_id: userId, role: 'munshi', all_projects: access.all, ...details })
      .select('id')
      .single();
    if (error || !member) {
      console.error('membership insert', error);
      return false;
    }
    if (access.ids.length === 0) return true;
    const { error: pickError } = await admin.from('membership_project').insert(
      access.ids.map((projectId) => ({
        business_id: businessId,
        membership_id: member.id,
        user_id: userId,
        project_id: projectId,
        created_by: user!.id,
      })),
    );
    if (pickError) {
      console.error('membership_project insert', pickError);
      await admin.from('membership').delete().eq('id', member.id);
      return false;
    }
    return true;
  }

  /** A munshi of this business who owns no business anywhere (owners are never managed here). */
  async function isMunshiOf(businessId: string, userId: string) {
    const { data: target } = await admin
      .from('membership')
      .select('role')
      .eq('business_id', businessId)
      .eq('user_id', userId)
      .maybeSingle();
    if (target?.role !== 'munshi') return false;
    const { count: ownsAny } = await admin
      .from('membership')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('role', 'owner');
    return !ownsAny;
  }

  /**
   * The email already has an account. If it belongs to no business — a munshi whose
   * access was removed — bring it back here with the new password; otherwise refuse.
   */
  async function restore(
    email: string,
    businessId: string,
    password: string,
    details: { name: string; phone: string | null },
    access: Access,
  ) {
    // No lookup-by-email in the admin API; a business has a handful of accounts.
    const { data: list, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const found = list?.users.find((u) => u.email?.toLowerCase() === email);
    if (error || !found) return fail(409, 'exists');
    const { count: memberships } = await admin
      .from('membership')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', found.id);
    if (memberships) return fail(409, 'exists');

    const { error: updateError } = await admin.auth.admin.updateUserById(found.id, { password, ban_duration: 'none' });
    if (updateError) {
      if (updateError.code === 'weak_password') return fail(400, 'weak_password');
      console.error('restore update', updateError);
      return fail(500, 'failed');
    }
    if (!(await join(businessId, found.id, details, access))) return fail(500, 'failed');
    return reply(200, { userId: found.id, restored: true });
  }
});
