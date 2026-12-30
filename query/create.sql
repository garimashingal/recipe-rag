-- 1. Enable pgvector
create extension if not exists vector;

-- 2. Create the recipes table
-- Uses halfvec(3072) because gemini-embedding-001 outputs 3072 dimensions
-- and pgvector HNSW indexes support up to 4,000 dims on halfvec (vs 2,000 on vector).
create table if not exists recipes (
  id text primary key,
  source text not null,
  title text not null,
  content text not null,
  embedding halfvec(3072) not null,
  created_at timestamptz default now()
);

-- 3. Speed up re-upload replacements and vector similarity search
create index if not exists recipes_source_idx on recipes (source);
create index if not exists recipes_embedding_idx
  on recipes using hnsw (embedding halfvec_cosine_ops);

-- 4. Lock down direct public access (your Next.js server uses the service role key)
alter table recipes enable row level security;

-- 5. Create the cosine-similarity search RPC called by searchRecipes()
create or replace function match_recipes(
  query_embedding halfvec(3072),
  match_count int default 5
)
returns table (
  id text,
  source text,
  title text,
  content text,
  score float
)
language sql
stable
as $$
  select
    r.id,
    r.source,
    r.title,
    r.content,
    (1 - (r.embedding <=> query_embedding))::float as score
  from recipes r
  order by r.embedding <=> query_embedding asc
  limit match_count;
$$;
