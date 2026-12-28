-- =============================================================================
-- TailoredPlay — Bring a database made by the older site in line
-- Migration: 004_update_older_database.sql
-- The older site's 001 differs a little from this one. On a new database this
-- changes nothing. No rows are deleted.
-- =============================================================================

-- 002 replaced this rule under another name, so the old copy stayed next to it.
drop policy if exists "Users can update own profile with check on role" on public.profiles;

-- The older JavaScript games live at /games/, which this site does not serve.
-- They stay in the catalog as drafts.
update public.games set is_published = false where r2_base_url like '/games/%';

-- Avatars are drawn in the browser now, so names no longer go to this service.
update public.profiles set avatar_url = '' where avatar_url like 'https://api.dicebear.com/%';
