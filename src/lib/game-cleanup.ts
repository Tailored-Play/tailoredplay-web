/**
 * Unity leaves two things behind when a game closes, and through either one the browser keeps the
 * whole game in memory: about 470 MB for every match, until the tab crashes.
 * 1. Its AudioContext, which it never closes.
 * 2. A loop in its framework file, rafUpdateLoop, that measures the screen's speed on every frame
 *    and never ends.
 * So the page remembers both while a game loads, and ends them once the game is gone.
 */
const contexts = new Set<AudioContext>();

interface Loop {
  isOver: boolean;
}
const loops = new Set<Loop>();
/** The loop whose step is running now, so its next step belongs to the same game. */
let running: Loop | null = null;
const others = new WeakSet<FrameRequestCallback>();

/** Unity still uses its sound for a moment while it quits. */
const CLOSE_AFTER_MS = 2000;

let isWatching = false;

const isSpeedLoop = (callback: FrameRequestCallback) => {
  if (others.has(callback)) return false;
  if (typeof callback === "function" && Function.prototype.toString.call(callback).includes("rafUpdateLoop(")) return true;
  others.add(callback);
  return false;
};

/** Call before a game loads. */
export function watchGame(): void {
  if (isWatching) return;
  isWatching = true;

  if (window.AudioContext) {
    window.AudioContext = class extends window.AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        contexts.add(this);
      }
    };
  }

  const request = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => {
    if (!isSpeedLoop(callback)) return request(callback);
    const loop = running ?? { isOver: false };
    if (loop.isOver) return 0;
    loops.add(loop);
    return request((time) => {
      if (loop.isOver) return;
      running = loop;
      try {
        callback(time);
      } finally {
        running = null;
      }
    });
  };
}

/** Call when a game leaves the page. */
export function releaseGame(): void {
  for (const loop of loops) loop.isOver = true;
  loops.clear();
  const old = [...contexts];
  contexts.clear();
  setTimeout(() => {
    for (const context of old) {
      context.onstatechange = null;
      if (context.state !== "closed") void context.close().catch(() => {});
    }
  }, CLOSE_AFTER_MS);
}
