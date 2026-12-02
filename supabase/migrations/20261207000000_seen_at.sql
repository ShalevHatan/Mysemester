-- Stage 7: "חדש" and "המועד השתנה". The student's page marks the items it showed as seen, so
-- the student may now update seen_at too (still nothing the sync owns: title, due date, source).
grant update (seen_at) on public.assignments to authenticated;
