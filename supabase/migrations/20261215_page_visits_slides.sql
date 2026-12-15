-- Tempo por slide nas apresentações em slides (ex.: /apresentacao/londonhelp4u). Só acrescenta colunas.
-- slides: {"1": 12, "2": 40, ...} segundos ativos em cada slide; max_slide: último slide alcançado.
alter table public.page_visits add column if not exists slides jsonb;
alter table public.page_visits add column if not exists max_slide integer;
