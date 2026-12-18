# xplAIn: Theme & UI Guidelines

The design guide for the xplAIn web app. The design and branding system is **Sage**. Code is the source of truth: `apps/web/app/globals.css` (CSS variables) and `packages/ui/tokens.ts`, kept in step. The same system is saved as a Claude Design design system, **xplAIn Sage** (https://claude.ai/artifact/W8sjVzM9zq8iHqvjd8zdS9), with tokens, the brand book, the logo and live previews of the signature components; new canvases, decks and mockups should use it. When a token changes here, update that design system too.

## 1. Design principles
1. **Calm and botanical.** Sage-mist grounds, a leaf-green primary and soft, rounded shapes keep the chrome quiet so the luminous math videos stand out.
2. **Content is the hero.** Notes, equations and videos take the space. The chrome stays quiet.
3. **One clear action per screen.** Upload, Record, Generate, Watch. Everything else is secondary.
4. **Reassure, don't report.** Generation takes minutes, so say it's working, roughly how long is left and that it's fine to leave. Never show how it's built: no scene counts, step lists or retries, and never a bare spinner.
5. **Voice is personal.** Recording screens are intimate, focused and free of distractions.

## 2. Color

The app theme is **"Sage"**: a calm, botanical theme. Light is the default; dark (`[data-theme="dark"]`) uses deep forest surfaces and pale leaf accents. Values live in `packages/ui/tokens.ts` (`app`) and the CSS variables in `apps/web/app/globals.css`; keep the two in step. Token names are unchanged from the blue theme, so the primary is still called `accent.blue` even though it is green.

### Core palette (light, default)
| Token | CSS variable | Hex | Use |
|---|---|---|---|
| `bg.canvas` | `--bg-canvas` | `#EEF2EA` | Mist: app background, sidebar |
| `bg.surface` | `--bg-surface` | `#F8FAF5` | Paper: cards, sheets, composer |
| `bg.raised` | `--bg-raised` | `#E3E9DD` | Hover, inputs, quiet fills |
| `border.subtle` | `--border-subtle` | `#D5DDCE` | Hairline dividers and outlines |
| `text.primary` | `--text-primary` | `#18201A` | Ink: body and headings |
| `text.secondary` | `--text-secondary` | `#4A5A4C` | Moss: meta, hints |
| `text.muted` | `--text-muted` | `#56655A` | Placeholders; still ≥4.5:1 on canvas, surface and raised |

### Accents (light)
| Token | CSS variable | Hex | Meaning |
|---|---|---|---|
| `accent.blue` | `--accent-blue` | `#2F6B2F` | **Primary (leaf green)**: links, focus rings, selected states, brand tile. White text on it. |
| `cta` | `--cta` | `#1C211D` | **Ink pill**: the one big action per screen (Create lesson, Generate, Present). Text `onCta` `#F8FAF5`. |
| `chip` | `--chip` | `#D9F0C8` | **Mint**: active nav item, filter and tag pills. Text `onChip` `#24521F`. |
| `marker` | `--marker` | `#C8EB8A` | **Lime** highlighter swipe for "the current place" and key insights |
| `accent.teal` | `--accent-teal` | `#1E7A46` | Success, completed stages |
| `accent.yellow` | `--accent-yellow` | `#8A6500` | Warnings, "check this" |
| `accent.red` | `--accent-red` | `#C13A2E` | Errors, destructive actions, recording-live dot |
| `accent.green` | `--accent-green` | `#3E7B27` | Graph/simulation tags |

Tailwind exposes these as `bg-cta text-on-cta`, `bg-chip text-on-chip`, `text-blue`, etc.

Rules:
- **Ink for the one action, green for everything else.** Each screen has at most one `cta` pill. Leaf green handles links, focus and selection so it never competes with the CTA.
- **Elevation by tint, not shadow.** Canvas → surface → white for floating controls. Keep borders as hairlines; large radii do the separating.
- Use one accent per component. Use accents on text only at 16px+ or semibold weight.
- **Dark theme:** canvas `#101612`, surface `#19211B`, raised `#243027`, text `#EFF5EB`, leaf primary `#A6D99A`. Reserve lime `#C8EB8A` with ink text for the main action. Selected chips use moss `#30482F` with mint text `#D9F0C8`. Test every screen in both themes.
- **Videos keep their own palette.** Rendered Manim videos use the dark 3Blue1Brown-style colours in `tokens.ts` (`colors`), shared with `manim_kit`; the app theme doesn't change them.

## 3. Typography
| Role | Font | Size / line-height | Weight | Class |
|---|---|---|---|---|
| Display | **Geist** | 32/40 (mobile 28/36), −0.02em | 600 | `.t-display` |
| H1 | Geist | 22/28, −0.02em | 600 | `.t-h1` |
| H2 | Geist | 16/24, −0.01em | 600 | `.t-h2` |
| Body | Geist | 14.5/22 | 400 | (default) |
| Small | Geist | 13.5/20 | 400 | `.t-small` |
| Caption | Geist | 12/16, +0.5% tracking | 500 | `.t-caption` |
| Math / prompt text | **CMU Serif / KaTeX** | 24–28 / 36–40 | 400 | `font-serif` |
| Mono (counts, timers, links in pills) | Geist Mono | 12/16 | 500 | `font-mono` |

Both Geist faces load through `next/font/google` in `app/layout.tsx`.
- Render all math with KaTeX on web and `react-native-math-view` on mobile.
- Push-to-talk **prompt sentences use the serif at 24–28px**, centered, max 60ch, so they're easy to read aloud.

## 4. Spacing, shape, elevation
- **Spacing scale (4pt):** 4, 8, 12, 16, 24, 32, 48, 64. Screen padding is 16 on mobile and 24–32 on web.
- **Radius:** 8 for inputs, 16 for list rows, 20 for cards, sheets and modals, 22 for swatches and toasts, full (pill) for buttons, chips, nav items, the Present dock and the PTT button.
- **Elevation:** instead of heavy shadows, use surface color steps plus a 1px `border.subtle`. A 4px primary halo ring (`.glow-blue`) only for live states: recording, generating.
- **Grid:** web uses 12 columns with a 1200px max content width. The video player can go full-bleed.

## 5. Motion
- Durations: 120ms for micro (press), 200ms for standard, 320ms for page/sheet.
- Easing: `cubic-bezier(0.2, 0.8, 0.2, 1)`, a smooth ease-out like Manim's `smooth`.
- Signature moves: a *Write*-style stroke reveal on headings during onboarding, and equation morphs for stage transitions in the progress view. Use them sparingly.
- Respect `prefers-reduced-motion` and the OS reduce-motion setting by swapping to fades.

## 6. Key components

### Push-to-talk button (the signature component)
- 96px circle (mobile) or 80px (web), bottom-center, in the thumb zone.
- **Idle:** `bg.raised` with a mic icon in `accent.purple` and the label "Hold to read".
- **Pressed / recording:** scales to 1.08, fill `accent.yellow`, a red live dot, and a radial waveform ring driven by input level.
- **Released:** short check animation (teal) once the clip passes QC, or a red shake plus a specific reason ("Too quiet. Move closer.") if it fails.
- Haptics on press and release (mobile). Spacebar works as PTT on web.
- Minimum hold of 1s, so accidental taps show a hint instead of an error.

### Prompt card
- Large serif sentence. Words highlight in `accent.yellow` as the live STT matches them, giving karaoke-style feedback.
- Progress shown as "7 / 20", plus a thin progress bar. A per-sentence emotion tag (Curious, Excited, Calm) cues expressive reading.

### Upload dropzone
- Dashed `border.subtle` with a 20px radius that turns `accent.blue` on drag-over.
- Accepts PDF, images, DOCX and text. On mobile, there are also camera and files options.
- After upload, extracted problems appear as cards with a math preview and topic tags.

### Problem card
- Problem text (KaTeX preview, clamped to 3 lines), topic chips (colored by math accent), and a primary "Explain this" button.

### Composer toolbar
- One row at every width, in this order: attach, Chat / Video switch, video settings, send. Only the switch and send are filled; nothing in the toolbar is outlined.
- **Chat / Video switch** (`ModeSwitch` in `components/Composer.tsx`): a two-option pill radiogroup, `bg.raised` track, `bg.surface` selected option, labels only. New explanations start in Video. It only settles messages that don't say what they want: a request for text or a video always wins, in either mode. Chat hides the video settings.
- **Video settings** (`components/VideoOptions.tsx`): narrator, depth, style and examples behind one button that sums them up ("Vikram · Deep dive · Rigorous"). It drops the style, then the narrator, as the composer narrows. The proposal card and lesson page use the same menu from an outlined pill.

### Suggestions
- Example requests are plain `text.secondary` lines under the composer (`components/PromptList.tsx`), two columns where there's room, never outlined pills. Picking one fills the composer.
- In a chat, suggestions live inside the composer: one message that fits the conversation shows as `text.muted` text where the placeholder would be, with a small Tab key beside it ("Use" on touch). Tab completes it, up and down arrows or the refresh button show the others, typing completes a matching one, and Escape hides them so Tab moves on. They are written once per reply (`/api/chat/suggest`, `lib/useSuggestions.ts`). The same call decides whether "Make a video of this" appears under the reply: only when it explains something a video would make clearer, never under greetings, clarifying questions or one-line answers.

### Conversation
- Replies run the full width with no avatar or box; only the reader's own messages sit in a bubble. Videos are unboxed rows, and the one on screen has a lime `marker` ring on its thumbnail.
- Beside a video, past tutor conversations stay in the chat, in a fold-out box after the last message. Don't move them into a menu.

### Video proposal card
- Shown in a chat when someone asks for a video or a change to one (`components/VideoProposalCard.tsx`): title, suggestion toggles (mint `chip` with a check when on, hairline pill with a plus when off), the video settings pill, then one `cta` "Create video" and a ghost "Not now".
- Nothing is made until Create video is pressed. Only the latest proposal stays open; earlier ones collapse to a line.

### Generation progress
- One panel in the frame the video will play in (`components/VideoGrowing.tsx`): the Growing sprout, "Your video is growing", one plain line and a thin bar. Title, time left and Pause sit underneath.
- The line is one of four: Working out the explanation → Recording the narration → Drawing the animations → Putting it all together. Wording, percentages and time left come from `lib/videoProgress.ts`; don't write them anywhere else.
- Retries and overruns only say "Still growing. This one needs a little longer."
- Everywhere else (chat, library, Home) shows one short status from `videoStatusLine()`: "Growing · About 3 min left".

### Script check
- Off by default. Teachers turn on "Let me check the script first" when creating a video, or in Settings (`components/CheckScriptSwitch.tsx`); the choice is remembered.
- The script is one readable page edited in place (`components/ScriptCheck.tsx`), with one `cta` "Make the video".
- The only time we stop a teacher unasked is when the answer couldn't be confirmed. Then the page says why, in `accent.yellow`, and what's on screen can be edited too.

### Video player
- 16:9, black letterbox, custom controls in `bg.surface` at 80% opacity, subtitles on by default (Inter 18px with a background box).
- Chapters are the scenes, drawn as segments of the progress bar. Hovering or dragging shows the chapter title and time; the current title sits beside the clock. No separate chapter list under the video. "Regenerate this scene" sits in the overflow menu.
- "Ask a doubt" is a leaf green pill pinned directly under the video on the right, never inside the auto-hiding controls. In full screen it floats top right and stays visible.

### Buttons
| Variant | Style |
|---|---|
| Primary | `cta` ink pill, `onCta` text, 44px tall (mobile) / 36px (web) |
| Secondary | `bg.surface` pill with a `border.subtle` hairline, `text.primary` |
| Ghost | Text only, `accent.blue` (leaf green) |
| Destructive | `accent.red` outline, filled red only to confirm |

## 6a. Signature components (Sage)

These make xplAIn recognisable. Reuse them before inventing new patterns, and keep their grammar: ink grounds (`cta`) with lime (`marker`) for the active part, mint (`chip`) for labels, big soft radii, leaves for progress, graph paper where maths shows.

| Component | Where | Code |
|---|---|---|
| Sprout empty state | Every empty page | `components/ui.tsx` (`SproutArt`, `EmptyState`) |
| Chapter vine | Lesson page, explainer videos | `components/ChapterVine.tsx` |
| Leaf meter | Lesson rows on Home and Lessons | `components/LeafMeter.tsx` |
| Marks weight | Create lesson, syllabus unit headers | `app/topics/TopicList.tsx` (`MarksWeight`) |
| Lesson garden | Lesson overview | `components/LessonGarden.tsx` |
| Student ticket | Lesson sharing | `components/StudentTicket.tsx` |
| Narrator swatch | Default narrator | `components/PresetPicker.tsx` |
| Present dock | Present mode | `components/PresentDock.tsx` |
| Bloom toast | Video ready / failed, app-wide, dropping in from the top centre (`showBloom()` in `lib/toasts.ts`) | `components/BloomToast.tsx` |
| Thinking sprout | Chat, while a reply is being thought out: a seed grows two leaves and folds back beside a shimmering label that names the real step ("Reading your message…", "Reading notes.pdf…", "Thinking…", "Planning the video…"); also in the send button while busy | `components/ThinkingSprout.tsx` |
| Growing sprout | Any video being made: gains a leaf at each stage and ends in a bud | `components/GrowingSprout.tsx` |
| While it grows | Student topic page, while its video is made: steps as a vine, plus practice one question at a time | `app/s/study/[track]/[subject]/[chapter]/[topic]/WhileItGrows.tsx` |

Proposed next (designs on the "xplAIn green theme" canvas, not built yet): step ladder for worked examples, letterhead preview for school branding, seed prompts for the composer, sprout steps for onboarding, day & night theme switch, worksheet scanner for uploads.

## 7. Core screens & layout
1. **Onboarding:** 3 panels (Upload → Your voice → Watch it explained), each with a small looping Manim clip.
2. **Voice setup:** the prompt card is centered, PTT at the bottom, nothing else. There's a consent step first and a "Listen to your voice" preview at the end.
3. **Library (home):** tabs for Materials / Videos. On mobile, a floating "+ Upload". On web, a left sidebar for navigation.
4. **Material detail:** extracted problems list, each with "Explain this" and the options sheet (length: short/medium/deep; style: intuitive/rigorous).
5. **Generating:** the growing panel, where the video will play. No scene list.
6. **Watch:** player, transcript synced to playback below it, share/download.
7. **Settings:** voice (re-record, delete voice), theme, notifications, data and privacy.

8. **Profile dialog (`/welcome`):** first stop after sign-up. Teacher or student, then board and class, then the student ID. One `cta` per step.
9. **Student home (`/s`):** quick explanation is the highlight, with videos used this month (the Leaf meter fills as they're used). Below it: progress, then history. Teacher requests and new lessons sit on top. The sidebar has Home, Study and Library; My lessons and My doubts appear once a teacher enrols them.
   **Study (`/s/study`):** the student's own syllabus. Track pills switch between school and each exam; school subjects are a grouped dropdown (`components/CoursePicker.tsx`, shared with Create lesson), exam subjects are underlined tabs; chapters show a Leaf meter. A chapter lists its topics on the Chapter vine, where a leaf turns green once watched. A topic page has one `cta` (Create video or Watch), then two underlined tabs: Ask (the quick explanation chat, about this topic) and Practice.
10. **Students (`/students`):** the teacher's list. Add by student ID, filter by class.
11. **Textbooks & notes (`/textbooks`):** materials a lesson can be written from. Files and what was read come first, then the editable teaching style, details and sharing. In lessons, the script source picker (`components/ScriptSource.tsx`) always starts on "AI generated"; topics a material doesn't cover get a yellow icon and "Not in this material".

Navigation: the teacher and student apps share one frame (`AppFrame` in `components/AppShell.tsx`): a collapsible left sidebar with the `cta`, main links, quick explanation history and account. On phones it opens as a drawer from the top bar.

## 8. Voice & tone (UI copy)
- Friendly, curious and concise, matching the narration style. "Let's see why this works," not "Processing request."
- Errors say what happened and what to do: "That clip was a bit noisy. Try somewhere quieter?"
- Sentence case everywhere. Use no exclamation marks except on genuine celebrations (your first video finishing).

## 9. Accessibility
- WCAG 2.2 AA: 4.5:1 for body text, 3:1 for large text and UI elements. Visible 2px `accent.blue` (leaf green) focus rings.
- Touch targets of at least 44×44pt.
- PTT has an alternative tap-to-start/tap-to-stop mode for motor accessibility.
- Captions on all videos. Transcripts available. Math has an aria-label (the LaTeX source in spoken form).
- Never use color alone for status: pair it with an icon and a label.

## 10. Iconography & imagery
- Lucide icons, 1.75px stroke, 20/24px sizes, `text.secondary` by default.
- Illustrations are minimal Manim-style line art: geometric curves, vectors, grids. No mascots or stock photos.
- Empty states use the **Sprout**: a seedling that draws its stem and unfurls two leaves (`SproutArt` in `components/ui.tsx`), plus one line of copy and one CTA.
- The **leaf** (16×10, radius `10px 0 10px 0`) is the unit of progress and the botanical motif. The logo is the Spark tile: leaf-green square, white ×, lime spark.

## 11. Implementation notes
- Tokens are CSS variables in `globals.css`, exposed to Tailwind v4 through `@theme inline` (`bg-cta`, `bg-chip`, `text-blue`, …). Mirror any change in `packages/ui/tokens.ts` and the xplAIn Sage design system.
- Export the accent palette to `services/worker/manim_kit/theme.py` from the same token JSON, so app and video colors never drift.
- Start with a Storybook (web) and Expo component gallery for the PTT button, prompt card, progress stepper and player.
