import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  isAllowedBuildFileName,
  isAllowedImageName,
  isValidGameSlug,
} from "@/lib/supabase/auth-guards";

/** Every version has its own address, so its files can stay cached for a year. */
const CACHE_CONTROL = "public, max-age=31536000, immutable";

/** A mistake in what was asked, with the answer to give. */
export class UploadError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export interface UploadTarget {
  mode: "r2_presigned" | "local_fallback";
  uploadUrl?: string;
  headers: { contentType: string; contentEncoding?: string; cacheControl: string; ifNoneMatch?: "*" };
  r2BaseUrl: string;
}

/** Browsers refuse a Unity build whose files say the wrong type or compression. */
export function fileHeaders(fileName: string): UploadTarget["headers"] {
  const lower = fileName.toLowerCase();
  const contentEncoding = lower.endsWith(".br") ? "br" : lower.endsWith(".gz") ? "gzip" : undefined;
  const name = lower.replace(/\.(br|gz)$/, "");
  const contentType = name.endsWith(".webp")
    ? "image/webp"
    : name.endsWith(".wasm")
      ? "application/wasm"
      : name.endsWith(".js")
        ? "application/javascript"
        : "application/octet-stream";
  return { contentType, ...(contentEncoding && { contentEncoding }), cacheControl: CACHE_CONTROL };
}

/** The address of a game's folder. */
export const gameFolder = (slug: string) => {
  const storage = process.env.R2_ACCOUNT_ID ? (process.env.NEXT_PUBLIC_R2_PUBLIC_URL ?? "") : "";
  return `${storage.replace(/\/$/, "")}/builds/${slug}`;
};

function checkNames(slug: unknown, version: unknown, fileName: unknown) {
  if (typeof slug !== "string" || !isValidGameSlug(slug)) {
    throw new UploadError("The game's address must have only small letters, numbers and hyphens");
  }
  if (typeof version !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(version)) {
    throw new UploadError("The version is not valid");
  }
  if (typeof fileName !== "string" || !(isAllowedBuildFileName(fileName) || isAllowedImageName(fileName))) {
    throw new UploadError("This kind of file is not allowed");
  }
  return { slug, version, fileName };
}

/** An address that accepts one file for an hour, or word that this site keeps files locally. */
export async function createUploadTarget(names: {
  slug: unknown;
  version: unknown;
  fileName: unknown;
  /** Then the address works once, so a file cannot change after an admin looked at it. */
  isOnce?: boolean;
}): Promise<UploadTarget> {
  const { slug, version, fileName } = checkNames(names.slug, names.version, names.fileName);
  const headers = { ...fileHeaders(fileName), ...(names.isOnce && { ifNoneMatch: "*" as const }) };
  const r2BaseUrl = `${gameFolder(slug)}/${version}`;
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    if (process.env.NODE_ENV === "production") {
      throw new UploadError("Cloudflare R2 storage is not configured", 503);
    }
    return { mode: "local_fallback", headers, r2BaseUrl };
  }

  const s3 = new S3Client({
    region: "auto",
    // Otherwise the checksum of an empty file is signed and uploads are refused
    requestChecksumCalculation: "WHEN_REQUIRED",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
  const command = new PutObjectCommand({
    Bucket: process.env.R2_BUCKET_NAME || "tailoredplay-builds",
    Key: `builds/${slug}/${version}/${fileName}`,
    ContentType: headers.contentType,
    ...(headers.contentEncoding && { ContentEncoding: headers.contentEncoding }),
    CacheControl: headers.cacheControl,
    ...(headers.ifNoneMatch && { IfNoneMatch: headers.ifNoneMatch }),
  });
  return {
    mode: "r2_presigned",
    uploadUrl: await getSignedUrl(s3, command, { expiresIn: 3600 }),
    headers,
    r2BaseUrl,
  };
}

/**
 * Keeps a file in public/builds, on a developer's machine only. A version's files are
 * never replaced. Without a version it replaces the build that the game page tries out.
 */
export async function saveLocalFile(form: FormData): Promise<{ r2BaseUrl: string }> {
  if (process.env.NODE_ENV === "production") {
    throw new UploadError("Files are only kept here on a developer's machine", 404);
  }
  const version = form.get("version");
  const names = checkNames(form.get("slug"), version ?? "none", form.get("fileName"));
  const file = form.get("file");
  if (!(file instanceof File)) throw new UploadError("The file is missing");

  const root = path.resolve(process.cwd(), "public", "builds");
  const folder = path.resolve(root, names.slug, version === null ? "" : names.version);
  if (!folder.startsWith(root + path.sep)) throw new UploadError("The folder is not valid");
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, names.fileName), Buffer.from(await file.arrayBuffer()), {
    flag: version === null ? "w" : "wx",
  });
  return { r2BaseUrl: `/builds/${names.slug}${version === null ? "" : `/${names.version}`}` };
}

/** Answers with what went wrong, without details of the server. */
export function uploadFailure(err: unknown) {
  if (err instanceof UploadError) return Response.json({ error: err.message }, { status: err.status });
  console.error("[upload]", err);
  return Response.json({ error: "The upload could not be prepared" }, { status: 500 });
}
