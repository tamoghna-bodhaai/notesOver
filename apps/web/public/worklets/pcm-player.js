// Plays a queue of Float32 chunks (already at the context rate). "flush" drops everything (barge-in).
class PcmPlayer extends AudioWorkletProcessor {
  constructor() {
    super(); this.q = []; this.off = 0; this.wasPlaying = false;
    this.port.onmessage = (e) => { if (e.data === "flush") { this.q = []; this.off = 0; } else this.q.push(e.data); };
  }
  process(_, outputs) {
    const out = outputs[0][0];
    let i = 0;
    while (i < out.length && this.q.length) {
      const cur = this.q[0];
      // Cues share FIFO ordering with PCM, including within a render quantum.
      if (cur.cue !== undefined) {
        this.q.shift();
        this.port.postMessage({ cue: cur.cue });
        continue;
      }
      const k = Math.min(out.length - i, cur.length - this.off);
      out.set(cur.subarray(this.off, this.off + k), i);
      i += k; this.off += k;
      if (this.off >= cur.length) { this.q.shift(); this.off = 0; }
    }
    out.fill(0, i);
    const playing = i > 0;
    if (playing !== this.wasPlaying) { this.wasPlaying = playing; this.port.postMessage({ playing, contextTime: currentTime }); }
    return true;
  }
}
registerProcessor("pcm-player", PcmPlayer);
