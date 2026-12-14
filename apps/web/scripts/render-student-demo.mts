import { writeFile, access } from "node:fs/promises";
import { speakWithPreset } from "../lib/server/tts";
import { presetById } from "../lib/presets";
import scenes from "../components/studentDemo.json" with { type: "json" };

// Run from apps/web with node --env-file=.env --import tsx scripts/render-student-demo.mts.
// Delete a scene's MP3 to re-record it. Only the public script goes to the voice provider.
const voice = presetById("enin-f")!;
for (const [id, , script] of scenes) {
  const file = 'public/student-demo/' + id + '.mp3';
  if (await access(file).then(() => true, () => false)) continue;
  console.log(id);
  const audio = await speakWithPreset(script, voice.voice, voice.instructions + " Speak directly to one student in a relaxed conversational tone. Keep a consistent moderate pace.");
  await writeFile(file, audio);
}
