"use client";
/** Real-time voice conversation with the Gemini Live tutor. Browser connects directly with a single-use token from our server. */
import { useCallback, useEffect, useRef, useState } from "react";
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from "@google/genai";

export type TutorState = "idle" | "connecting" | "listening" | "speaking" | "error";
export type Line = { who: "you" | "tutor"; text: string };

const b64 = (buf: ArrayBuffer) => { let s = ""; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

export function useLiveTutor(videoId: string) {
  const [state, setState] = useState<TutorState>("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);
  const r = useRef<{ session?: Session; ctx?: AudioContext; player?: AudioWorkletNode; stream?: MediaStream; timer?: ReturnType<typeof setTimeout>; tin: number; tout: number; closed: boolean }>({ tin: 0, tout: 0, closed: true });
  const mutedRef = useRef(false);
  mutedRef.current = muted;

  const append = (who: Line["who"], text: string) => setLines((ls) => {
    const last = ls[ls.length - 1];
    if (last?.who === who) return [...ls.slice(0, -1), { who, text: last.text + text }];
    return [...ls, { who, text: text.trimStart() }].slice(-30);
  });

  const stop = useCallback(() => {
    const s = r.current;
    if (s.closed) return;
    s.closed = true;
    clearTimeout(s.timer);
    try { s.session?.close(); } catch {}
    s.stream?.getTracks().forEach((t) => t.stop());
    void s.ctx?.close();
    if (s.tin || s.tout) void fetch(`/api/videos/${videoId}/tutor/usage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tokensIn: s.tin, tokensOut: s.tout }), keepalive: true });
    r.current = { tin: 0, tout: 0, closed: true };
    setLevel(0);
    setState((st) => (st === "error" ? st : "idle"));
  }, [videoId]);

  const start = useCallback(async (sceneIdx: number, t: number) => {
    if (!r.current.closed) return;
    const s = (r.current = { tin: 0, tout: 0, closed: false } as typeof r.current);
    setError(""); setLines([]); setState("connecting");
    const fail = (msg: string) => { setError(msg); setState("error"); stop(); };
    try {
      // Ask for the mic first so a denied permission fails fast, before we spend a token.
      s.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const ctx = (s.ctx = new AudioContext({ sampleRate: 24000 }));
      await Promise.all([ctx.audioWorklet.addModule("/worklets/mic-capture.js"), ctx.audioWorklet.addModule("/worklets/pcm-player.js")]);
      const player = (s.player = new AudioWorkletNode(ctx, "pcm-player"));
      player.connect(ctx.destination);
      player.port.onmessage = (e) => { if (!s.closed) setState(e.data.playing ? "speaking" : "listening"); };

      const res = await fetch(`/api/videos/${videoId}/tutor/session`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sceneIdx, t }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not start the tutor.");
      if (s.closed) return;

      const ai = new GoogleGenAI({ apiKey: j.token, httpOptions: { apiVersion: "v1alpha" } });
      s.session = await ai.live.connect({
        model: j.model,
        config: { responseModalities: [Modality.AUDIO] },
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
            if (c?.inputTranscription?.text) append("you", c.inputTranscription.text);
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
      s.session.sendClientContent({ turns: [{ role: "user", parts: [{ text: "(The learner just paused the video and opened the voice chat. Greet them in one short line and ask what's confusing.)" }] }], turnComplete: true });
    } catch (e) {
      const msg = e instanceof DOMException && e.name === "NotAllowedError" ? "Microphone access is blocked. Allow it in your browser to talk to the tutor." : e instanceof Error ? e.message : String(e);
      fail(msg);
    }
  }, [videoId, stop]);

  useEffect(() => stop, [stop]);
  return { state, lines, error, muted, setMuted, level, start, stop };
}
