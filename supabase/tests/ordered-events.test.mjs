import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { OrderedEvents } from "../../src/lib/realtime/ordered-events.ts";

/** Players on one channel. `rule` decides what happens to each packet. */
function createParty(rule = () => "ok") {
  const players = [];
  const join = async () => {
    const player = { got: [], online: true, packets: 0 };
    player.events = new OrderedEvents({
      deliver: (p) => player.got.push(p),
      replaceKey: (p) => (p.snapshot ? "snapshot" : null),
      send: (packet) => {
        player.packets++;
        const copy = JSON.stringify(packet);
        for (const other of players) {
          if (other === player) continue;
          const fate = rule(packet, player, other);
          if (fate === "lost") continue;
          const arrive = () => player.online && other.online && other.events.receive(JSON.parse(copy));
          setTimeout(arrive, fate === "late" ? 40 : 1);
          if (fate === "twice") setTimeout(arrive, 5);
        }
      },
    });
    players.push(player);
    player.events.connected();
    await wait(80);
    return player;
  };
  const drop = (p) => { p.online = false; p.events.disconnected(); };
  const back = (p) => { p.online = true; p.events.connected(); };
  const stop = () => players.forEach((p) => p.events.stop());
  return { join, drop, back, stop };
}
const numbers = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ n: from + i }));

test("moves arrive once and in order over a bad connection", async () => {
  let i = 0;
  const party = createParty((packet) => packet.kind === "events" ? ["ok", "lost", "late", "twice", "ok"][i++ % 5] : "ok");
  const [host, guest] = [await party.join(), await party.join()];
  for (const m of numbers(60)) { host.events.publish(m); if (m.n % 7 === 0) await wait(3); }
  await wait(3000);
  assert.deepEqual(guest.got, numbers(60));
  party.stop();
});

test("a lost last move is noticed", async () => {
  let lose = true;
  const party = createParty((p) => (p.kind === "events" && lose ? ((lose = false), "lost") : "ok"));
  const [host, guest] = [await party.join(), await party.join()];
  host.events.publish({ n: 0 });
  await wait(1300);
  assert.deepEqual(guest.got, numbers(1));
  party.stop();
});

test("a lost first move is noticed", async () => {
  const party = createParty((p) => (p.kind === "events" && p.items.length === 1 && p.seq === 0 && lose-- > 0 ? "lost" : "ok"));
  let lose = 1;
  const [host, guest] = [await party.join(), await party.join()];
  numbers(2).forEach((m) => host.events.publish(m));
  await wait(100);
  assert.deepEqual(guest.got, numbers(2));
  party.stop();
});

test("a guest who drops out gets what they missed, with only the newest snapshot", async () => {
  const party = createParty();
  const [host, guest] = [await party.join(), await party.join()];
  host.events.publish({ n: 0 });
  await wait(80);
  party.drop(guest);
  for (const m of numbers(3, 1)) { host.events.publish(m); host.events.publish({ snapshot: m.n }); }
  guest.events.publish({ from: "guest" });
  await wait(80);
  party.back(guest);
  await wait(400);
  assert.deepEqual(guest.got, [...numbers(4), { snapshot: 3 }]);
  assert.deepEqual(host.got, [{ from: "guest" }], "moves made while offline are sent later");
  party.stop();
});

test("a guest who drops out while waiting for a lost move still gets it", async () => {
  let lose = true;
  const party = createParty((p) => (p.kind === "events" && lose ? "lost" : "ok"));
  const [host, guest] = [await party.join(), await party.join()];
  host.events.publish({ n: 0 });
  await wait(1300); // the guest knows it misses a move and is asking
  party.drop(guest);
  await wait(1500); // its next try happens while offline
  lose = false;
  party.back(guest);
  await wait(400);
  assert.deepEqual(guest.got, numbers(1));
  party.stop();
});

test("a new player starts from now, not from old moves", async () => {
  const party = createParty();
  const host = await party.join();
  numbers(5).forEach((m) => host.events.publish(m));
  await wait(20);
  const late = await party.join();
  await wait(50);
  assert.deepEqual(late.got, []);
  host.events.publish({ n: 5 });
  await wait(50);
  assert.deepEqual(late.got, [{ n: 5 }]);
  party.stop();
});

test("a sender that vanishes does not block the game", async () => {
  const party = createParty((p) => (p.kind === "events" && p.items[0].n === 1 ? "lost" : "ok"));
  const [host, guest] = [await party.join(), await party.join()];
  numbers(3).forEach((m) => host.events.publish(m));
  await wait(20);
  party.drop(host);
  await wait(5000);
  assert.deepEqual(guest.got, [{ n: 0 }, { n: 2 }]);
  party.stop();
});

test("a very long absence continues from the oldest kept move", async () => {
  const party = createParty();
  const [host, guest] = [await party.join(), await party.join()];
  party.drop(guest);
  numbers(1000).forEach((m) => host.events.publish(m));
  await wait(50);
  party.back(guest);
  await wait(600);
  assert.equal(guest.got.length, 600);
  assert.equal(guest.got.at(-1).n, 999);
  party.stop();
});

test("a quiet party sends nothing", async () => {
  const party = createParty();
  const [host, guest] = [await party.join(), await party.join()];
  host.events.publish({ n: 0 });
  await wait(4300);
  const before = host.packets + guest.packets;
  await wait(1500);
  assert.equal(host.packets + guest.packets, before);
  party.stop();
});
