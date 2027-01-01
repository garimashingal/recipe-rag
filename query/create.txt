-- 1. Enable pgvector
create extension if not exists vector;

-- 2. Reset dev table so we can add user_id, book_id, and UUID primary keys
drop function if exists public.match_recipes(halfvec(3072), int);
drop table if exists public.recipes;
drop table if exists public.recipe_books;

-- 3. Parent table: one row per uploaded cookbook or recipe file
create table public.recipe_books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null,
  title text not null,
  chunk_count int not null default 0,
  created_at timestamptz default now(),
  unique (user_id, source)
);

-- 4. Child table: vector chunks linked to both the user and the book
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.recipe_books(id) on delete cascade,
  title text not null,
  content text not null,
  embedding halfvec(3072) not null,
  created_at timestamptz default now()
);

-- 5. Indexes for fast per-user listing, filtering, and vector search
create index recipe_books_user_idx on public.recipe_books (user_id);
create index recipes_user_book_idx on public.recipes (user_id, book_id);
create index recipes_embedding_idx
  on public.recipes using hnsw (embedding halfvec_cosine_ops);

-- 6. Lock down tables with Row Level Security (authenticated users only)
alter table public.recipe_books enable row level security;
alter table public.recipes enable row level security;

revoke all on public.recipe_books, public.recipes from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.recipe_books, public.recipes to authenticated;

create policy "Users manage own books" on public.recipe_books
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own recipe chunks" on public.recipes
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 7. Vector search scoped to the logged-in user + optional selected books
create or replace function public.match_recipes(
  query_embedding halfvec(3072),
  match_count int default 5,
  filter_book_ids uuid[] default null
)
returns table (
  id uuid,
  book_id uuid,
  title text,
  content text,
  score float
)
language sql
stable
as $$
  select
    r.id,
    r.book_id,
    r.title,
    r.content,
    (1 - (r.embedding <=> query_embedding))::float as score
  from public.recipes r
  where r.user_id = auth.uid()
    and (
      filter_book_ids is null
      or cardinality(filter_book_ids) = 0
      or r.book_id = any(filter_book_ids)
    )
  order by r.embedding <=> query_embedding asc
  limit match_count;
$$;

grant execute on function public.match_recipes(halfvec(3072), int, uuid[]) to authenticated;
