-- A munshi can't change a wage, attendance included.
--
-- assignment.daily_rate_paisa is owner-only, but every attendance row carries its own
-- rate_applied_paisa and overtime_hours, and balances are derived from them. Nothing
-- checked those, so a munshi (a modified app, or the REST API with his own login) could
-- mark a day at any rate, or raise the rate and overtime on the last 7 days.
--
-- For anyone but the owner:
--   insert: the rate is the assignment's current daily rate; overtime is 0.
--   update: rate and overtime keep their old values, and the row stays on its assignment.
-- Values are corrected, not refused, so an honest offline save never lands in "not saved":
-- the app already sends exactly these values (mutations.ts markAttendance never sends
-- overtime and takes the rate from the assignment). If the owner changed the rate while
-- the munshi was offline, his day is stored at the new rate and syncs back to his phone.
-- The owner, and the service role (auth.uid() is null), are unchanged.

create function private.attendance_wage_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or private.is_owner(new.business_id) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    select a.daily_rate_paisa into new.rate_applied_paisa from assignment a where a.id = new.assignment_id;
    new.overtime_hours := 0;
  else
    if new.assignment_id <> old.assignment_id then
      raise exception 'only the owner moves attendance to another assignment' using errcode = '42501';
    end if;
    new.rate_applied_paisa := old.rate_applied_paisa;
    new.overtime_hours := old.overtime_hours;
  end if;
  return new;
end;
$$;
revoke execute on function private.attendance_wage_guard() from public, anon, authenticated;

create trigger attendance_wage_guard before insert or update on attendance
  for each row execute function private.attendance_wage_guard();
