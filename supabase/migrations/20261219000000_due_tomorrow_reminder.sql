-- A reminder on the day before every deadline (src/domain/reminders.ts, reason due_tomorrow),
-- from 07:30 Jerusalem time. Computed like the others; the student may turn the type off.
alter table public.reminder_settings drop constraint reminder_settings_reminder_type_check;
alter table public.reminder_settings
  add constraint reminder_settings_reminder_type_check check (reminder_type in ('due_tomorrow', 'overdue_open', 'target_passed'));
