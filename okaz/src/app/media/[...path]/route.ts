import fs from "node:fs/promises";
import path from "node:path";
import { UPLOAD_ROOT } from "@/server/integrations/storage";

const TYPES: Record<string, string> = { ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };

/** Serves locally stored uploads (STORAGE_DRIVER=local). Path traversal safe; only image types. */
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path;
  if (parts.some((p) => !/^[a-zA-Z0-9_\-.]+$/.test(p) || p.startsWith("."))) return new Response("Not found", { status: 404 });
  const file = path.resolve(UPLOAD_ROOT, ...parts);
  if (!file.startsWith(UPLOAD_ROOT + path.sep)) return new Response("Not found", { status: 404 });
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!type) return new Response("Not found", { status: 404 });
  try {
    const data = await fs.readFile(file);
    return new Response(new Uint8Array(data), {
      headers: { "content-type": type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
