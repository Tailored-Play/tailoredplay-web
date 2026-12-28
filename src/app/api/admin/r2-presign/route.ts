import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  isAllowedBuildFileName,
  isAllowedImageName,
  isValidGameSlug,
  requireAdminUser,
} from "@/lib/supabase/auth-guards";

const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

/**
 * Resolves mandatory Cloudflare R2 Content-Type and Content-Encoding headers
 * for Unity WebGL Brotli (.br), Gzip (.gz), and uncompressed build artifacts.
 */
export function resolveWebGLFileHeaders(fileName: string): {
  contentType: string;
  contentEncoding?: string;
  cacheControl: string;
} {
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".wasm.br")) {
    return {
      contentType: "application/wasm",
      contentEncoding: "br",
      cacheControl: IMMUTABLE_CACHE_CONTROL,
    };
  }
  if (lower.endsWith(".js.br")) {
    return {
      contentType: "application/javascript",
      contentEncoding: "br",
      cacheControl: IMMUTABLE_CACHE_CONTROL,
    };
  }
  if (lower.endsWith(".data.br")) {
    return {
      contentType: "application/octet-stream",
      contentEncoding: "br",
      cacheControl: IMMUTABLE_CACHE_CONTROL,
    };
  }
  if (lower.endsWith(".wasm.gz")) {
    return {
      contentType: "application/wasm",
      contentEncoding: "gzip",
      cacheControl: IMMUTABLE_CACHE_CONTROL,
    };
  }
  if (lower.endsWith(".js.gz")) {
    return {
      contentType: "application/javascript",
      contentEncoding: "gzip",
      cacheControl: IMMUTABLE_CACHE_CONTROL,
    };
  }
  if (lower.endsWith(".data.gz")) {
    return {
      contentType: "application/octet-stream",
      contentEncoding: "gzip",
      cacheControl: IMMUTABLE_CACHE_CONTROL,
    };
  }
  if (lower.endsWith(".webp")) {
    return { contentType: "image/webp", cacheControl: IMMUTABLE_CACHE_CONTROL };
  }
  if (lower.endsWith(".wasm")) {
    return {
      contentType: "application/wasm",
      cacheControl: IMMUTABLE_CACHE_CONTROL,
    };
  }
  if (lower.endsWith(".js")) {
    return {
      contentType: "application/javascript",
      cacheControl: IMMUTABLE_CACHE_CONTROL,
    };
  }
  return {
    contentType: "application/octet-stream",
    cacheControl: IMMUTABLE_CACHE_CONTROL,
  };
}

export async function POST(req: NextRequest) {
  const guard = await requireAdminUser();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const body = await req.json();
    const { slug: rawSlug, fileName: rawFileName, version: rawVersion } = body as {
      slug?: string;
      fileName?: string;
      version?: string;
    };

    if (!rawSlug || !rawFileName) {
      return NextResponse.json(
        { error: "Missing slug or fileName" },
        { status: 400 }
      );
    }

    const slug = rawSlug.trim().toLowerCase();
    const fileName = rawFileName.trim();
    const version = rawVersion?.trim();

    if (!isValidGameSlug(slug)) {
      return NextResponse.json(
        { error: "Invalid slug (must match ^[a-z0-9-]+$)" },
        { status: 400 }
      );
    }

    if (!isAllowedBuildFileName(fileName) && !isAllowedImageName(fileName)) {
      return NextResponse.json(
        { error: "Disallowed file name" },
        { status: 400 }
      );
    }

    if (version && !/^[a-zA-Z0-9._-]+$/.test(version)) {
      return NextResponse.json(
        { error: "Invalid version format" },
        { status: 400 }
      );
    }

    const headers = resolveWebGLFileHeaders(fileName);
    const keyPrefix = version ? `builds/${slug}/${version}` : `builds/${slug}`;
    const objectKey = `${keyPrefix}/${fileName}`;

    const accountId = process.env.R2_ACCOUNT_ID;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    const bucketName = process.env.R2_BUCKET_NAME || "tailoredplay-builds";
    const publicBaseUrl = (
      process.env.NEXT_PUBLIC_R2_PUBLIC_URL || `/builds`
    ).replace(/\/$/, "");

    if (!accountId || !accessKeyId || !secretAccessKey) {
      if (process.env.NODE_ENV === "production") {
        return NextResponse.json(
          { error: "Cloudflare R2 storage is not configured" },
          { status: 503 }
        );
      }
      return NextResponse.json({
        mode: "local_fallback",
        objectKey,
        headers,
        r2BaseUrl: `/builds/${slug}`,
      });
    }

    const s3 = new S3Client({
      region: "auto",
      // Otherwise the checksum of an empty file is signed and uploads are refused
      requestChecksumCalculation: "WHEN_REQUIRED",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });

    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: objectKey,
      ContentType: headers.contentType,
      ...(headers.contentEncoding
        ? { ContentEncoding: headers.contentEncoding }
        : {}),
      CacheControl: headers.cacheControl,
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 3600 });

    return NextResponse.json({
      mode: "r2_presigned",
      uploadUrl,
      objectKey,
      headers,
      r2BaseUrl: `${publicBaseUrl}/${keyPrefix}`,
    });
  } catch (err) {
    console.error("[/api/admin/r2-presign] Error:", err);
    return NextResponse.json(
      { error: "Failed to generate presigned URL" },
      { status: 500 }
    );
  }
}
