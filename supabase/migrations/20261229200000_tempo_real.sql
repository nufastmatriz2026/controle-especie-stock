-- Atualização ao vivo na página (Supabase Realtime). O RLS continua valendo para os avisos.
alter publication supabase_realtime add table public.lancamentos, public.importacoes, public.conferencias;
