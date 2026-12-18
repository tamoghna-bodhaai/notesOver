"use client";
/** Real-time voice conversation with the Gemini Live tutor. Browser connects directly with a single-use token from our server. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from "@google/genai";
import { TutorHandover } from "./tutorHandover";
import { TutorPlayback } from "./tutorPlayback";
import { asksForExample, liveBoard, type BoardStep } from "./tutorBoard";
import { TUTOR_IDLE_MS, TUTOR_TOOLS } from "./tutorTools";

export type TutorState = "idle" | "connecting" | "listening" | "speaking" | "error";
export type Line = { who: "you" | "tutor"; text: string; at?: number; board?: BoardStep; sample?: number; math?: { latex: string; caption?: string } };
export type TutorChat = { audioSeconds?: number; at: number; t: number; sceneIdx: number; sceneTitle: string; lines: Line[] };
export type TutorEndpoints = { session: string; history?: string; usage?: string };

/** Legacy: before history moved to the server it lived in localStorage. Read once, uploaded, then removed. */
const histKey = (id: string) => `tutor-history:${id}`;
function legacyHistory(id: string): TutorChat[] {
  try { return JSON.parse(localStorage.getItem(histKey(id)) || "[]"); } catch { return []; }
}
async function postHistory(url: string, chats: TutorChat[], recording?: Blob): Promise<TutorChat[] | null> {
  const body = JSON.stringify({ chats });
  const form = new FormData();
  if (recording) {
    form.append("history",body);
    form.append("pcm",recording,"tutor.pcm");
  }
  const res = await fetch(url, recording ? {method:"POST",body:form} : { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: body.length < 15_000 });
  return res.ok ? (await res.json()).chats : null;
}
/** Server history for a video; migrates any chats still in this browser's localStorage first. */
async function loadHistory(url: string, legacyId?: string): Promise<TutorChat[]> {
  const legacy = legacyId ? legacyHistory(legacyId) : [];
  if (legacy.length) {
    const saved = await postHistory(url, legacy).catch(() => null);
    if (saved && legacyId) { try { localStorage.removeItem(histKey(legacyId)); } catch {} return saved; }
  }
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`history ${res.status}`);
  return (await res.json()).chats;
}

const b64 = (buf: ArrayBuffer) => { let s = ""; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

/** onResume: the tutor is done (it called resume_video, or the learner went quiet); the caller closes the chat and resumes playback. */
export function useLiveTutor(videoId: string, onResume?: () => void, endpoints?: TutorEndpoints) {
  const base = `/api/videos/${videoId}/tutor`;
  const sessionUrl = endpoints?.session ?? `${base}/session`;
  const historyUrl = endpoints?.history ?? `${base}/history`;
  const usageUrl = endpoints?.usage ?? `${base}/usage`;
  const legacyId = endpoints?.history ? undefined : videoId;
  const [state, setState] = useState<TutorState>("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [steps, setSteps] = useState<BoardStep[]>([]);
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  /** No usable microphone: the session still runs, the learner types and the tutor answers aloud. */
  const [micOff, setMicOff] = useState(false);
  const [level, setLevel] = useState(0);
  const [history, setHistory] = useState<TutorChat[]>([]);
  const pendingSave = useRef<Promise<unknown>>(Promise.resolve());
  const [historyError, setHistoryError] = useState("");
  /** Epoch ms when this pause's doubt time runs out; wrapping: the tutor has been told to wrap up. */
  const [deadline, setDeadline] = useState<number | null>(null);
  const [wrapping, setWrapping] = useState(false);
  useEffect(() => {
    let live = true;
    setHistory([]);
    setHistoryError("");
    loadHistory(historyUrl, legacyId).then((h) => { if (live) setHistory(h); }, () => {
      if (!live) return;
      if (legacyId) setHistory(legacyHistory(legacyId));
      else setHistoryError("Tutor conversations couldn’t be loaded.");
    });
    return () => { live = false; };
  }, [historyUrl, legacyId]);
  const linesRef = useRef<Line[]>([]);
  const metaRef = useRef<Omit<TutorChat, "lines"> | null>(null);
  const r = useRef<{ pcm?: ArrayBuffer[]; session?: Session; playback?: TutorPlayback; handover?: TutorHandover; ctx?: AudioContext; player?: AudioWorkletNode; stream?: MediaStream; timer?: ReturnType<typeof setTimeout>; idle?: ReturnType<typeof setTimeout>; soft?: ReturnType<typeof setTimeout>; hard?: ReturnType<typeof setTimeout>; fallback?: ReturnType<typeof setTimeout>; armIdle?: () => void; drafting?: boolean; timeUp?: boolean; timeUpSent?: boolean; playing?: boolean; resume?: boolean; sid?: string; tin: number; tout: number; closed: boolean }>({ tin: 0, tout: 0, closed: true });
  const mutedRef = useRef(false);
  mutedRef.current = muted;
  const resumeRef = useRef(onResume);
  resumeRef.current = onResume;

  const append = (who: Line["who"], text: string) => {
    const ls = linesRef.current, last = ls[ls.length - 1];
    linesRef.current = last?.who === who && !last.math && !last.board ? [...ls.slice(0, -1), { ...last, text: last.text + text }] : [...ls, { who, text: text.trimStart(), at: Date.now() }];
    setLines(linesRef.current);
  };

  // Save the finished conversation so the learner can revisit it later.
  const save = () => {
    const meta = metaRef.current, ls = linesRef.current.filter((l) => l.board || l.math || l.text.trim());
    metaRef.current = null;
    if (!meta || !ls.length) return;
    const chat: TutorChat = { ...meta, lines: ls };
    setHistory((h) => [...h, chat].slice(-50));
    // If the server is unreachable, keep it in localStorage; the next load uploads it.
    const keepLocally = () => {
      if (!legacyId) { setHistoryError("This conversation couldn’t be saved across devices."); return; }
      setHistoryError("Couldn’t save the tutor audio. Keeping the board on this device.");
      try { localStorage.setItem(histKey(legacyId), JSON.stringify([...legacyHistory(legacyId), chat].slice(-50))); } catch {}
    };
    const pcm = r.current.pcm;
    const recording = pcm?.length && ls.some(l=>l.board) ? new Blob(pcm) : undefined;
    if (recording) setHistoryError("Saving tutor audio…");
    // A proxy can reject a large upload. Retain the silent board in that case.
    pendingSave.current = pendingSave.current.then(async ()=>{
      const saved = await postHistory(historyUrl,[chat],recording).catch(()=>null);
      return saved ?? (recording ? postHistory(historyUrl,[chat]) : null);
    }).then((saved) => {
      if (!saved) { keepLocally(); return; }
      setHistory(saved);
      setHistoryError(recording && !saved.some(c=>c.at===chat.at && c.audioSeconds) ? "Board saved without audio." : "");
    }, keepLocally);
  };

  const stop = useCallback(() => {
    const s = r.current;
    if (s.closed) return;
    s.closed = true;
    save();
    clearTimeout(s.timer);
    clearTimeout(s.idle);
    clearTimeout(s.soft);
    clearTimeout(s.hard);
    clearTimeout(s.fallback);
    try { s.session?.close(); } catch {}
    s.stream?.getTracks().forEach((t) => t.stop());
    void s.ctx?.close();
    if (s.sid && (s.tin || s.tout)) void fetch(usageUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sid: s.sid, tokensIn: s.tin, tokensOut: s.tout }), keepalive: true }).catch(() => {});
    r.current = { tin: 0, tout: 0, closed: true };
    setLevel(0);
    setDeadline(null);
    setWrapping(false);
    setState((st) => (st === "error" ? st : "idle"));
  }, [historyUrl, legacyId, usageUrl]);

  const start = useCallback(async (sceneIdx: number, t: number, sceneTitle = "") => {
    if (!r.current.closed) return;
    const s = (r.current = { tin: 0, tout: 0, closed: false } as typeof r.current);
    setError(""); setLines([]); setSteps([]); setMicOff(false); linesRef.current = []; metaRef.current = { at: Date.now(), t, sceneIdx, sceneTitle }; setState("connecting");
    const fail = (msg: string) => {
      if (s.closed) return;
      setError(msg); setState("error"); stop();
    };
    try {
      // Ask for the mic first, so the learner answers the permission prompt before the session clock starts.
      // Without one (denied, missing, in use) carry on: doubts can be typed.
      try {
        s.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        if (s.closed) return;
        console.warn("[tutor] no microphone, typing only:", e);
        setMicOff(true);
      }
      if (s.closed) {
        s.stream?.getTracks().forEach((track) => track.stop());
        return;
      }
      const ctx = (s.ctx = new AudioContext({ sampleRate: 24000 }));
      await Promise.all([ctx.audioWorklet.addModule("/worklets/mic-capture.js"), ctx.audioWorklet.addModule("/worklets/pcm-player.js?v=board2")]);
      if (s.closed) return;
      const player = (s.player = new AudioWorkletNode(ctx, "pcm-player"));
      player.connect(ctx.destination);
      const pcm = s.pcm = [] as ArrayBuffer[];
      let sample = 0;
      const playback = s.playback = new TutorPlayback(player.port, cue => {
        if ("transcript" in cue) { append("tutor", cue.transcript); return; }
        clearTimeout(s.idle);
        setSteps(previous => [...previous, cue.drawing]);
        linesRef.current = [...linesRef.current, { who: "tutor", text: "", board: cue.drawing, sample, at: Date.now() }];
        setLines(linesRef.current);
      });
      const handover = s.handover = new TutorHandover();
      // Hand back to the video once the tutor's last words have actually played.
      const done = () => { if (!s.closed) resumeRef.current ? resumeRef.current() : stop(); };
      const armIdle = () => { clearTimeout(s.idle); if (!s.drafting && !linesRef.current.some(l => l.board)) s.idle = setTimeout(done, TUTOR_IDLE_MS); };
      s.armIdle = armIdle;
      // The tutor asked to close. Do so only if the learner is done; otherwise keep listening for their reply.
      const handBack = () => {
        if (s.timeUpSent || handover.allowed()) { done(); return; }
        s.resume = false;
        armIdle();
      };
      // Time's up: ask for one closing line (after the tutor finishes its current sentence), stop listening, then resume.
      const sendTimeUp = () => {
        if (s.closed || s.timeUpSent) return;
        s.timeUpSent = true;
        s.resume = true;
        setWrapping(true);
        setLevel(0);
        s.session?.sendClientContent({ turns: [{ role: "user", parts: [{ text: `(Time's up for this pause: in the language you have been speaking, say one warm closing line like a teacher, inviting them to ask again at the next pause, then call resume_video.)` }] }], turnComplete: true });
        s.fallback = setTimeout(done, 12_000);
      };
      player.port.onmessage = (e) => {
        if (s.closed) return;
        if (e.data.pcm) { pcm.push(e.data.pcm.buffer); return; }
        if (e.data.cue !== undefined) { sample = e.data.sample; playback.played(e.data.cue); return; }
        s.playing = e.data.playing;
        setState(e.data.playing ? "speaking" : "listening");
        if (e.data.playing) clearTimeout(s.idle);
        else if (s.timeUp && !s.timeUpSent) sendTimeUp();
        else if (s.resume) handBack();
        else armIdle();
      };

      const res = await fetch(sessionUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ videoId, sceneIdx, t }) });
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
            if (s.closed) return;
            const c = m.serverContent;
            if (m.usageMetadata) { s.tin += m.usageMetadata.promptTokenCount ?? 0; s.tout += m.usageMetadata.responseTokenCount ?? 0; }
            if (m.toolCallCancellation?.ids) playback.cancelled(m.toolCallCancellation.ids);
            if (c?.interrupted) { playback.interrupt(); handover.endTurn(); s.resume = s.timeUpSent; return; }
            // Live sends transcription alongside the audio it describes.
            if (c?.outputTranscription?.text) { playback.transcript(c.outputTranscription.text); handover.said(c.outputTranscription.text); }
            for (const p of c?.modelTurn?.parts ?? []) {
              const data = p.inlineData?.data;
              if (!data) continue;
              const bin = atob(data), pcm = new Int16Array(bin.length >> 1), f = new Float32Array(pcm.length);
              for (let i = 0; i < pcm.length; i++) { const v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); f[i] = (v > 32767 ? v - 65536 : v) / 32768; }
              playback.audio(f);
            }
            if (c?.inputTranscription?.text) {
              append("you", c.inputTranscription.text);
              handover.heard(c.inputTranscription.text);
              playback.learnerQuestion(linesRef.current[linesRef.current.length - 1].text);
              armIdle();
            }
            const calls = m.toolCall?.functionCalls ?? [];
            if (calls.length) {
              clearTimeout(s.idle);
              if (calls.some(f => f.name !== "resume_video")) handover.drawn();
              s.session?.sendToolResponse({ functionResponses: calls.map(f => ({
                id: f.id, name: f.name, response: f.name === "resume_video" ? { ok: true } : playback.draw(f),
              })) });
              if (calls.some((f) => f.name === "resume_video")) { s.resume = true; if (!s.playing) setTimeout(() => { if (s.resume && !s.playing) handBack(); }, 600); }
            }
            if (c?.turnComplete) handover.endTurn();
            if (c?.turnComplete && !s.resume && !s.timeUp && !s.timeUpSent) {
              const next = playback.endTurn();
              if (next) s.session?.sendClientContent({ turns: [{ role: "user", parts: [{ text: next }] }], turnComplete: true });
            }
            if (m.goAway) fail("The session is ending. Start a new one to keep going.");
          },
          onerror: (e) => fail(e.message || "Connection error."),
          onclose: (e) => { if (!s.closed) { if (e.code !== 1000) fail(e.reason || "The tutor disconnected."); else stop(); } },
        },
      });
      if (s.closed) { s.session.close(); return; }

      const mic = s.stream && new AudioWorkletNode(ctx, "mic-capture");
      if (mic) ctx.createMediaStreamSource(s.stream!).connect(mic);
      if (mic) mic.port.onmessage = (e) => {
        if (s.closed) return;
        if (s.timeUpSent) return;
        setLevel(mutedRef.current ? 0 : e.data.level);
        if (mutedRef.current) return;
        s.session?.sendRealtimeInput({ audio: { data: b64(e.data.pcm), mimeType: "audio/pcm;rate=16000" } });
      };
      // Doubt budget for this pause: nudge at soft, closing line + resume at hard, backstop at max. Running out of time is not an error.
      const soft = (j.softSeconds ?? 150) * 1000, hard = (j.hardSeconds ?? 180) * 1000;
      setDeadline(Date.now() + hard);
      s.soft = setTimeout(() => {
        if (s.closed) return;
        setWrapping(true);
        // turnComplete false: added to context without cutting off the tutor; it shapes the next answer.
        s.session?.sendClientContent({ turns: [{ role: "user", parts: [{ text: "(Time check: about 30 seconds left for this pause. Finish the current answer in a line or two, then suggest continuing the video and offer to take more doubts at the next pause.)" }] }], turnComplete: false });
      }, soft);
      s.hard = setTimeout(() => { if (s.playing) s.timeUp = true; else sendTimeUp(); }, hard);
      s.timer = setTimeout(done, j.maxSeconds * 1000);
      setState("listening");
      // Greet so the learner knows it's live.
      s.session.sendClientContent({ turns: [{ role: "user", parts: [{ text: `(The learner paused the video in scene ${sceneIdx + 1}${sceneTitle ? ` "${sceneTitle}"` : ""} and opened the voice chat. Greet them in one short line, mention this part, and invite them to ask what's unclear, or why something happens or what would change. Speak your usual language.${s.stream ? "" : " They have no microphone and will type."})` }] }], turnComplete: true });
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    }
  }, [videoId, sessionUrl, stop]);

  useEffect(() => {
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [stop]);
  const clearHistory = useCallback(() => {
    if (legacyId) {
      try { localStorage.removeItem(histKey(legacyId)); } catch {}
      setHistory([]);
    }
    pendingSave.current = pendingSave.current.then(()=>fetch(historyUrl, { method: "DELETE" })).then((res) => {
      if (!res.ok) throw new Error("Could not clear history.");
      setHistory([]);
      setHistoryError("");
    }).catch(() => { if (!legacyId) setHistoryError("Tutor conversations couldn’t be cleared."); });
  }, [historyUrl, legacyId]);
  /** Typed doubt: for quiet rooms, no microphone, or maths that is easier to write than say. */
  const sendText = useCallback((text: string) => {
    const s = r.current, clean = text.trim().slice(0, 1000);
    if (s.closed || !s.session || !clean) return false;
    clearTimeout(s.idle);
    s.playback?.interrupt();
    s.resume = false;
    append("you", clean);
    s.playback?.learnerQuestion(clean);
    s.handover?.heard(clean, true);
    const hint = asksForExample(clean) ? " (Draw the new example with show_example before explaining it.)" : "";
    s.session.sendClientContent({ turns: [{ role: "user", parts: [{ text: `(Typed by the learner) ${clean}${hint}` }] }], turnComplete: true });
    return true;
  }, []);
  /** A half-typed doubt is not silence: hold the idle timer while there is a draft. */
  const setDrafting = useCallback((drafting: boolean) => {
    const s = r.current;
    if (s.closed || !!s.drafting === drafting) return;
    s.drafting = drafting;
    if (drafting) clearTimeout(s.idle);
    else if (!s.playing && s.session) s.armIdle?.();
  }, []);
  const displayed = useMemo(() => liveBoard(steps, lines), [steps, lines]);
  return { historyUrl, state, lines, steps: displayed, error, micOff, setDrafting, muted, setMuted, level, deadline, wrapping, start, stop, sendText, history, historyError, clearHistory };
}
