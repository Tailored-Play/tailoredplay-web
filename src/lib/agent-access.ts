import { createHash, timingSafeEqual } from "crypto";

const MIN_KEY_LENGTH = 32;
const digest = (value: string) => createHash("sha256").update(value).digest();

/** Null when the request carries the agents' key. Otherwise, the answer to give. */
export function refuseAgent(req: Request): Response | null {
  const key = process.env.GAME_LOADER_KEY ?? "";
  if (key.length < MIN_KEY_LENGTH) {
    return Response.json({ error: "Agent access is off on this site (GAME_LOADER_KEY)" }, { status: 503 });
  }
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  return timingSafeEqual(digest(given), digest(key))
    ? null
    : Response.json({ error: "The key is not valid" }, { status: 401 });
}
