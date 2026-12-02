-- Desfaz 20261203_comando_comercial.sql. Apaga a fila e o estado do Comando.
-- O artifact antigo (claude.ai/artifact/YPnPzM25RyREHwhaKuQEZK) continua como backup dos dados.
drop table if exists public.comercial_fila;
drop table if exists public.comercial_kv;
