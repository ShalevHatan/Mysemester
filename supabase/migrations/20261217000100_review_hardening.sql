-- Security review hardening (docs/security/pre-launch-review.md, I-1 and I-5).
-- Written to be safe to run twice.

-- I-1: pages write the course color into a style attribute as it is. Only the sync and the demo
-- seed set it today, from fixed palettes; the constraint keeps it a color whoever writes it.
alter table public.courses drop constraint if exists courses_color_check;
alter table public.courses add constraint courses_color_check check (color ~ '^#[0-9a-fA-F]{6}$');

-- I-5: the Moodle link was checked for its host and characters, not for its length.
alter table public.courses drop constraint if exists courses_moodle_url_length_check;
alter table public.courses add constraint courses_moodle_url_length_check check (moodle_url is null or length(moodle_url) <= 2000);
