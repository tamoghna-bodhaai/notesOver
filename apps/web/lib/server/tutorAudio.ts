import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import * as storage from "./storage";

const MAX_PCM = 240 * 24000 * 2;

export function audioKey(user: string, video: string, chat: unknown) {
  const id = (chat as { audioId?: unknown } | null)?.audioId;
  return typeof id === "string" && /^[a-f0-9-]{36}$/.test(id)
    ? storage.keys.videoDir(user,video)+"tutor/"+id+".ogg" : undefined;
}

export async function removeRecordings(rows: { userId:string; videoId:string; chat:unknown }[]) {
  const keys = rows.flatMap(r => audioKey(r.userId,r.videoId,r.chat) ?? []);
  if (keys.length) await storage.remove(...keys);
}

// Only raw 24 kHz mono PCM is accepted. No student-controlled filenames,
// codecs or demuxer options reach ffmpeg.
export async function storeRecording(user:string, video:string, pcm:File) {
  if (!pcm.size || pcm.size % 2 || pcm.size > MAX_PCM) throw Error("Invalid recording size");
  const bytes = Buffer.from(await pcm.arrayBuffer());
  const opus = await new Promise<Buffer>((resolve,reject)=>{
    const proc = spawn("ffmpeg",["-nostdin","-v","error","-f","s16le","-ar","24000","-ac","1","-i","pipe:0",
      "-c:a","libopus","-b:a","32k","-application","voip","-f","ogg","pipe:1"],{timeout:20000});
    const chunks: Buffer[] = [];
    proc.stdout.on("data",data=>chunks.push(data));
    proc.stderr.resume();
    proc.on("error",reject);
    proc.stdin.on("error",reject);
    proc.on("close",code=>code===0 ? resolve(Buffer.concat(chunks)) : reject(Error("Audio compression failed")));
    proc.stdin.end(bytes);
  });
  const audio = {audioId:randomUUID(), audioSeconds:bytes.length/48000};
  await storage.put(audioKey(user,video,audio)!,opus,"audio/ogg");
  return audio;
}
