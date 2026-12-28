/**
 * Supabase Broadcast can lose or reorder messages, and drops everything while a
 * player is offline. Games need every move once and in order. So each sender
 * numbers its messages and keeps recent ones, and a receiver that notices a gap
 * asks for the missing part.
 */

/** `null` stands for a message that a newer one replaced. */
type Item = unknown;

export type EventPacket =
  | {
      kind: "events";
      sender: string;
      /** How long the sender has existed. Clocks may differ, durations do not. */
      ageMs: number;
      seq: number;
      items: Item[];
      /** Older messages are gone for good, so continue from here. */
      isOldest?: boolean;
    }
  /** "My next number is `seq`": reveals a loss at the end. */
  | { kind: "tip"; sender: string; ageMs: number; seq: number }
  | { kind: "ask"; to: string; seq: number }
  /** Sent after joining: everyone answers with a tip. */
  | { kind: "hello" };

interface Options {
  send: (packet: EventPacket) => void;
  deliver: (payload: unknown) => void;
  /** Messages with the same key replace each other, such as full snapshots. */
  replaceKey?: (payload: unknown) => string | null;
}

interface Source {
  next: number;
  /** The number after the newest message known to exist. */
  end: number;
  held: Map<number, Item>;
  tries: number;
  timer?: ReturnType<typeof setTimeout>;
}

const KEPT_MESSAGES = 600;
const ITEMS_PER_PACKET = 40;
const RETRY_MS = 700;
const MAX_TRIES = 6;
const TIP_DELAYS_MS = [1000, 4000];

export class OrderedEvents {
  private readonly options: Options;
  private readonly id = crypto.randomUUID();
  private readonly startedAt = performance.now();
  private readonly sources = new Map<string, Source>();
  private sent: Item[] = [];
  private firstKept = 0;
  private isConnected = false;
  private tipTimers: Array<ReturnType<typeof setTimeout>> = [];

  constructor(options: Options) {
    this.options = options;
  }

  publish(payload: unknown): void {
    this.sent.push(payload);
    const seq = this.nextSeq - 1;
    if (this.sent.length > KEPT_MESSAGES) {
      this.sent.shift();
      this.firstKept++;
    }
    if (!this.isConnected) return;

    this.options.send({
      kind: "events",
      sender: this.id,
      ageMs: this.ageMs,
      seq,
      items: [payload],
    });
    this.tipTimers.forEach(clearTimeout);
    this.tipTimers = TIP_DELAYS_MS.map((ms) =>
      setTimeout(() => this.sendTip(), ms)
    );
  }

  /** Call on every join and rejoin. */
  connected(): void {
    this.isConnected = true;
    this.options.send({ kind: "hello" });
    this.sendTip();
  }

  /** Until the next connected(), messages are kept and not sent. */
  disconnected(): void {
    this.isConnected = false;
  }

  stop(): void {
    this.isConnected = false;
    this.tipTimers.forEach(clearTimeout);
    this.sources.forEach((source) => clearTimeout(source.timer));
    this.sources.clear();
  }

  receive(packet: EventPacket): void {
    switch (packet.kind) {
      case "hello":
        this.sendTip();
        return;
      case "ask":
        if (packet.to === this.id) this.resend(packet.seq);
        return;
      case "tip": {
        const source = this.getSource(packet.sender, packet.ageMs, packet.seq);
        source.end = Math.max(source.end, packet.seq);
        source.tries = 0;
        this.advance(packet.sender, source);
        return;
      }
      case "events": {
        const source = this.getSource(packet.sender, packet.ageMs, packet.seq);
        packet.items.forEach((item, i) => {
          const seq = packet.seq + i;
          if (seq >= source.next) source.held.set(seq, item);
        });
        source.end = Math.max(source.end, packet.seq + packet.items.length);
        if (packet.isOldest && packet.seq > source.next) {
          this.skipTo(source, packet.seq);
        }
        this.advance(packet.sender, source);
      }
    }
  }

  private get ageMs(): number {
    return Math.round(performance.now() - this.startedAt);
  }

  private get nextSeq(): number {
    return this.firstKept + this.sent.length;
  }

  private sendTip(): void {
    // Also at zero, so that others notice if they miss the very first message
    if (!this.isConnected) return;
    this.options.send({
      kind: "tip",
      sender: this.id,
      ageMs: this.ageMs,
      seq: this.nextSeq,
    });
  }

  private getSource(sender: string, ageMs: number, seq: number): Source {
    let source = this.sources.get(sender);
    if (!source) {
      // Someone who was here first needs everything from a newer sender. A
      // newcomer starts from now, and the game sends it the current state.
      const next = this.ageMs > ageMs ? 0 : seq;
      source = { next, end: next, held: new Map(), tries: 0 };
      this.sources.set(sender, source);
    }
    return source;
  }

  private skipTo(source: Source, seq: number): void {
    source.next = seq;
    for (const key of source.held.keys()) {
      if (key < seq) source.held.delete(key);
    }
  }

  private advance(sender: string, source: Source): void {
    const before = source.next;
    while (source.held.has(source.next)) {
      const item = source.held.get(source.next);
      source.held.delete(source.next);
      source.next++;
      if (item !== null) this.options.deliver(item);
    }
    if (source.next > before) source.tries = 0;

    if (source.next >= source.end) {
      clearTimeout(source.timer);
      source.timer = undefined;
    } else if (source.timer === undefined) {
      this.askForMissing(sender, source);
    }
  }

  private askForMissing(sender: string, source: Source): void {
    clearTimeout(source.timer);
    source.timer = undefined;
    if (source.tries >= MAX_TRIES) {
      // The sender is gone or cannot answer. Go on with what did arrive.
      source.tries = 0;
      if (source.held.size > 0) {
        this.skipTo(source, Math.min(...source.held.keys()));
        this.advance(sender, source);
      }
      return;
    }
    // While offline, wait: connected() makes everyone send a tip
    if (!this.isConnected) return;
    source.tries++;
    this.options.send({ kind: "ask", to: sender, seq: source.next });
    source.timer = setTimeout(
      () => this.askForMissing(sender, source),
      RETRY_MS
    );
  }

  private resend(seq: number): void {
    if (!this.isConnected) return;
    const start = Math.max(seq, this.firstKept);
    const newest = new Map<string, number>();
    const items = this.sent.slice(start - this.firstKept);
    items.forEach((item, i) => {
      const key = this.options.replaceKey?.(item);
      if (key) newest.set(key, i);
    });
    const useful = items.map((item, i) => {
      const key = this.options.replaceKey?.(item);
      return key && newest.get(key) !== i ? null : item;
    });

    for (let i = 0; i < useful.length; i += ITEMS_PER_PACKET) {
      this.options.send({
        kind: "events",
        sender: this.id,
        ageMs: this.ageMs,
        seq: start + i,
        items: useful.slice(i, i + ITEMS_PER_PACKET),
        isOldest: i === 0 && start > seq,
      });
    }
  }
}
