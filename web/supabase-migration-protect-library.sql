-- =============================================================================
-- Protect the library (articles) from accidental mass deletes
-- =============================================================================
-- Context (2026-11-30): deleting 3 rows from the legacy table `public.users`
-- from the Table Editor cascaded (ON DELETE CASCADE) into `articles` and from
-- there into article_tags, reading_queue, comments, likes, article_shares:
-- the whole library was lost. Free plan = no backups to restore from.
--
-- `public.users` is a legacy table: the apps never read it (auth goes through
-- auth.users, profiles live in user_profiles). Yet `articles.user_id` still had
-- a mandatory FK to it, so after that delete every new article insert would
-- also fail with a foreign key violation.
--
-- This migration:
--   1. Drops every FK that points to the legacy `public.users` table, so it
--      can no longer cascade anything (and inserts no longer depend on it).
--   2. Adds a guard on `articles`: any single DELETE statement removing more
--      than 10 rows (including deletes caused by a cascade) is rejected and
--      rolled back. The apps only ever delete one article at a time.
--
-- Intentional bulk delete (from the SQL Editor), in one transaction:
--   begin;
--   set local superreader.allow_bulk_article_delete = 'on';
--   delete from public.articles where ...;
--   commit;
--
-- Idempotent: safe to run more than once.
-- =============================================================================

begin;

-- 1. No more cascades from the legacy public.users table ----------------------
alter table public.articles            drop constraint if exists articles_user_id_fkey;
alter table public.likes               drop constraint if exists likes_user_id_fkey;
alter table public.reading_log         drop constraint if exists reading_log_user_id_fkey;
alter table public.user_follows        drop constraint if exists user_follows_follower_id_fkey;
alter table public.user_follows        drop constraint if exists user_follows_following_id_fkey;
alter table public.tags                drop constraint if exists tags_created_by_fkey;
alter table public.search_queries      drop constraint if exists search_queries_user_id_fkey;
alter table public.activity_feed       drop constraint if exists activity_feed_actor_id_fkey;
alter table public.activity_aggregates drop constraint if exists activity_aggregates_actor_id_fkey;

-- 2. Guard against mass deletes on articles ------------------------------------
create or replace function public.guard_articles_bulk_delete()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  deleted_count integer;
  max_rows constant integer := 10;
begin
  select count(*) into deleted_count from old_rows;

  if deleted_count > max_rows
     and coalesce(current_setting('superreader.allow_bulk_article_delete', true), '') <> 'on' then
    raise exception
      'Blocked: this statement would delete % articles (max % at a time).', deleted_count, max_rows
      using hint = 'If intended, run it in a transaction after: set local superreader.allow_bulk_article_delete = ''on'';',
            errcode = 'P0001';
  end if;

  return null;
end;
$$;

drop trigger if exists articles_guard_bulk_delete on public.articles;
create trigger articles_guard_bulk_delete
  after delete on public.articles
  referencing old table as old_rows
  for each statement
  execute function public.guard_articles_bulk_delete();

commit;

-- Optional, later: the legacy table is now empty and referenced by nothing
-- except its own policies and one policy on activity_aggregates. It can be
-- dropped once that policy is rewritten, to remove the temptation entirely.
