import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, createHmac } from "node:crypto";

/**
 * Object storage. `local` writes under ./uploads and is served by /media/*.
 * `s3` performs a SigV4 PUT to any S3-compatible endpoint (AWS S3, Cloudflare R2,
 * Supabase Storage S3 API). Set CDN_BASE_URL to serve objects through a CDN.
 */
export const UPLOAD_ROOT = path.resolve(process.cwd(), "uploads");

export async function putObject(key: string, body: Buffer, contentType: string): Promise<string> {
  if (!/^[a-z0-9/_\-.]+$/i.test(key) || key.includes("..")) throw new Error("invalid object key");
  if (process.env.STORAGE_DRIVER === "s3") return putS3(key, body, contentType);
  const file = path.join(UPLOAD_ROOT, key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body);
  return publicUrl(key);
}

export function publicUrl(key: string) {
  const cdn = process.env.CDN_BASE_URL;
  if (cdn) return `${cdn.replace(/\/$/, "")}/${key}`;
  return `/media/${key}`;
}

async function putS3(key: string, body: Buffer, contentType: string): Promise<string> {
  const endpoint = process.env.S3_ENDPOINT!, region = process.env.S3_REGION || "auto", bucket = process.env.S3_BUCKET!;
  const accessKey = process.env.S3_ACCESS_KEY_ID!, secretKey = process.env.S3_SECRET_ACCESS_KEY!;
  if (!endpoint || !bucket || !accessKey || !secretKey) throw new Error("S3 storage is not fully configured");
  const url = new URL(`${endpoint.replace(/\/$/, "")}/${bucket}/${key}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payloadHash = createHash("sha256").update(body).digest("hex");
  const headers: Record<string, string> = {
    host: url.host, "content-type": contentType, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate,
  };
  const signed = Object.keys(headers).sort();
  const canonical = ["PUT", url.pathname, "", ...signed.map((h) => `${h}:${headers[h]}`), "", signed.join(";"), payloadHash].join("\n");
  const scope = `${date}/${region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, createHash("sha256").update(canonical).digest("hex")].join("\n");
  const h = (k: Buffer | string, v: string) => createHmac("sha256", k).update(v).digest();
  const kSign = h(h(h(h("AWS4" + secretKey, date), region), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSign).update(toSign).digest("hex");
  const res = await fetch(url, {
    method: "PUT",
    headers: { ...headers, authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signed.join(";")}, Signature=${signature}` },
    body: new Uint8Array(body),
  });
  if (!res.ok) throw new Error(`S3 upload failed: ${res.status}`);
  return process.env.CDN_BASE_URL ? publicUrl(key) : url.toString();
}
