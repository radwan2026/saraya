import "server-only";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { invalid } from "../errors";
import { putObject } from "./storage";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED = new Set(["jpeg", "png", "webp", "gif", "heif", "avif"]);

/**
 * Validates an uploaded image by decoding it (not by trusting the extension or
 * MIME type), strips metadata (EXIF/GPS), resizes and re-encodes to WebP.
 */
export async function storeImage(file: File, folder: "products" | "avatars" | "stores" | "messages") {
  if (!file || typeof file.arrayBuffer !== "function" || file.size === 0) throw invalid("لم يتم اختيار صورة");
  if (file.size > MAX_IMAGE_BYTES) throw invalid("حجم الصورة يتجاوز 8 ميغابايت");
  const input = Buffer.from(await file.arrayBuffer());
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw invalid("الملف المرفوع ليس صورة صالحة");
  }
  if (!meta.format || !ALLOWED.has(meta.format)) throw invalid("صيغة الصورة غير مدعومة (JPG, PNG, WEBP)");
  const max = folder === "avatars" ? 512 : 1600;
  const out = await sharp(input, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: max, height: max, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  const now = new Date();
  const key = `${folder}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.webp`;
  const url = await putObject(key, out.data, "image/webp");
  return { url, width: out.info.width, height: out.info.height };
}
