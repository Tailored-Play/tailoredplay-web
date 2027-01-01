// Stand-in Supabase for browser checks: the real migrations and access rules on a
// throwaway Postgres, with just enough auth and REST. Every email code is 123456.
// POST /google sets who Google says is there: {"email": "...", "on": true, "cancel": false}.
// Usage, from web/: node .claude/skills/web-launch-checks/scripts/test-supabase.mjs [port]
// Listens on this computer only: /sql runs any statement without checks.
import http from "node:http";
import crypto from "node:crypto";
import { createTestDatabase } from "../../../../supabase/tests/test-database.mjs";
import { createRealtime } from "./test-realtime.mjs";

const PORT = Number(process.argv[2] ?? 3056);
const { db } = await createTestDatabase([]);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const users = new Map();
const codes = new Map();
const google = { email: "google@example.com", on: true, cancel: false };
const googleTrips = new Map();
const id = (name) => `"${String(name).replace(/[^a-z0-9_]/gi, "")}"`;

const publicUser = (u) => ({
  id: u.id,
  email: u.email ?? "",
  is_anonymous: u.is_anonymous,
  aud: "authenticated",
  role: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: u.created_at,
});

const session = (u) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({
    sub: u.id,
    exp,
    role: "authenticated",
    is_anonymous: u.is_anonymous,
  });
  return {
    access_token: `${head}.${body}.c2ln`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    refresh_token: u.id,
    user: publicUser(u),
  };
};

const claimsOf = (token) => {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  } catch {
    return {};
  }
};
const claims = (req) => claimsOf(req.headers.authorization);

const query = (req, sql, params = []) =>
  db.transaction(async (tx) => {
    const c = claims(req);
    const isServer = (req.headers.authorization ?? "").endsWith("service-key");
    const role = isServer ? "service_role" : c.sub ? "authenticated" : "anon";
    const sub = String(c.sub ?? "").replace(/[^a-f0-9-]/g, "");
    await tx.exec(
      `set local role ${role};
       set local request.jwt.claim.role = '${role}';
       set local request.jwt.claim.sub = '${sub}';`
    );
    return (await tx.query(sql, params)).rows;
  });

// Joining a channel is allowed when the real rule lets this person write to it
const realtime = createRealtime({
  claimsOf,
  canJoin: async (user, topic) => {
    try {
      await query(
        { headers: { authorization: `.${b64(user)}.` } },
        "insert into realtime.messages (topic) values ($1)",
        [topic]
      );
      return true;
    } catch {
      return false;
    }
  },
});
const RPC_TABLES = {
  join_party_by_invite_code: "party_members",
  submit_party_score: "scores",
};

// The bot check. POST /captcha {"on":true} makes sign-in need a token that was not used before.
const captcha = { on: false, used: new Set(), log: [] };

async function auth(req, url, body) {
  const path = url.pathname.replace("/auth/v1", "");
  const me = users.get(claims(req).sub);
  const byEmail = (email) => [...users.values()].find((u) => u.email === email);

  // The same calls that Supabase protects. Changing the email (PUT /user) is not one of them.
  if (captcha.on && ["/signup", "/otp"].includes(path)) {
    const token = body?.gotrue_meta_security?.captcha_token;
    captcha.log.push({ path, token });
    if (!token || captcha.used.has(token)) {
      return [400, { error_code: "captcha_failed", msg: "captcha protection: request disallowed" }];
    }
    captcha.used.add(token);
  }

  if (path === "/signup") {
    const u = {
      id: crypto.randomUUID(),
      is_anonymous: true,
      created_at: new Date().toISOString(),
    };
    users.set(u.id, u);
    await db.query(
      "insert into auth.users (id, is_anonymous) values ($1, true)",
      [u.id]
    );
    return [200, session(u)];
  }
  if (path === "/settings") return [200, { external: { google: google.on } }];
  if (path === "/user/identities/authorize" || path === "/authorize") {
    // The real list of return addresses is exact, so this one is too
    const back = url.searchParams.get("redirect_to") ?? "";
    if (!/^http:\/\/localhost:\d+\/auth\/callback$/.test(back)) {
      return [400, { error_code: "validation_failed", msg: "redirect not allowed" }];
    }
    const isLink = path !== "/authorize";
    if (isLink && !me) return [401, { error_code: "bad_jwt", msg: "no user" }];
    const trip = crypto.randomUUID();
    googleTrips.set(trip, {
      back,
      link: isLink ? me : null,
      challenge: url.searchParams.get("code_challenge"),
    });
    const there = `http://localhost:${PORT}/auth/v1/fake-google?trip=${trip}`;
    return isLink ? [200, { url: there }] : [302, there];
  }
  if (path === "/fake-google") {
    const trip = googleTrips.get(url.searchParams.get("trip"));
    const fail = (error, code) => {
      const query = new URLSearchParams({ error, ...(code && { error_code: code }), error_description: "refused" });
      return [302, `${trip.back}?${query}#${query}`];
    };
    if (google.cancel) return fail("access_denied");
    const known = [...users.values()].find((u) => u.google === google.email);
    const same = byEmail(google.email);
    if (trip.link && known) return fail("invalid_request", "identity_already_exists");
    if (trip.link && same) return fail("invalid_request", "email_exists");
    const u = trip.link ?? known ?? same;
    if (!u) return fail("server_error", "unexpected_failure");
    Object.assign(u, { email: google.email, google: google.email, is_anonymous: false });
    await db.query(
      "update auth.users set email = $1, email_confirmed_at = now(), is_anonymous = false where id = $2",
      [u.email, u.id]
    );
    trip.user = u;
    const code = crypto.randomUUID();
    googleTrips.set(code, trip);
    return [302, `${trip.back}?code=${code}`];
  }
  if (path === "/token" && url.searchParams.get("grant_type") === "pkce") {
    const trip = googleTrips.get(body.auth_code);
    googleTrips.delete(body.auth_code);
    const sent = crypto.createHash("sha256").update(body.code_verifier ?? "").digest("base64url");
    return trip?.challenge === sent
      ? [200, session(trip.user)]
      : [400, { error_code: "bad_code_verifier", msg: "code challenge does not match" }];
  }
  if (path === "/token") return [200, session(users.get(body.refresh_token))];
  if (path === "/logout") return [204];
  if (path === "/user" && !me) {
    return [401, { error_code: "bad_jwt", msg: "no user" }];
  }
  if (path === "/user" && req.method === "GET") return [200, publicUser(me)];
  if (path === "/user") {
    if (byEmail(body.email)) {
      return [422, { error_code: "email_exists", msg: "exists" }];
    }
    codes.set(body.email, me.id);
    return [200, publicUser(me)];
  }
  if (path === "/otp") {
    codes.set(body.email, byEmail(body.email)?.id);
    return [200, {}];
  }
  if (path === "/verify") {
    const u = users.get(codes.get(body.email));
    if (!u || body.token !== "123456") {
      return [
        403,
        { error_code: "otp_expired", msg: "Token has expired or is invalid" },
      ];
    }
    Object.assign(u, { email: body.email, is_anonymous: false });
    await db.query(
      "update auth.users set email = $1, email_confirmed_at = now(), is_anonymous = false where id = $2",
      [u.email, u.id]
    );
    return [200, session(u)];
  }
  return [404, {}];
}

async function rest(req, url, body) {
  const table = url.pathname.split("/").pop();
  if (url.pathname.includes("/rpc/")) {
    const args = Object.entries(body ?? {});
    const list = args.map(([k], i) => `${id(k)} => $${i + 1}`).join(", ");
    const rows = await query(
      req,
      `select to_jsonb(r) r from ${id(table)}(${list}) r`,
      args.map(([, v]) => v)
    );
    return ["admin_find_people", "admin_list_game_access", "admin_list_orders"].includes(table)
      ? rows.map((x) => x.r)
      : (rows[0]?.r ?? null);
  }

  const params = [];
  const where = [...url.searchParams]
    .filter(([k, v]) => /^(eq|neq|in)\./.test(v) && !k.includes("."))
    .map(([k, v]) => {
      if (v.startsWith("in.")) {
        params.push(v.slice(4, -1).split(","));
        return `${id(k)}::text = any ($${params.length}::text[])`;
      }
      params.push(v.slice(v.indexOf(".") + 1));
      return `${id(k)}::text ${v.startsWith("eq") ? "=" : "<>"} $${params.length}`;
    });
  const filter = where.length ? ` where ${where.join(" and ")}` : "";
  const prefer = req.headers.prefer ?? "";
  const returning = prefer.includes("representation") ? " returning *" : "";

  if (req.method === "GET") {
    const select = url.searchParams.get("select") ?? "";
    const uses = select.includes("pass_orders(count)")
      ? ` || jsonb_build_object('pass_orders', jsonb_build_array(jsonb_build_object('count',
          (select count(*) from pass_orders o where o.promo_code_id = t.id and o.status <> 'pending'))))`
      : "";
    const profile = /profile:profiles(!\w+)?\(/.test(select)
      ? ` || jsonb_build_object('profile', (select to_jsonb(p) from profiles p where p.id = t.user_id))`
      : "";
    const tags = select.includes("game_tag_links(game_tags(slug))")
      ? ` || jsonb_build_object('game_tag_links', coalesce((select jsonb_agg(jsonb_build_object('game_tags', jsonb_build_object('slug', g.slug)))
          from game_tag_links l join game_tags g on g.id = l.tag_id where l.game_id = t.id), '[]'))`
      : "";
    const rows = await query(
      req,
      `select to_jsonb(t)${uses}${profile}${tags} r from ${id(table)} t${filter}`,
      params
    );
    return rows.map((x) => x.r);
  }
  if (req.method === "DELETE") {
    return query(req, `delete from ${id(table)}${filter}`, params);
  }
  if (req.method === "PATCH") {
    const set = Object.keys(body).map((k) => {
      params.push(body[k]);
      return `${id(k)} = $${params.length}`;
    });
    return query(
      req,
      `update ${id(table)} set ${set.join(", ")}${filter}${returning}`,
      params
    );
  }

  const keyOf = { user_discounts: "user_id", party_members: "party_id,user_id" };
  const conflict = url.searchParams.get("on_conflict") ?? keyOf[table] ?? "id";
  const out = [];
  for (const row of [].concat(body)) {
    const keys = Object.keys(row);
    const merge = prefer.includes("merge-duplicates")
      ? ` on conflict (${conflict.split(",").map(id)}) do update set ${keys.map((k) => `${id(k)} = excluded.${id(k)}`)}`
      : "";
    const values = keys.map((_, i) => `$${i + 1}`);
    out.push(
      ...(await query(
        req,
        `insert into ${id(table)} (${keys.map(id)}) values (${values})${merge}${returning}`,
        keys.map((k) => row[k])
      ))
    );
  }
  return out;
}

http
  .createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", async () => {
      const url = new URL(req.url, "http://localhost");
      const send = (status, data) => {
        if (status === 302) return res.writeHead(302, { location: data }).end();
        res.writeHead(status, {
          "access-control-allow-origin": "*",
          "access-control-allow-headers":
            req.headers["access-control-request-headers"] ?? "*",
          "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE",
          "content-type": "application/json",
        });
        res.end(data === undefined ? "" : JSON.stringify(data));
      };
      if (req.method === "OPTIONS") return send(200, {});
      try {
        const body = raw ? JSON.parse(raw) : undefined;
        if (url.pathname === "/sql") {
          return send(200, (await db.query(body.sql)).rows);
        }
        if (url.pathname === "/google") return send(200, Object.assign(google, body));
        if (url.pathname === "/captcha") {
          Object.assign(captcha, body, { log: [] });
          return send(200, {});
        }
        if (url.pathname === "/captcha-log") return send(200, captcha.log);
        if (url.pathname === "/net") return send(200, realtime.control(body));
        if (url.pathname.startsWith("/auth")) {
          return send(...(await auth(req, url, body)));
        }
        if (!url.pathname.startsWith("/rest")) return send(404, {});
        const data = await rest(req, url, body);
        const target = url.pathname.split("/").pop();
        if (req.method !== "GET") {
          const type = { POST: "INSERT", PATCH: "UPDATE", DELETE: "DELETE" }[req.method];
          realtime.tableChanged(RPC_TABLES[target] ?? target, type);
        }
        if (!(req.headers.accept ?? "").includes("pgrst.object")) {
          return send(200, data);
        }
        return data[0]
          ? send(200, data[0])
          : send(406, { code: "PGRST116", message: "0 rows" });
      } catch (e) {
        return send(400, { code: e.code ?? "XX000", message: e.message });
      }
    });
  })
  .on("upgrade", realtime.upgrade)
  .listen(PORT, "127.0.0.1", () => console.log(`test Supabase on ${PORT}`));
