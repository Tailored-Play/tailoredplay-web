/**
 * Helpers for party chat emojis and GIPHY GIF messages.
 * GIF messages are stored in `party_messages.content` as `[gif](https://media*.giphy.com/...)`
 * (optionally `[gif:alt text](url)`) so they require no breaking schema changes and stay
 * strictly allowlisted to GIPHY CDN hosts.
 */

export interface EmojiCategory {
  id: string;
  labelEn: string;
  labelEs: string;
  icon: string;
  emojis: string[];
}

export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: "reactions",
    labelEn: "Quick",
    labelEs: "Rápidos",
    icon: "🔥",
    emojis: [
      "😂", "🔥", "🎉", "👏", "❤️", "🙌", "😮", "🤯",
      "😭", "💀", "👀", "💯", "✨", "🫡", "🤝", "🚀",
    ],
  },
  {
    id: "faces",
    labelEn: "Faces",
    labelEs: "Caras",
    icon: "😄",
    emojis: [
      "😄", "😁", "😅", "🤣", "😊", "😉", "😎", "🥳",
      "🤩", "😏", "🤔", "😬", "😱", "😤", "😈", "🤡",
    ],
  },
  {
    id: "gaming",
    labelEn: "Games",
    labelEs: "Juegos",
    icon: "🎮",
    emojis: [
      "🎮", "🏆", "🥇", "🥈", "🥉", "🎲", "🃏", "🎯",
      "⚡", "💣", "🛡️", "⚔️", "👑", "💎", "🧠", "⏱️",
    ],
  },
  {
    id: "party",
    labelEn: "Party",
    labelEs: "Fiesta",
    icon: "🥳",
    emojis: [
      "🎊", "🎈", "🍕", "🍻", "🥂", "☕", "🍿", "🎵",
      "🪩", "🕺", "💃", "🌟", "🌈", "🫶", "👍", "👎",
    ],
  },
];

const ALLOWED_GIPHY_URL =
  /^https:\/\/(media\d*\.giphy\.com|i\.giphy\.com)\/[a-zA-Z0-9_/.%-]+$/;

const GIF_TOKEN = /^\[gif(?::([^\]]{0,80}))?\]\((https:\/\/[^)\s]+)\)$/;

/** Matches strings consisting solely of 1 to 3 emoji graphemes (plus spaces). */
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*\s*){1,3}$/u;

export type ParsedChatMessage =
  | { kind: "gif"; url: string; title: string }
  | { kind: "emoji"; text: string }
  | { kind: "text"; text: string };

export function isAllowedGiphyUrl(url: string): boolean {
  return ALLOWED_GIPHY_URL.test(url);
}

export function formatGifMessage(url: string, title = ""): string {
  const cleanTitle = title.replace(/[\[\]()\r\n]/g, "").trim().slice(0, 60);
  return cleanTitle ? `[gif:${cleanTitle}](${url})` : `[gif](${url})`;
}

export function parseChatMessage(content: string): ParsedChatMessage {
  const trimmed = content.trim();
  const match = GIF_TOKEN.exec(trimmed);
  if (match && isAllowedGiphyUrl(match[2])) {
    return {
      kind: "gif",
      title: match[1]?.trim() || "GIF",
      url: match[2],
    };
  }
  if (EMOJI_ONLY.test(trimmed)) {
    return { kind: "emoji", text: trimmed };
  }
  return { kind: "text", text: content };
}
