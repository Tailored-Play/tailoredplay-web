import { randomBytes } from "crypto";
import { refuseAgent } from "@/lib/agent-access";
import { createUploadTarget, saveLocalFile, UploadError, uploadFailure } from "@/lib/upload-target";

/**
 * Where an agent sends the files of a draft. The server picks a new folder each time,
 * so an agent can never replace the files of a game that is already on the site.
 */
export async function POST(req: Request) {
  const refusal = refuseAgent(req);
  if (refusal) return refusal;
  try {
    if (req.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const form = await req.formData();
      if (!/^agent-/.test(String(form.get("version")))) throw new UploadError("The version is not valid");
      return Response.json(await saveLocalFile(form));
    }
    const { slug, fileNames } = await req.json();
    if (!Array.isArray(fileNames) || !fileNames.length || fileNames.length > 20) {
      throw new UploadError("Send from 1 to 20 file names");
    }
    const version = `agent-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}-${randomBytes(6).toString("hex")}`;
    const files = await Promise.all(
      fileNames.map(async (fileName: unknown) => ({
        fileName,
        ...(await createUploadTarget({ slug, version, fileName, isOnce: true })),
      }))
    );
    return Response.json({ version, files });
  } catch (err) {
    return uploadFailure(err);
  }
}
