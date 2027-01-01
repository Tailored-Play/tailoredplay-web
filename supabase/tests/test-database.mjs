import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

// A throwaway in-memory Postgres with every migration applied. Supabase's auth
// and realtime parts are minimal stand-ins, so also confirm on a real project.
// `olderSite` starts from the older site's first migration and runs that SQL
// before the update.
export async function createTestDatabase(userIds, { olderSite } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, is_anonymous boolean, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.role() returns text language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
    create schema realtime;
    create table realtime.messages (id bigint generated always as identity, topic text, payload jsonb);
    alter table realtime.messages enable row level security;
    grant usage on schema public, auth, realtime to anon, authenticated, service_role;
    grant all on realtime.messages to authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  `);
  const dir = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(dir).sort()) {
    const isOlderStart = olderSite !== undefined && file.startsWith("001_");
    const path = isOlderStart
      ? new URL("older-site-001.sql", import.meta.url)
      : new URL(file, dir);
    await db.exec(readFileSync(path, "utf8"));
    if (isOlderStart) await db.exec(olderSite);
  }
  for (const id of userIds) {
    await db.query(
      `insert into auth.users (id, is_anonymous, raw_user_meta_data) values ($1, true, '{"role":"admin"}')`,
      [id]
    );
  }

  const run = (setup, sql) =>
    db.transaction(async (tx) => {
      await tx.exec(setup);
      return (await tx.query(sql)).rows;
    });
  return {
    db,
    as: (userId, sql) =>
      run(
        `set local role authenticated;
         set local request.jwt.claim.sub = '${userId}';
         set local request.jwt.claim.role = 'authenticated';`,
        sql
      ),
    asServer: (sql) =>
      run(
        "set local role service_role; set local request.jwt.claim.role = 'service_role';",
        sql
      ),
    one: async (sql) => (await db.query(sql)).rows[0],
  };
}
