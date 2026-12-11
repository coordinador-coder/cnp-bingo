-- Espejo del bingo para los móviles (Supabase, plan gratuito, proyecto «cnp-navidad»).
-- DOCUMENTACIÓN: es el esquema que ya está creado en el proyecto. No hace falta volver a ejecutarlo;
-- sirve para rehacerlo igual en otro proyecto (SQL Editor del panel de Supabase).
--
-- Qué se guarda: UNA sola fila (id = 'actual') con la vista pública de la partida (número, fase,
-- bolas y el anuncio en curso). Nunca nombres de ganadores, números de socio ni códigos de vale:
-- eso lo filtra vistaPublica() en js/espejo.js antes de enviar nada.

-- Fila que leen los móviles
create table public.bingo_espejo (
  id     text primary key,
  estado jsonb not null,
  latido timestamptz not null default now()
);

-- Usuarios de Supabase Auth que pueden publicar (el operador del club). Se dan de alta a mano:
--   insert into public.operadores (uid) values ('<uuid del usuario en Authentication > Users>');
create table public.operadores (
  uid uuid primary key references auth.users (id) on delete cascade
);

alter table public.bingo_espejo enable row level security;
alter table public.operadores   enable row level security;

-- Cualquiera (también sin sesión) puede leer el espejo: es público y de solo lectura.
create policy "lectura publica" on public.bingo_espejo
  for select to anon, authenticated
  using (true);

-- Solo los operadores pueden escribir (upsert = insert + update).
create policy "escritura operador insert" on public.bingo_espejo
  for insert to authenticated
  with check (exists (select 1 from public.operadores o where o.uid = (select auth.uid())));

create policy "escritura operador update" on public.bingo_espejo
  for update to authenticated
  using      (exists (select 1 from public.operadores o where o.uid = (select auth.uid())))
  with check (exists (select 1 from public.operadores o where o.uid = (select auth.uid())));

-- Cada usuario solo puede ver si él mismo es operador (necesario para la subconsulta de arriba).
create policy "ver propio" on public.operadores
  for select to authenticated
  using (uid = (select auth.uid()));

-- Sin políticas de delete: nadie borra por la API.

-- Realtime: los móviles reciben los cambios al momento (además consultan cada 15 s).
alter publication supabase_realtime add table public.bingo_espejo;
