# notesOver: Architecture Plan

## Context
Greenfield app (empty `/home/excel/Desktop/notesOver`). Users upload notes, questions and Q&A material. They clone their own voice by holding push-to-talk and reading prompted sentences aloud. They then get a 3Blue1Brown-style Manim video explaining the problem (graphs, simulations, derivations), narrated in their cloned voice with natural, expressive delivery.
Decisions: Expo + Next.js monorepo, everything AI via OpenRouter (one API key): LLMs for plan/script/codegen/vision, and **Gemini 3.8 Flash TTS** for voice cloning + narration (Flash Lite TTS for previews). ElevenLabs is kept as a swappable fallback behind a `TTSProvider` interface. **This deliverable is architecture only, with no code yet.**

## 1. System overview
```
[Expo app] [Next.js web] ──REST/WS──> [API: FastAPI] ──> Postgres (Supabase)
                                          │                Object storage (S3/R2)
                                          └─enqueue──> Redis queue
                                                         │
                                           [Render workers: Python + Manim + ffmpeg, Docker]
                                             ├─ OpenRouter (LLM)
                                             ├─ OpenRouter TTS (Gemini 3.8 Flash TTS, voice clone) [ElevenLabs optional]
                                             ├─ Forced aligner (WhisperX / stable-ts) → word timings
                                             └─ OCR/parsing (PDF/image → text+LaTeX)
```

## 2. Repo layout (Turborepo + pnpm, plus a Python workspace managed with uv)
```
apps/mobile      Expo (expo-router, expo-av/expo-audio for recording, expo-video player)
apps/web         Next.js App Router (MediaRecorder for push-to-talk, upload UI)
packages/shared  TS types generated from the API's OpenAPI spec, API client, zod schemas
packages/ui      Shared design tokens and components (Tamagui or NativeWind)
services/api     FastAPI: auth (Supabase JWT), uploads, jobs, voice, webhooks
services/worker  Pipeline: ingest → plan → script → TTS → manim → compose (RQ/Celery or Arq)
services/worker/manim_kit  Curated 3b1b-style helpers (theme, graph, vector field, sim templates)
infra/           docker-compose (api, worker, redis, postgres, minio), GPU-free Manim image
```

## 3. Core flows

### A. Voice enrollment (push-to-talk)
1. The client fetches about 15–25 phonetically diverse, emotionally varied prompt sentences (statements, questions, excitement, emphasis) from `GET /voice/prompts`.
2. While the user holds the PTT button, audio records. On release, the clip uploads as 44.1kHz mono to a presigned URL.
3. Per clip, the server runs quality checks: SNR/clipping/silence detection, plus a fast STT (Whisper) compared against the prompt text with a WER threshold. A failed clip is re-prompted.
4. Build the voice reference: pick the cleanest 10–30s (expressive, varied clips), denoise and loudness-normalize it, and store it as `reference_clip`. Depending on the model's API, either register it for a Gemini Voice Replication `voice_…` ID or send it per request in `input_references` (verify on the OpenRouter model page). Generate a test sample and let the user approve or re-record. For the ElevenLabs fallback, upload all clips (60–120s) to Instant Voice Clone.
5. Consent: record an explicit spoken consent sentence. Never clone a voice other than the user's own.

### B. Material ingestion
- PDF, images, text and DOCX upload to S3.
- Extraction: PDF text via pymupdf. Images and handwriting go to a vision LLM through OpenRouter, outputting Markdown + LaTeX.
- The LLM splits the content into discrete "problems" (question, given answer if any, topic tags). The user picks which problem to explain.

### C. Video generation pipeline (worker, each stage idempotent and cached)
1. **Plan** (LLM): a structured JSON `StoryPlan`: hook, intuition, formal steps, visual metaphors, and a list of scenes, each with `{goal, visual_type: graph|geometry|vector_field|simulation|equation_morph|number_line…, narration_beats}`.
2. **Script** (LLM): narration per scene in a 3b1b voice (conversational, curious, pauses), written with ElevenLabs expressiveness hints (punctuation, ellipses, emphasis words). Use ElevenLabs v3 audio tags where supported.
3. **TTS**: `TTSProvider.synthesize(text, voice, style_prompt)` per scene. The default is OpenRouter Gemini 3.8 Flash TTS (`tts.createSpeech`) with the user's cloned voice. Expressiveness comes from natural-language style direction per scene, e.g. "warm, curious, slow down and emphasize the key insight", plus the script's punctuation. For flow, keep the same style prompt and voice across scenes and include the previous sentence as context when the API allows. Use Flash Lite TTS for quick drafts.
4. **Alignment**: Gemini TTS doesn't return word timestamps, so run forced alignment (WhisperX or stable-ts, CPU is fine) of the known script against the audio to get word timings. The ElevenLabs fallback can use its native `with-timestamps` and skip this step.
5. **Manim codegen** (LLM): one `Scene` class per scene that imports `manim_kit`. Narration timing is injected as a `BEATS` dict so animations sync: `self.wait_until(beat("derivative"))`, with `run_time` set from the word timings. Each scene's duration is fixed to its audio length.
6. **Render + repair loop**: sandboxed container (no network, CPU/time limits), render at `-ql` first. On an exception, feed the traceback and code back to the LLM and retry up to N=3. Fallback: a simpler template scene (equation + narration) so the job never fails as a whole.
7. **Visual QA** (optional): sample frames, run a vision LLM check for overlaps and off-screen text, and fix.
8. **Final render** at 1080p60. ffmpeg concatenates scenes, muxes the audio, adds loudness normalization and burned/soft subtitles from the alignment data.
9. Upload the MP4 and HLS output, then notify the client via WebSocket/push (Expo Notifications).

Model routing through OpenRouter is configurable per stage (`PLAN_MODEL`, `CODEGEN_MODEL`, `VISION_MODEL`, `TTS_MODEL`, `TTS_DRAFT_MODEL`), plus `TTS_PROVIDER=openrouter|elevenlabs`. The default is a strong coding model for codegen and a cheaper one for parsing.

## 4. manim_kit (key to quality)
- 3b1b theme: dark background, blue/yellow/teal palette, CMU Serif/LaTeX, consistent fonts.
- Templates: `FunctionPlot`, `AreaUnderCurve`, `TangentLine`, `VectorField2D`, `PhysicsSim` (projectile, spring, pendulum via numeric integration plus updaters), `MatrixTransform`, `ProbabilityTree`, `EquationDerivation` (TransformMatchingTex steps), and `Pi-creature-free` original character-free layouts.
- A safe-layout helper prevents overlaps (`arrange`, `to_edge`, frame bounds check).
- Generated code is restricted to an allowlisted API surface. The LLM receives the kit docs as context.

## 5. Data model (Postgres)
`users`, `voice_profiles(user_id, provider, provider_voice_id, reference_clip_url, status, consent_clip)`, `voice_clips`, `materials(file, extracted_md)`, `problems(material_id, text, answer, tags)`, `videos(problem_id, status, stage, plan_json, cost, url)`, `scenes(video_id, idx, narration, audio_url, timings, code, render_attempts, status)`.

## 6. API surface
`POST /uploads/presign`, `POST /materials`, `GET /materials/:id/problems`, `GET /voice/prompts`, `POST /voice/clips`, `POST /voice/clone`, `POST /videos {problem_id, style, length}`, `GET /videos/:id` (+ `WS /videos/:id/events` for stage progress), `POST /videos/:id/scenes/:idx/regenerate`.

## 7. Cross-cutting
- **Security**: Manim runs untrusted LLM code, so use a separate container with gVisor/Firecracker, no network, read-only FS except the output directory, and an AST import allowlist.
- **Cost/latency**: cache by hash for each stage. A 3–5 min video takes about 3–8 min to render on CPU. Scale workers horizontally. Track per-video cost (LLM tokens + TTS chars).
- **Privacy**: voice data is encrypted, the user can delete it (which also deletes the stored reference clip and any provider-side voice), and the consent record is kept. Check the provider's consent and data terms for voice replication.
- **Observability**: Sentry, structured logs per job stage, and Langfuse for LLM traces.

## 8. Milestones
1. Pipeline CLI: problem text → narrated MP4 (Gemini TTS prebuilt voice + forced alignment).
2. Voice enrollment + clone, using the user's voice in the pipeline.
3. API + queue + storage, docker-compose.
4. Next.js web: upload, enroll, watch.
5. Expo app: same flows, plus push notifications.
6. Quality: manim_kit expansion, visual QA, scene regeneration/editing.

## Verification (once built)
- Golden set of about 20 problems (calculus, physics, linear algebra, probability), tracking the render success rate (target >95% after the repair loop) and A/V sync drift (<150ms).
- Voice: a blind listening check of the clone against the original (Gemini 3.8 Flash TTS vs ElevenLabs bake-off), and STT round-trip WER on generated narration.
- E2E: on web and an Expo dev build, enroll a voice → upload a PDF → pick a problem → receive the video notification → play it.
