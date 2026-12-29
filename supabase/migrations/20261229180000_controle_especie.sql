-- Controle de dinheiro em espécie — Stock Pneus (Barão de Melo, Barreiro, Pedro II)
-- Perfis: admin (tudo), loja (só a própria loja), leitura (vê as 3 lojas, não altera)

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------- tabelas ----------
create table public.lojas (
  id text primary key,
  nome text not null,
  cod_datacar text not null unique,
  saldo_inicial numeric(14,2) not null default 0,
  data_inicio date not null default current_date,
  ordem int not null default 0
);

insert into public.lojas (id, nome, cod_datacar, ordem, data_inicio) values
  ('barao',    'Barão de Melo', '1162', 1, date '2026-12-29'),
  ('barreiro', 'Barreiro',      '1409', 2, date '2026-12-29'),
  ('pedro2',   'Pedro II',      '1161', 3, date '2026-12-29');

create table public.perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  email text,
  papel text not null check (papel in ('admin','loja','leitura')),
  loja_id text references public.lojas(id),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check (papel <> 'loja' or loja_id is not null)
);

create table public.lancamentos (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  loja_id text not null references public.lojas(id),
  tipo text not null check (tipo in ('entrada','saida')),
  categoria text not null,
  descricao text,
  valor numeric(14,2) not null check (valor > 0),
  responsavel text,
  origem text not null default 'manual' check (origem in ('manual','crm')),
  crm_chave text unique,
  criado_por uuid references auth.users(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references auth.users(id),
  alterado_em timestamptz,
  check (
    (tipo = 'entrada' and categoria in ('Venda em dinheiro','Suprimento de caixa','Outros')) or
    (tipo = 'saida'   and categoria in ('Depósito no banco','Sangria','Despesa','Vale','Outros'))
  ),
  check (origem = 'manual' or crm_chave is not null)
);
create index on public.lancamentos (loja_id, data);

create table public.conferencias (
  id uuid primary key default gen_random_uuid(),
  loja_id text not null references public.lojas(id),
  data date not null,
  valor_contado numeric(14,2) not null check (valor_contado >= 0),
  saldo_sistema numeric(14,2) not null,
  diferenca numeric(14,2) generated always as (valor_contado - saldo_sistema) stored,
  observacao text,
  criado_por uuid references auth.users(id),
  criado_em timestamptz not null default now(),
  unique (loja_id, data)
);

create table public.importacoes (
  id bigint generated always as identity primary key,
  iniciado_em timestamptz not null default now(),
  terminado_em timestamptz,
  origem text not null default 'automatica',
  ok boolean,
  inseridos int not null default 0,
  mensagem text
);

create table public.auditoria (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro_id uuid,
  acao text not null,
  usuario uuid,
  em timestamptz not null default now(),
  antes jsonb,
  depois jsonb
);

-- ---------- funções de apoio (perfil do usuário logado) ----------
create or replace function public.meu_papel() returns text
language sql stable security definer set search_path = public as
$$ select papel from public.perfis where user_id = auth.uid() and ativo $$;

create or replace function public.minha_loja() returns text
language sql stable security definer set search_path = public as
$$ select loja_id from public.perfis where user_id = auth.uid() and ativo $$;

create or replace function public.pode_ver_loja(l text) returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.meu_papel() in ('admin','leitura') or (public.meu_papel() = 'loja' and public.minha_loja() = l), false) $$;

create or replace function public.pode_lancar_loja(l text) returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.meu_papel() = 'admin' or (public.meu_papel() = 'loja' and public.minha_loja() = l), false) $$;

-- ---------- gatilhos: quem criou/alterou e quando + auditoria ----------
create or replace function public.tg_lancamentos_autoria() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.criado_em := now();
    new.alterado_por := null; new.alterado_em := null;
    if auth.uid() is not null then
      new.criado_por := auth.uid();
      new.origem := 'manual';           -- usuário nunca cria lançamento "do CRM"
      new.crm_chave := null;
    end if;
  else
    new.id := old.id; new.criado_por := old.criado_por; new.criado_em := old.criado_em;
    new.origem := old.origem; new.crm_chave := old.crm_chave;
    new.alterado_por := auth.uid(); new.alterado_em := now();
  end if;
  return new;
end $$;
create trigger lancamentos_autoria before insert or update on public.lancamentos
for each row execute function public.tg_lancamentos_autoria();

create or replace function public.tg_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria (tabela, registro_id, acao, usuario, antes, depois)
  values (tg_table_name, coalesce(new.id, old.id), tg_op, auth.uid(),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
create trigger lancamentos_auditoria after insert or update or delete on public.lancamentos
for each row execute function public.tg_auditoria();
create trigger conferencias_auditoria after insert or update or delete on public.conferencias
for each row execute function public.tg_auditoria();

create or replace function public.tg_conferencias_autoria() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then new.criado_por := auth.uid(); end if;
  new.criado_em := now();
  return new;
end $$;
create trigger conferencias_autoria before insert or update on public.conferencias
for each row execute function public.tg_conferencias_autoria();

-- ---------- saldo da loja até um dia (respeita o acesso de quem consulta) ----------
create or replace function public.saldo_ate(p_loja text, p_data date) returns numeric
language sql stable security invoker set search_path = public as $$
  select l.saldo_inicial + coalesce(sum(case m.tipo when 'entrada' then m.valor else -m.valor end), 0)
  from public.lojas l
  left join public.lancamentos m on m.loja_id = l.id and m.data >= l.data_inicio and m.data <= p_data
  where l.id = p_loja
  group by l.saldo_inicial
$$;

-- saldo de cada loja ao fim do dia + entradas/saídas do dia (cada usuário vê só as lojas permitidas)
create or replace function public.saldos_lojas(p_data date)
returns table (loja_id text, nome text, ordem int, saldo numeric, entradas_dia numeric, saidas_dia numeric)
language sql stable security invoker set search_path = public as $$
  select l.id, l.nome, l.ordem,
    l.saldo_inicial + coalesce(sum(case m.tipo when 'entrada' then m.valor else -m.valor end), 0),
    coalesce(sum(m.valor) filter (where m.data = p_data and m.tipo = 'entrada'), 0),
    coalesce(sum(m.valor) filter (where m.data = p_data and m.tipo = 'saida'), 0)
  from public.lojas l
  left join public.lancamentos m on m.loja_id = l.id and m.data >= l.data_inicio and m.data <= p_data
  group by l.id
  order by l.ordem
$$;

-- resumo mensal por loja
create or replace function public.resumo_mensal(p_ano int)
returns table (loja_id text, mes int, entradas numeric, saidas numeric)
language sql stable security invoker set search_path = public as $$
  select m.loja_id, extract(month from m.data)::int,
    coalesce(sum(m.valor) filter (where m.tipo = 'entrada'), 0),
    coalesce(sum(m.valor) filter (where m.tipo = 'saida'), 0)
  from public.lancamentos m
  where extract(year from m.data) = p_ano
  group by 1, 2
$$;

-- ---------- RLS ----------
alter table public.lojas        enable row level security;
alter table public.perfis       enable row level security;
alter table public.lancamentos  enable row level security;
alter table public.conferencias enable row level security;
alter table public.importacoes  enable row level security;
alter table public.auditoria    enable row level security;

create policy lojas_ver on public.lojas for select to authenticated using (public.pode_ver_loja(id));
create policy lojas_admin on public.lojas for update to authenticated
  using (public.meu_papel() = 'admin') with check (public.meu_papel() = 'admin');

create policy perfis_ver on public.perfis for select to authenticated
  using (user_id = auth.uid() or public.meu_papel() = 'admin');

create policy lanc_ver on public.lancamentos for select to authenticated using (public.pode_ver_loja(loja_id));
create policy lanc_inserir on public.lancamentos for insert to authenticated
  with check (public.pode_lancar_loja(loja_id));
create policy lanc_editar on public.lancamentos for update to authenticated
  using (public.pode_lancar_loja(loja_id) and (origem = 'manual' or public.meu_papel() = 'admin'))
  with check (public.pode_lancar_loja(loja_id));
create policy lanc_excluir on public.lancamentos for delete to authenticated
  using (public.pode_lancar_loja(loja_id) and (origem = 'manual' or public.meu_papel() = 'admin'));

create policy conf_ver on public.conferencias for select to authenticated using (public.pode_ver_loja(loja_id));
create policy conf_inserir on public.conferencias for insert to authenticated with check (public.pode_lancar_loja(loja_id));
create policy conf_editar on public.conferencias for update to authenticated
  using (public.pode_lancar_loja(loja_id)) with check (public.pode_lancar_loja(loja_id));
create policy conf_excluir on public.conferencias for delete to authenticated using (public.meu_papel() = 'admin');

create policy imp_ver on public.importacoes for select to authenticated using (public.meu_papel() is not null);
create policy aud_ver on public.auditoria for select to authenticated using (public.meu_papel() = 'admin');

-- ---------- permissões (a API não expõe tabelas novas automaticamente) ----------
revoke all on all tables in schema public from anon;
grant select, update on public.lojas to authenticated;
grant select on public.perfis to authenticated;
grant select, insert, update, delete on public.lancamentos to authenticated;
grant select, insert, update, delete on public.conferencias to authenticated;
grant select on public.importacoes, public.auditoria to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.meu_papel(), public.minha_loja(), public.pode_ver_loja(text),
  public.pode_lancar_loja(text), public.saldo_ate(text, date), public.saldos_lojas(date),
  public.resumo_mensal(int) to authenticated;
grant execute on all functions in schema public to service_role;
