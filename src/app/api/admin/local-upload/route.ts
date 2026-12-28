import { requireAdminUser } from "@/lib/supabase/auth-guards";
import { saveLocalFile, uploadFailure } from "@/lib/upload-target";

/** Keeps a file on a developer's machine when there is no Cloudflare storage. */
export async function POST(req: Request) {
  const guard = await requireAdminUser();
  if (!guard.ok) return Response.json({ error: guard.error }, { status: guard.status });
  try {
    return Response.json(await saveLocalFile(await req.formData()));
  } catch (err) {
    return uploadFailure(err);
  }
}
