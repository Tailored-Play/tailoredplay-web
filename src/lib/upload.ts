"use client";

import type { UnityBuildFile } from "@/lib/unity-zip";

const MAX_IMAGE_WIDTH = 1600;

/** Files are cached for a year, so every upload gets a folder of its own. */
export const newVersion = () =>
  new Date().toISOString().replace(/\D/g, "").slice(0, 14);

/** What the server says, also when it answers with an error page. */
async function answerOf(response: Response) {
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer) throw new Error(answer?.error ?? `The server answered ${response.status}`);
  return answer;
}

/** Sends one file to Cloudflare, or to public/builds on a developer's machine. */
export async function uploadGameFile(
  slug: string,
  version: string,
  file: UnityBuildFile
): Promise<string> {
  const response = await fetch("/api/admin/r2-presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug, fileName: file.targetFileName, version }),
  });
  const target = await answerOf(response);

  if (target.mode === "r2_presigned") {
    const put = await fetch(target.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": file.contentType,
        ...(file.contentEncoding && { "Content-Encoding": file.contentEncoding }),
        "Cache-Control": target.headers.cacheControl,
      },
      body: file.blob,
    });
    if (!put.ok) throw new Error(`Cloudflare refused ${file.targetFileName}`);
    return target.r2BaseUrl;
  }

  const form = new FormData();
  form.append("slug", slug);
  form.append("version", version);
  form.append("fileName", file.targetFileName);
  form.append("file", new File([file.blob], file.targetFileName));
  const saved = await answerOf(await fetch("/api/admin/local-upload", { method: "POST", body: form }));
  return saved.r2BaseUrl;
}

/** Any picture becomes a WebP that loads quickly. */
export async function shrinkImage(file: File): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error(`${file.name} is not a picture that can be read`);
  });
  const scale = Math.min(1, MAX_IMAGE_WIDTH / image.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not read the picture"))),
      "image/webp",
      0.82
    )
  );
}

/** Returns the address of the uploaded picture. */
export async function uploadImage(slug: string, blob: Blob): Promise<string> {
  const targetFileName = `image-${newVersion()}-${Math.floor(Math.random() * 1e6)}.webp`;
  const base = await uploadGameFile(slug, "images", {
    targetFileName,
    contentType: "image/webp",
    blob,
  });
  return `${base}/${targetFileName}`;
}
