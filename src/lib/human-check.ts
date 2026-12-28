/**
 * Cloudflare Turnstile, which keeps bots away from guest sign-in and emailed codes.
 * Almost everyone passes without seeing it. Without a site key it is off.
 */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** For the parts that need nothing from the visitor */
const TIMEOUT_MS = 20_000;

interface Turnstile {
  render: (box: HTMLElement, options: Record<string, unknown>) => string | undefined;
  remove: (id: string) => void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let box: HTMLElement | null = null;
let onVisible: (isVisible: boolean) => void = () => {};

/** The place on the page where Cloudflare draws its box, and who to tell when it must be seen */
export function setHumanCheckBox(element: HTMLElement | null, tell: (isVisible: boolean) => void) {
  box = element;
  onVisible = tell;
}

let loading: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      script.remove();
      loading = null;
      reject(new Error("The bot check did not load"));
    };
    const timer = setTimeout(fail, TIMEOUT_MS);
    script.src = SCRIPT_URL;
    script.onload = () => {
      clearTimeout(timer);
      if (window.turnstile) resolve(window.turnstile);
      else fail();
    };
    script.onerror = () => {
      clearTimeout(timer);
      fail();
    };
    document.head.append(script);
  });
  return loading;
}

async function runCheck(): Promise<string> {
  const turnstile = await loadTurnstile();
  const parent = box;
  if (!parent) throw new Error("The bot check has no place on the page");
  const holder = document.createElement("div");
  parent.append(holder);

  let id: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      const fail = (reason: unknown) => reject(new Error(`The bot check failed: ${reason}`));
      timer = setTimeout(() => fail("no answer"), TIMEOUT_MS);
      id = turnstile.render(holder, {
        sitekey: SITE_KEY,
        appearance: "interaction-only",
        retry: "never",
        language: document.documentElement.lang || "auto",
        theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
        callback: resolve,
        "error-callback": (code: unknown) => {
          fail(code);
          return true;
        },
        "timeout-callback": () => fail("not completed"),
        "unsupported-callback": () => fail("unsupported browser"),
        "before-interactive-callback": () => {
          // From here the visitor sets the pace, and Cloudflare ends it if nothing happens
          clearTimeout(timer);
          onVisible(true);
        },
      });
    });
  } finally {
    clearTimeout(timer);
    onVisible(false);
    if (id) turnstile.remove(id);
    holder.remove();
  }
}

let last: Promise<unknown> = Promise.resolve();

/** A new proof for one request to Supabase. Each proof works only once. */
export function getHumanToken(): Promise<string | undefined> {
  if (!SITE_KEY) return Promise.resolve(undefined);
  const next = last.then(() => runCheck().catch(runCheck));
  last = next.catch(() => {});
  return next;
}
