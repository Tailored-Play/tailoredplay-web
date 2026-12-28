import { requireAdminUser } from "@/lib/supabase/auth-guards";
import { createUploadTarget, uploadFailure } from "@/lib/upload-target";

/** Where the admin page sends one file of a game. */
export async function POST(req: Request) {
  const guard = await requireAdminUser();
  if (!guard.ok) return Response.json({ error: guard.error }, { status: guard.status });
  try {
    return Response.json(await createUploadTarget(await req.json()));
  } catch (err) {
    return uploadFailure(err);
  }
}
