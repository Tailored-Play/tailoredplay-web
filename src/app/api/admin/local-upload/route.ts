import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import {
  isAllowedBuildFileName,
  isAllowedImageName,
  isValidGameSlug,
  requireAdminUser,
} from "@/lib/supabase/auth-guards";

/**
 * Local development uploader that saves client-extracted Unity WebGL files
 * to `public/builds/[slug]/[fileName]` when Cloudflare R2 env vars are not yet set.
 * Disabled in production builds.
 */
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Local filesystem upload is disabled in production" },
      { status: 404 }
    );
  }

  const guard = await requireAdminUser();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const formData = await req.formData();
    const rawSlug = formData.get("slug");
    const rawFileName = formData.get("fileName");
    const file = formData.get("file") as File | null;

    if (typeof rawSlug !== "string" || typeof rawFileName !== "string" || !file) {
      return NextResponse.json(
        { error: "Missing slug, fileName, or file blob" },
        { status: 400 }
      );
    }

    const slug = rawSlug.trim().toLowerCase();
    const fileName = rawFileName.trim();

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

    const buildsRoot = path.resolve(process.cwd(), "public", "builds");
    const targetDir = path.resolve(buildsRoot, slug);
    const filePath = path.resolve(targetDir, fileName);

    if (!filePath.startsWith(buildsRoot + path.sep)) {
      return NextResponse.json({ error: "Invalid upload path" }, { status: 400 });
    }

    await mkdir(targetDir, { recursive: true });
    const arrayBuffer = await file.arrayBuffer();
    await writeFile(filePath, Buffer.from(arrayBuffer));

    return NextResponse.json({
      ok: true,
      savedTo: `/builds/${slug}/${fileName}`,
      r2BaseUrl: `/builds/${slug}`,
    });
  } catch (err) {
    console.error("[/api/admin/local-upload] Error:", err);
    return NextResponse.json(
      { error: "Failed saving local WebGL build file" },
      { status: 500 }
    );
  }
}
