// The live-channel half of test-supabase.mjs: Broadcast, Presence and database
// changes over a WebSocket. Joining asks the real access rules.
// POST /net {"lose":0.3} loses that share of broadcasts. {"cutMs":5000,"user":id}
// disconnects someone and refuses them for that long.
import { WebSocketServer } from "ws";

export function createRealtime({ claimsOf, canJoin }) {
  const wss = new WebSocketServer({ noServer: true });
  const joined = new Set();
  const net = { lose: 0, blocked: new Map() };
  const stats = { broadcasts: 0, bytes: 0 };
  let nextId = 1;

  const push = (member, event, payload) =>
    member.ws.send(JSON.stringify([null, null, member.topic, event, payload]));
  const others = (member) =>
    [...joined].filter((m) => m.topic === member.topic && m !== member);
  const metas = (members) =>
    Object.fromEntries(
      members.filter((m) => m.meta).map((m) => [m.key, { metas: [m.meta] }])
    );

  const leave = (member) => {
    if (!joined.delete(member) || !member.meta) return;
    others(member).forEach((m) =>
      push(m, "presence_diff", { joins: {}, leaves: metas([member]) })
    );
  };

  const decodeBroadcast = (data) => {
    const [, joinRef, ref, topic, event, meta] = data;
    const start = 7 + joinRef + ref;
    return {
      topic: data.toString("utf8", start, start + topic),
      event: data.toString("utf8", start + topic, start + topic + event),
      payload: JSON.parse(data.toString("utf8", start + topic + event + meta)),
    };
  };

  wss.on("connection", (ws) => {
    const mine = new Map();
    ws.on("close", () => mine.forEach(leave));
    ws.on("message", async (data, isBinary) => {
      if (isBinary) {
        const message = decodeBroadcast(data);
        const member = mine.get(message.topic);
        if (!member) return;
        stats.broadcasts++;
        stats.bytes += data.length;
        for (const m of others(member)) {
          if (Math.random() < net.lose) continue;
          push(m, "broadcast", { type: "broadcast", event: message.event, payload: message.payload });
        }
        return;
      }

      const [joinRef, ref, topic, event, payload] = JSON.parse(data.toString());
      const reply = (status, response = {}) =>
        ws.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status, response }]));

      if (event === "phx_join") {
        const user = claimsOf(payload.access_token);
        const isBlocked = (net.blocked.get(user.sub) ?? 0) > Date.now();
        if (isBlocked || !(await canJoin(user, topic.replace("realtime:", "")))) {
          return reply("error", { reason: "Unauthorized" });
        }
        const member = { ws, topic, user: user.sub, key: payload.config.presence?.key };
        member.changes = (payload.config.postgres_changes ?? []).map((c) => ({ ...c, id: nextId++ }));
        mine.set(topic, member);
        joined.add(member);
        reply("ok", { postgres_changes: member.changes });
        push(member, "presence_state", metas([...others(member)]));
      } else if (event === "presence" && payload.event === "track") {
        const member = mine.get(topic);
        if (!member) return reply("error");
        member.meta = { phx_ref: String(nextId++), ...payload.payload };
        reply("ok");
        [member, ...others(member)].forEach((m) =>
          push(m, "presence_diff", { joins: metas([member]), leaves: {} })
        );
      } else {
        if (event === "phx_leave" && mine.has(topic)) {
          leave(mine.get(topic));
          mine.delete(topic);
        }
        reply("ok");
      }
    });
  });

  return {
    upgrade: (req, socket, head) =>
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req)),
    tableChanged: (table, type) => {
      for (const m of joined) {
        const ids = m.changes
          .filter((c) => c.table === table && ["*", type].includes(c.event))
          .map((c) => c.id);
        if (!ids.length) continue;
        push(m, "postgres_changes", {
          ids,
          data: { schema: "public", table, type, commit_timestamp: new Date().toISOString(), columns: [], record: {}, old_record: {}, errors: null },
        });
      }
    },
    control: ({ lose, cutMs, user }) => {
      if (lose !== undefined) net.lose = lose;
      if (cutMs) {
        net.blocked.set(user, Date.now() + cutMs);
        [...joined].filter((m) => m.user === user).forEach((m) => m.ws.terminate());
      }
      return { ...stats, online: joined.size };
    },
  };
}
