begin;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

-- One statement, three courses that all ask for the same color.
insert into public.courses (user_id, code, name, color) values
  ('00000000-0000-0000-0000-00000000000a', '1', 'One', '#1d4ed8'),
  ('00000000-0000-0000-0000-00000000000a', '2', 'Two', '#1d4ed8'),
  ('00000000-0000-0000-0000-00000000000a', '3', 'Three', '#1d4ed8');

select is((select count(distinct color)::int from public.courses where user_id = '00000000-0000-0000-0000-00000000000a'), 3,
  'courses of one student get different colors');
select is((select color from public.courses where code = '1' and user_id = '00000000-0000-0000-0000-00000000000a'), '#1d4ed8',
  'the first course keeps the color it asked for');
select is((select color from public.courses where code = '2' and user_id = '00000000-0000-0000-0000-00000000000a'), '#047857',
  'a taken color is replaced by the first free palette color');

insert into public.courses (user_id, code, name, color) values
  ('00000000-0000-0000-0000-00000000000b', '1', 'Other', '#1d4ed8');
select is((select color from public.courses where user_id = '00000000-0000-0000-0000-00000000000b'), '#1d4ed8',
  'another student''s colors do not matter');

-- Twelve palette colors: the thirteenth course keeps what it asked for.
insert into public.courses (user_id, code, name, color)
select '00000000-0000-0000-0000-00000000000a', 'x' || g, 'More ' || g, '#1d4ed8' from generate_series(4, 12) g;
select is((select count(distinct color)::int from public.courses where user_id = '00000000-0000-0000-0000-00000000000a'), 12,
  'twelve courses use all twelve colors');
insert into public.courses (user_id, code, name, color) values
  ('00000000-0000-0000-0000-00000000000a', 'x13', 'Thirteen', '#1d4ed8');
select is((select color from public.courses where code = 'x13'), '#1d4ed8', 'with the palette used up, the asked color stays');

select * from finish();
rollback;
