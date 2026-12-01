begin;
select plan(26);

-- The one table of name-key cases. src/domain/course-name.test.ts reads this very
-- block (between the $cases$ markers) and checks normalizeCourseName against it,
-- so the TS and SQL sides cannot drift apart. Each row: [input, expected key].
create function pg_temp.cases() returns jsonb language sql as $f$
  select $cases$[
    ["  מבוא  לבינה ‏מלאכותית ", "מבוא לבינה מלאכותית"],
    ["(Web)", "(web)"],
    ["(WEB)", "(web)"],
    ["ל’ ד״ר", "ל' ד\"ר"],
    ["ל׳ “מבוא”", "ל' \"מבוא\""],
    ["‎א‏ב‪ג‫ד‬ה‭ו‮ז", "אבגדהוז"],
    [" א  ב\tג\nד\r\nה\u000bו\u000cז ח　ט﻿", "א ב ג ד ה ו ז ח ט"],
    [" א  ב ג ד ה", "א ב ג ד ה"],
    ["טכנולוגיות אינטרנט מתקדמות (WEB)", "טכנולוגיות אינטרנט מתקדמות (web)"],
    ["Data Mining \u200e AND ML", "data mining and ml"],
    ["ÉCOLE Σίγμα Ωmega", "École Σίγμα Ωmega"],
    ["פיזיקה להנדסת תכנה ל'", "פיזיקה להנדסת תכנה ל'"],
    ["כריית נתונים ומערכות לומדות", "כריית נתונים ומערכות לומדות"],
    ["​ זרוע ", "​ זרוע"],
    ["   ", ""],
    ["", ""]
  ]$cases$::jsonb
$f$;

select is(public.course_name_key(c->>0), c->>1, format('course_name_key case %s', n))
from jsonb_array_elements(pg_temp.cases()) with ordinality as t(c, n)
order by n;

select is(public.course_name_key(null), null, 'course_name_key(null) is null');
select is(
  (select provolatile from pg_proc where oid = 'public.course_name_key(text)'::regprocedure),
  'i'::"char", 'course_name_key is immutable');
select function_privs_are('public', 'course_name_key', array['text'], 'anon', array[]::text[],
  'anon cannot execute course_name_key');

-- A course from before stage 3: coded, no alias at all (the backfill ran at migration
-- time; this one is created after it, like a course the backfill skipped).
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'c1@example.test');
insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1', 'yedion', 'info.braude.ac.il');
insert into public.courses (id, user_id, code, raw_code, name, color) values
  ('c0000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1', '61775', '2027_1_6_61775',
   'טכנולוגיות אינטרנט מתקדמות (WEB)', '#1d4ed8'),
  ('c0000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c1', null, null,
   'סמינר', '#1d4ed8');

create function pg_temp.y(key text, name text) returns jsonb language sql as $$
  select jsonb_build_object(
    'courses', jsonb_build_array(jsonb_build_object('nameKey', key, 'name', name, 'color', '#999999')),
    'sessions', jsonb_build_array(jsonb_build_object(
      'sourceUid', 's-' || key, 'course', jsonb_build_object('name', name, 'nameKey', key),
      'startsAt', now() + interval '1 day', 'endsAt', now() + interval '1 day 2 hours',
      'sessionType', 'lecture', 'lecturer', null, 'room', null, 'cancelled', false)),
    'exams', '[]'::jsonb, 'markers', '[]'::jsonb, 'terms', '[]'::jsonb)
$$;

select is(
  (public.apply_yedion_sync('50000000-0000-0000-0000-0000000000c1',
     pg_temp.y('טכנולוגיות אינטרנט מתקדמות (web)', 'טכנולוגיות אינטרנט מתקדמות (WEB)'), 0)
   ->> 'coursesMatched')::int,
  1, 'a coded course with no alias is matched by its name key');
select is(
  (select count(*)::int from public.courses where user_id = '00000000-0000-0000-0000-0000000000c1'),
  2, 'no duplicate course is created');
select results_eq(
  $$select course_id, confirmed from public.course_aliases
    where user_id = '00000000-0000-0000-0000-0000000000c1' and source = 'yedion'$$,
  $$values ('c0000000-0000-0000-0000-0000000000c1'::uuid, true)$$,
  'the match is recorded as a confirmed Yedion alias of the coded course');
select is(
  (select course_id from public.class_sessions where user_id = '00000000-0000-0000-0000-0000000000c1'),
  'c0000000-0000-0000-0000-0000000000c1'::uuid, 'the session belongs to the coded course');

-- A code-less course is never a fallback target: its name makes a new pending course.
select is(
  (public.apply_yedion_sync('50000000-0000-0000-0000-0000000000c1', pg_temp.y('סמינר', 'סמינר'), 0)
   ->> 'coursesCreated')::int,
  1, 'a code-less course with the same name is not matched by the fallback');
select is(
  (select confirmed from public.course_aliases
   where user_id = '00000000-0000-0000-0000-0000000000c1' and source = 'yedion' and name_key = 'סמינר'),
  false, 'and its alias waits for the student');

-- Another user's coded course with the same name is never matched.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c2', 'c2@example.test');
insert into public.calendar_sources (id, user_id, kind, url_host) values
  ('50000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c2', 'yedion', 'info.braude.ac.il');
select is(
  (public.apply_yedion_sync('50000000-0000-0000-0000-0000000000c2',
     pg_temp.y('טכנולוגיות אינטרנט מתקדמות (web)', 'טכנולוגיות אינטרנט מתקדמות (WEB)'), 0)
   ->> 'coursesCreated')::int,
  1, 'another user''s coded course is never a match');

select * from finish();
rollback;
