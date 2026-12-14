/** S3-compatible object storage (MinIO locally; Railway Bucket / R2 / S3 in production). */
import { createWriteStream } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  CreateBucketCommand, DeleteObjectsCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "./env";

const g = globalThis as { __nbS3?: S3Client };
function s3(): S3Client {
  if (!g.__nbS3) {
    const e = env();
    g.__nbS3 = new S3Client({
      region: e.S3_REGION,
      endpoint: e.S3_ENDPOINT || undefined,
      forcePathStyle: e.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: e.S3_ACCESS_KEY, secretAccessKey: e.S3_SECRET_KEY },
    });
  }
  return g.__nbS3;
}
const bucket = () => env().S3_BUCKET;

/** Key layout: everything a user owns sits under users/<uid>/, so erasure is one prefix delete. */
export const keys = {
  user: (uid: string) => `users/${uid}/`,
  voiceDir: (uid: string) => `users/${uid}/voice/`,
  clip: (uid: string, promptId: string, ext: string) => `users/${uid}/voice/clips/${promptId}.${ext}`,
  voiceUpload: (uid: string, ext: string) => `users/${uid}/voice/upload.${ext}`,
  reference: (uid: string) => `users/${uid}/voice/reference.mp3`,
  preview: (uid: string) => `users/${uid}/voice/preview.mp3`,
  videoDir: (uid: string, vid: string) => `users/${uid}/videos/${vid}/`,
  final: (uid: string, vid: string) => `users/${uid}/videos/${vid}/final.mp4`,
  run: (uid: string, vid: string) => `users/${uid}/videos/${vid}/run.tar.gz`,
  jobVoice: (uid: string, vid: string) => `users/${uid}/videos/${vid}/voice.mp3`,
  introSource: (uid: string, vid: string) => `users/${uid}/videos/${vid}/intro-source`,
  worksheet: (uid: string, hash: string, ext: string) => `users/${uid}/exports/${hash}.${ext}`,
  corpusDir: (uid: string, corpusId: string) => `users/${uid}/corpora/${corpusId}/`,
  corpusFile: (uid: string, corpusId: string, fileId: string) => `users/${uid}/corpora/${corpusId}/${fileId}`,
  preset: (file: string) => `shared/presets/${file}`,
};

export async function put(key: string, body: Buffer | Uint8Array | string, contentType = "application/octet-stream") {
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType }));
}

export async function putFile(key: string, file: string, contentType?: string) {
  await put(key, await readFile(file), contentType);
}

export async function exists(key: string): Promise<boolean> {
  try { await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key })); return true; }
  catch { return false; }
}

export async function getBuffer(key: string): Promise<Buffer | null> {
  try {
    const r = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
    return Buffer.from(await r.Body!.transformToByteArray());
  } catch (e) {
    if (isMissing(e)) return null;
    throw e;
  }
}

/** The object's bytes as a Node stream, or null if it doesn't exist. */
export async function getStream(key: string): Promise<Readable | null> {
  try {
    const r = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
    return r.Body as Readable;
  } catch (e) {
    if (isMissing(e)) return null;
    throw e;
  }
}

export async function download(key: string, file: string): Promise<boolean> {
  try {
    const r = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
    await mkdir(path.dirname(file), { recursive: true });
    await pipeline(r.Body as Readable, createWriteStream(file));
    return true;
  } catch (e) {
    if (isMissing(e)) return false;
    throw e;
  }
}

export async function copy(from: string, to: string, contentType?: string) {
  const buf = await getBuffer(from);
  if (!buf) throw new Error(`Missing object ${from}`);
  await put(to, buf, contentType);
}

export async function presignGet(key: string, opts: { download?: string; contentType?: string; expiresIn?: number } = {}) {
  return getSignedUrl(s3(), new GetObjectCommand({
    Bucket: bucket(), Key: key,
    ResponseContentType: opts.contentType,
    ResponseContentDisposition: opts.download
      ? `attachment; filename="${opts.download.replace(/[^\w.-]+/g, "_")}"; filename*=UTF-8''${encodeURIComponent(opts.download).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`)}`
      : undefined,
    ResponseCacheControl: "no-store",
  }), { expiresIn: opts.expiresIn ?? 3600 });
}

export async function remove(...ks: string[]) {
  const list = ks.filter(Boolean);
  for (let i = 0; i < list.length; i += 1000) {
    await s3().send(new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: list.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true } }));
  }
}

export async function list(prefix: string): Promise<string[]> {
  const out: string[] = [];
  let token: string | undefined;
  do {
    const r = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: token }));
    for (const o of r.Contents ?? []) if (o.Key) out.push(o.Key);
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  return out;
}

export async function removePrefix(prefix: string) {
  if (!prefix.endsWith("/")) throw new Error("Refusing to delete a prefix that is not a folder");
  await remove(...(await list(prefix)));
}

export async function healthy(): Promise<boolean> {
  try { await s3().send(new HeadBucketCommand({ Bucket: bucket() })); return true; } catch { return false; }
}

/** Create the bucket if it doesn't exist (local MinIO; on Railway/R2 the bucket is provisioned up front). */
export async function ensureBucket() {
  if (await healthy()) return false;
  await s3().send(new CreateBucketCommand({ Bucket: bucket() }));
  return true;
}

function isMissing(e: unknown) {
  const n = (e as { name?: string; $metadata?: { httpStatusCode?: number } });
  return n?.name === "NoSuchKey" || n?.name === "NotFound" || n?.$metadata?.httpStatusCode === 404;
}

/** Stream a stored object through the app (Range supported), for clients that can't follow a presigned redirect. */
export async function serve(req: Request, key: string, type: string): Promise<Response> {
  const range = req.headers.get("range") ?? undefined;
  try {
    const r = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key, Range: range }));
    const headers: Record<string, string> = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "no-store" };
    if (r.ContentLength != null) headers["Content-Length"] = String(r.ContentLength);
    if (r.ContentRange) headers["Content-Range"] = r.ContentRange;
    return new Response(r.Body!.transformToWebStream(), { status: r.ContentRange ? 206 : 200, headers });
  } catch (e) {
    if (isMissing(e)) return new Response("Not found", { status: 404 });
    if ((e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 416) return new Response(null, { status: 416 });
    throw e;
  }
}
