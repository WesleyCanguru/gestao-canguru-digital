-- Desfaz 20261215_page_visits_slides.sql.
alter table public.page_visits drop column if exists slides;
alter table public.page_visits drop column if exists max_slide;
