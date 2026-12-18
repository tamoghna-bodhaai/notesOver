import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "./db";

import { audioKey, removeRecordings, storeRecording } from "./tutorAudio";
import { presignGet } from "./storage";

const MAX_KEEP = 50;
const MAX_BYTES = 200_000;
const t = schema.tutorChats;

/** A finished tutor chat as the player stores it; validated loosely, size-capped. */
function valid(c: unknown): c is { at: number } {
  if (!c || typeof c !== "object") return false;
  const x = c as Record<string, unknown>;
  return typeof x.at === "number" && Number.isFinite(x.at) && x.at > 0 && Array.isArray(x.lines)
    && typeof x.t === "number" && typeof x.sceneIdx === "number" && JSON.stringify(c).length <= MAX_BYTES;
}

export async function listTutorHistory(userId: string, videoId: string) {
  const rows = await db().select({ chat: t.chat }).from(t).where(and(eq(t.userId, userId), eq(t.videoId, videoId))).orderBy(asc(t.at));
  return rows.map(r => {
    const {audioId, ...chat} = r.chat as Record<string,unknown>;
    return chat;
  });
}

export async function saveTutorHistory(userId: string, id: string, b: { chats?: unknown } | null, pcm?:File) {
  const chats = Array.isArray(b?.chats) ? b.chats.filter(valid).slice(-MAX_KEEP) : [];
  if (!chats.length) return Response.json({ error: "Bad request" }, { status: 400 });
  // Recording IDs and durations are exclusively server-issued.
  const values = chats.map(c => {
    const {audioId, audioSeconds, ...chat} = c as Record<string,unknown>;
    return { userId, videoId:id, at:Math.round(c.at), chat };
  });
  let uploaded = false;
  if (pcm && values.length===1 && (values[0].chat.lines as {board?:unknown}[]).some(l=>l?.board)) {
    try {
      Object.assign(values[0].chat,await storeRecording(userId,id,pcm));
      uploaded = true;
    } catch { console.warn("Could not store tutor recording"); }
  }
  const inserted = await db().insert(t).values(values).onConflictDoNothing().returning({id:t.id})
    .catch(async error=>{ if(uploaded) await removeRecordings(values); throw error; });
  if (uploaded && !inserted.length) await removeRecordings(values);
  const older = db().select({ id: t.id }).from(t).where(and(eq(t.userId, userId), eq(t.videoId, id))).orderBy(desc(t.at)).offset(MAX_KEEP);
  await removeRecordings(await db().delete(t).where(inArray(t.id, older)).returning());
  return Response.json({ chats: await listTutorHistory(userId, id) });
}
export async function clearTutorHistory(userId: string, id: string) {
  await removeRecordings(await db().delete(t).where(and(eq(t.userId, userId), eq(t.videoId, id))).returning());
  return Response.json({ ok: true });
}

export async function tutorHistoryRequest(req: Request, userId: string, videoId: string) {
  if (req.method==="GET") {
    const at = new URL(req.url).searchParams.get("audio");
    if (at === null) return Response.json({chats:await listTutorHistory(userId,videoId)});
    if (!/^\d{1,16}$/.test(at)) return new Response(null,{status:400});
    const [row] = await db().select({chat:t.chat}).from(t).where(and(eq(t.userId,userId),eq(t.videoId,videoId),eq(t.at,Number(at))));
    const key = audioKey(userId,videoId,row?.chat);
    if (!key) return new Response(null,{status:404});
    return new Response(null,{status:302,headers:{Location:await presignGet(key,{expiresIn:900}),"Cache-Control":"private, no-store"}});
  }
  if (req.method==="DELETE") return clearTutorHistory(userId,videoId);
  if (req.headers.get("content-type")?.startsWith("multipart/form-data")) {
    const size = Number(req.headers.get("content-length"));
    if (!size || size>13000000) return new Response(null,{status:413});
    const form = await req.formData().catch(()=>null);
    const file = form?.get("pcm"), raw = form?.get("history");
    if (!file || typeof file==="string" || typeof raw!=="string") return new Response(null,{status:400});
    let data;
    try { data=JSON.parse(raw); } catch { return new Response(null,{status:400}); }
    return saveTutorHistory(userId,videoId,data,file);
  }
  return saveTutorHistory(userId,videoId,await req.json().catch(()=>null));
}
