-- Security review I-1, I-5: a course color is a hex color (pages write it into a style
-- attribute), and a course's Moodle link has a maximum length.
begin;
select plan(6);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@example.test');

select lives_ok($$insert into public.courses (id, user_id, name, color) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Course A', '#1d4ed8')$$, 'a hex color is saved');
select throws_ok($$insert into public.courses (user_id, name, color) values
  ('00000000-0000-0000-0000-00000000000a', 'x', 'red;background:url(//evil.example/x)')$$, '23514', null, 'a color that carries more CSS is refused');
select throws_ok($$insert into public.courses (user_id, name, color) values
  ('00000000-0000-0000-0000-00000000000a', 'y', '#12345')$$, '23514', null, 'a short hex color is refused');
select throws_ok($$insert into public.courses (user_id, name, color) values
  ('00000000-0000-0000-0000-00000000000a', 'z', E'#123456\n;x')$$, '23514', null, 'a hex color followed by another line is refused');

select lives_ok($$update public.courses set moodle_url = 'https://moodle27.braude.ac.il/course/view.php?id=' || repeat('1', 1900)
  where id = 'c0000000-0000-0000-0000-00000000000a'$$, 'a long Moodle link within the limit is saved');
select throws_ok($$update public.courses set moodle_url = 'https://moodle27.braude.ac.il/' || repeat('a', 2000)
  where id = 'c0000000-0000-0000-0000-00000000000a'$$, '23514', null, 'a Moodle link over 2000 characters is refused');

select * from finish();
rollback;
