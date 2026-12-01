"use client";
/** Real-time voice conversation with the Gemini Live tutor. Browser connects directly with a single-use token from our server. */
import { useCallback, useEffect, useRef, useState } from "react";
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from "@google/genai";
import { TUTOR_IDLE_MS, TUTOR_TOOLS } from "./tutorTools";

export type TutorState = "idle" | "connecting" | "listening" | "speaking" | "error";
export type Line = { who: "you" | "tutor"; text: string; at?: number; math?: { latex: string; caption?: string } };
export type TutorChat = { at: number; t: number; sceneIdx: number; sceneTitle: string; lines: Line[] };

/** Legacy: before history moved to the server it lived in localStorage. Read once, uploaded, then removed. */
const histKey = (id: string) => `tutor-history:${id}`;
function legacyHistory(id: string): TutorChat[] {
  try { return JSON.parse(localStorage.getItem(histKey(id)) || "[]"); } catch { return []; }
}
const historyUrl = (id: string) => `/api/videos/${id}/tutor/history`;
async function postHistory(id: string, chats: TutorChat[]): Promise<TutorChat[] | null> {
  const res = await fetch(historyUrl(id), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chats }) });
  return res.ok ? (await res.json()).chats : null;
}
/** Server history for a video; migrates any chats still in this browser's localStorage first. */
export async function loadHistory(id: string): Promise<TutorChat[]> {
  const legacy = legacyHistory(id);
  if (legacy.length) {
    const saved = await postHistory(id, legacy).catch(() => null);
    if (saved) { try { localStorage.removeItem(histKey(id)); } catch {} return saved; }
  }
  const res = await fetch(historyUrl(id), { cache: "no-store" });
  if (!res.ok) throw new Error(`history ${res.status}`);
  return (await res.json()).chats;
}

const b64 = (buf: ArrayBuffer) => { let s = ""; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

/** onResume: the tutor is done (it called resume_video, or the learner went quiet); the caller closes the chat and resumes playback. */
export function useLiveTutor(videoId: string, onResume?: () => void) {
  const [state, setState] = useState<TutorState>("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);
  const [history, setHistory] = useState<TutorChat[]>([]);
  useEffect(() => {
    let live = true;
    setHistory([]);
    loadHistory(videoId).then((h) => { if (live) setHistory(h); }, () => { if (live) setHistory(legacyHistory(videoId)); });
    return () => { live = false; };
  }, [videoId]);
  const linesRef = useRef<Line[]>([]);
  const metaRef = useRef<Omit<TutorChat, "lines"> | null>(null);
  const r = useRef<{ session?: Session; ctx?: AudioContext; player?: AudioWorkletNode; stream?: MediaStream; timer?: ReturnType<typeof setTimeout>; idle?: ReturnType<typeof setTimeout>; playing?: boolean; resume?: boolean; sid?: string; tin: number; tout: number; closed: boolean }>({ tin: 0, tout: 0, closed: true });
  const mutedRef = useRef(false);
  mutedRef.current = muted;
  const resumeRef = useRef(onResume);
  resumeRef.current = onResume;

  const append = (who: Line["who"], text: string) => {
    const ls = linesRef.current, last = ls[ls.length - 1];
    linesRef.current = last?.who === who && !last.math ? [...ls.slice(0, -1), { ...last, text: last.text + text }] : [...ls, { who, text: text.trimStart(), at: Date.now() }];
    setLines(linesRef.current);
  };

  // Save the finished conversation so the learner can revisit it later.
  const save = () => {
    const meta = metaRef.current, ls = linesRef.current.filter((l) => l.math || l.text.trim());
    metaRef.current = null;
    if (!meta || !ls.length) return;
    const chat: TutorChat = { ...meta, lines: ls };
    setHistory((h) => [...h, chat].slice(-50));
    // If the server is unreachable, keep it in localStorage; the next load uploads it.
    const keepLocally = () => { try { localStorage.setItem(histKey(videoId), JSON.stringify([...legacyHistory(videoId), chat].slice(-50))); } catch {} };
    postHistory(videoId, [chat]).then((saved) => { if (saved) setHistory(saved); else keepLocally(); }, keepLocally);
  };

  const stop = useCallback(() => {
    const s = r.current;
    if (s.closed) return;
    s.closed = true;
    save();
    clearTimeout(s.timer);
    clearTimeout(s.idle);
    try { s.session?.close(); } catch {}
    s.stream?.getTracks().forEach((t) => t.stop());
    void s.ctx?.close();
    if (s.sid && (s.tin || s.tout)) void fetch(`/api/videos/${videoId}/tutor/usage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sid: s.sid, tokensIn: s.tin, tokensOut: s.tout }), keepalive: true });
    r.current = { tin: 0, tout: 0, closed: true };
    setLevel(0);
    setState((st) => (st === "error" ? st : "idle"));
  }, [videoId]);

  const start = useCallback(async (sceneIdx: number, t: number, sceneTitle = "") => {
    if (!r.current.closed) return;
    const s = (r.current = { tin: 0, tout: 0, closed: false } as typeof r.current);
    setError(""); setLines([]); linesRef.current = []; metaRef.current = { at: Date.now(), t, sceneIdx, sceneTitle }; setState("connecting");
    const fail = (msg: string) => { setError(msg); setState("error"); stop(); };
    try {
      // Ask for the mic first so a denied permission fails fast, before we spend a token.
      s.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const ctx = (s.ctx = new AudioContext({ sampleRate: 24000 }));
      await Promise.all([ctx.audioWorklet.addModule("/worklets/mic-capture.js"), ctx.audioWorklet.addModule("/worklets/pcm-player.js")]);
      const player = (s.player = new AudioWorkletNode(ctx, "pcm-player"));
      player.connect(ctx.destination);
      // Hand back to the video once the tutor's last words have actually played.
      const done = () => { if (!s.closed) resumeRef.current ? resumeRef.current() : stop(); };
      const armIdle = () => { clearTimeout(s.idle); s.idle = setTimeout(done, TUTOR_IDLE_MS); };
      player.port.onmessage = (e) => {
        if (s.closed) return;
        s.playing = e.data.playing;
        setState(e.data.playing ? "speaking" : "listening");
        if (e.data.playing) clearTimeout(s.idle);
        else if (s.resume) done();
        else armIdle();
      };

      const res = await fetch(`/api/videos/${videoId}/tutor/session`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sceneIdx, t }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not start the tutor.");
      s.sid = j.sid;
      if (s.closed) return;

      const ai = new GoogleGenAI({ apiKey: j.token, httpOptions: { apiVersion: "v1alpha" } });
      s.session = await ai.live.connect({
        model: j.model,
        config: { responseModalities: [Modality.AUDIO], tools: TUTOR_TOOLS },
        callbacks: {
          onmessage: (m: LiveServerMessage) => {
            const c = m.serverContent;
            if (c?.interrupted) player.port.postMessage("flush");
            for (const p of c?.modelTurn?.parts ?? []) {
              const data = p.inlineData?.data;
              if (!data) continue;
              const bin = atob(data), pcm = new Int16Array(bin.length >> 1), f = new Float32Array(pcm.length);
              for (let i = 0; i < pcm.length; i++) { const v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); f[i] = (v > 32767 ? v - 65536 : v) / 32768; }
              player.port.postMessage(f, [f.buffer]);
            }
            if (c?.inputTranscription?.text) { append("you", c.inputTranscription.text); armIdle(); }
            const calls = m.toolCall?.functionCalls ?? [];
            if (calls.length) {
              for (const f of calls) if (f.name === "show_math" && typeof f.args?.latex === "string") {
                linesRef.current = [...linesRef.current, { who: "tutor", text: "", at: Date.now(), math: { latex: f.args.latex, caption: typeof f.args.caption === "string" ? f.args.caption : undefined } }];
                setLines(linesRef.current);
              }
              s.session?.sendToolResponse({ functionResponses: calls.map((f) => ({ id: f.id, name: f.name, response: { ok: true } })) });
              if (calls.some((f) => f.name === "resume_video")) { s.resume = true; if (!s.playing) setTimeout(() => { if (!s.playing) done(); }, 600); }
            }
            if (c?.outputTranscription?.text) append("tutor", c.outputTranscription.text);
            if (m.usageMetadata) { s.tin += m.usageMetadata.promptTokenCount ?? 0; s.tout += m.usageMetadata.responseTokenCount ?? 0; }
            if (m.goAway) fail("The session is ending. Start a new one to keep going.");
          },
          onerror: (e) => fail(e.message || "Connection error."),
          onclose: (e) => { if (!s.closed) { if (e.code !== 1000) fail(e.reason || "The tutor disconnected."); else stop(); } },
        },
      });
      if (s.closed) { s.session.close(); return; }

      const mic = new AudioWorkletNode(ctx, "mic-capture");
      ctx.createMediaStreamSource(s.stream).connect(mic);
      mic.port.onmessage = (e) => {
        setLevel(mutedRef.current ? 0 : e.data.level);
        if (mutedRef.current || s.closed) return;
        s.session?.sendRealtimeInput({ audio: { data: b64(e.data.pcm), mimeType: "audio/pcm;rate=16000" } });
      };
      s.timer = setTimeout(() => fail("Sessions are capped at 10 minutes. Start a new one to keep going."), j.maxSeconds * 1000);
      setState("listening");
      // Greet so the learner knows it's live.
      s.session.sendClientContent({ turns: [{ role: "user", parts: [{ text: `(The learner paused the video in scene ${sceneIdx + 1}${sceneTitle ? ` "${sceneTitle}"` : ""} and opened the voice chat. Greet them in one short line, mention this part, and ask what's unclear about it.)` }] }], turnComplete: true });
    } catch (e) {
      const msg = e instanceof DOMException && e.name === "NotAllowedError" ? "Microphone access is blocked. Allow it in your browser to talk to the tutor." : e instanceof Error ? e.message : String(e);
      fail(msg);
    }
  }, [videoId, stop]);

  useEffect(() => stop, [stop]);
  const clearHistory = useCallback(() => {
    try { localStorage.removeItem(histKey(videoId)); } catch {}
    setHistory([]);
    void fetch(historyUrl(videoId), { method: "DELETE" }).catch(() => {});
  }, [videoId]);
  return { state, lines, error, muted, setMuted, level, start, stop, history, clearHistory };
}
