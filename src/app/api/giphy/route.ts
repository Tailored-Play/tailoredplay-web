import { NextRequest, NextResponse } from "next/server";

export interface GiphyItem {
  id: string;
  title: string;
  previewUrl: string;
  url: string;
  width: number;
  height: number;
}

interface GiphyApiImage {
  url?: string;
  width?: string;
  height?: string;
}

interface GiphyApiGif {
  id: string;
  title?: string;
  images?: {
    fixed_width_small?: GiphyApiImage;
    fixed_width?: GiphyApiImage;
    downsized_medium?: GiphyApiImage;
  };
}

const GIPHY_BASE = "https://api.giphy.com/v1/gifs";

/**
 * Proxies GIPHY trending & search requests using the server-side `GIPHY_API_KEY`.
 * Enforces PG rating (corporate-safe) and returns `{ enabled: false, items: [] }`
 * when no API key is configured.
 */
export async function GET(request: NextRequest) {
  const apiKey = process.env.GIPHY_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { enabled: false, items: [] satisfies GiphyItem[] },
      { headers: { "Cache-Control": "public, max-age=300" } }
    );
  }

  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") || "").trim().slice(0, 80);
  const lang = searchParams.get("lang") === "es" ? "es" : "en";
  const rawLimit = Number.parseInt(searchParams.get("limit") || "12", 10);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(18, Math.max(1, rawLimit))
    : 12;

  const endpoint = query ? `${GIPHY_BASE}/search` : `${GIPHY_BASE}/trending`;
  const params = new URLSearchParams({
    api_key: apiKey,
    limit: String(limit),
    rating: "pg",
    bundle: "messaging_non_clips",
    lang,
  });
  if (query) {
    params.set("q", query);
  }

  try {
    const res = await fetch(`${endpoint}?${params.toString()}`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return NextResponse.json(
        { enabled: true, items: [] satisfies GiphyItem[], error: "GIPHY unavailable" },
        { status: 502 }
      );
    }

    const body = (await res.json()) as { data?: GiphyApiGif[] };
    const items: GiphyItem[] = (body.data ?? [])
      .map((gif) => {
        const preview = gif.images?.fixed_width_small ?? gif.images?.fixed_width;
        const full = gif.images?.fixed_width ?? gif.images?.downsized_medium ?? preview;
        if (!preview?.url || !full?.url) return null;
        return {
          id: gif.id,
          title: (gif.title || "GIF").slice(0, 80),
          previewUrl: preview.url,
          url: full.url,
          width: Number.parseInt(full.width || "200", 10) || 200,
          height: Number.parseInt(full.height || "150", 10) || 150,
        };
      })
      .filter((item): item is GiphyItem => item !== null);

    return NextResponse.json(
      { enabled: true, items },
      { headers: { "Cache-Control": "public, max-age=60" } }
    );
  } catch {
    return NextResponse.json(
      { enabled: true, items: [] satisfies GiphyItem[], error: "GIPHY request failed" },
      { status: 502 }
    );
  }
}
