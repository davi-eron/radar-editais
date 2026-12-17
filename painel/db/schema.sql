begin;

create table if not exists public.radar_membros (
  id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.radar_oportunidades (
  id text primary key default gen_random_uuid()::text,
  versao integer not null default 1 check (versao > 0),
  titulo text not null check (length(trim(titulo)) between 1 and 160),
  organizador text not null check (length(trim(organizador)) between 1 and 140),
  categoria text not null check (categoria in ('hackathon', 'edital', 'bolsa')),
  modalidade text not null check (modalidade in ('online', 'hibrido', 'presencial', 'indefinido')),
  idioma text not null check (idioma in ('Português', 'Inglês', 'A confirmar')),
  fase text not null check (fase in ('aberta', 'acompanhar', 'encerrada')),
  elegibilidade text not null check (elegibilidade in ('confirmada', 'pendente', 'incompativel')),
  viagem text not null check (viagem in ('dispensada', 'custeada', 'a_confirmar', 'sem_custeio')),
  premio_tipo text not null check (premio_tipo in ('dinheiro', 'equipamento', 'fomento', 'bolsa', 'misto', 'incerto')),
  premio text not null check (length(trim(premio)) between 1 and 180),
  evidencia text not null check (evidencia in ('regulamento', 'anuncio', 'divergente')),
  aderencia smallint not null check (aderencia between 1 and 5),
  solo boolean not null default false,
  equipe boolean not null default false,
  inscricao_inicio date,
  inscricao_fim date,
  inscricao_fim_em timestamptz,
  entrega_fim date,
  verificada_em date not null,
  fonte text not null check (fonte ~ '^https://'),
  resumo text not null check (length(resumo) <= 700),
  regra text not null check (length(regra) <= 700),
  check (inscricao_fim_em is null or (inscricao_fim is not null and (inscricao_fim_em at time zone 'America/Fortaleza')::date = inscricao_fim)),
  check (inscricao_inicio is null or inscricao_fim is null or inscricao_inicio <= inscricao_fim)
);

create table if not exists public.radar_acompanhamento (
  id uuid primary key default gen_random_uuid(),
  oportunidade_id text not null references public.radar_oportunidades(id) on delete cascade,
  membro_id uuid references auth.users(id) on delete cascade,
  situacao text not null check (situacao in ('avaliar', 'preparar', 'inscrito', 'enviado', 'resultado', 'descartado')),
  responsavel text not null default '' check (length(responsavel) <= 80),
  notas text not null default '' check (length(notas) <= 2000),
  unique nulls not distinct (oportunidade_id, membro_id)
);

alter table public.radar_membros enable row level security;
alter table public.radar_oportunidades enable row level security;
alter table public.radar_acompanhamento enable row level security;

revoke all on public.radar_membros, public.radar_oportunidades, public.radar_acompanhamento from public, anon, authenticated;
grant select on public.radar_membros to authenticated;
grant select, insert, update on public.radar_oportunidades, public.radar_acompanhamento to authenticated;

create or replace function public.radar_e_membro()
returns boolean language sql stable security invoker set search_path = ''
as $$ select exists(select 1 from public.radar_membros where id = (select auth.uid())); $$;
revoke all on function public.radar_e_membro() from public, anon, authenticated;
grant execute on function public.radar_e_membro() to authenticated;

drop policy if exists radar_membros_identidade on public.radar_membros;
create policy radar_membros_identidade on public.radar_membros for select to authenticated using (id = (select auth.uid()));

drop policy if exists radar_oportunidades_acesso on public.radar_oportunidades;
create policy radar_oportunidades_acesso on public.radar_oportunidades for all to authenticated
  using ((select public.radar_e_membro()))
  with check ((select public.radar_e_membro()));

drop policy if exists radar_acompanhamento_acesso on public.radar_acompanhamento;
create policy radar_acompanhamento_acesso on public.radar_acompanhamento for all to authenticated
  using ((select public.radar_e_membro()) and (membro_id is null or membro_id = (select auth.uid())))
  with check ((select public.radar_e_membro()) and (membro_id is null or membro_id = (select auth.uid())));

commit;
