// Run from the repo root with tests/ui dependencies installed.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

async function run() {
  const script = await require("esbuild").build({
    bundle:true, write:false, jsx:"automatic",
    stdin:{resolveDir:process.cwd(), loader:"tsx", contents:`
      import { createRoot } from "react-dom/client";
      import { TutorBoard } from "./apps/web/components/TutorBoard";
      const root = createRoot(document.querySelector("main"));
      const steps = [{kind:"show_note",note:"Distance"}];
      const cues = [0];
      window.renderBoard = () => root.render(<TutorBoard steps={steps} replay
        recording={{src:"/audio.wav",cues,end:5}} onClose={()=>{}} />);
      renderBoard();
    `}, tsconfig:"apps/web/tsconfig.json"
  });
  const browser = await chromium.launch({args:["--autoplay-policy=no-user-gesture-required"]});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    const wav = Buffer.alloc(44+6*16000);
    wav.write("RIFF"); wav.writeUInt32LE(wav.length-8,4);
    wav.write("WAVEfmt ",8); wav.writeUInt32LE(16,16);
    wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
    wav.writeUInt32LE(8000,24); wav.writeUInt32LE(16000,28);
    wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34);
    wav.write("data",36); wav.writeUInt32LE(wav.length-44,40);
    await page.route("http://localhost/**",route=>route.fulfill(route.request().url().endsWith(".wav")
      ? {contentType:"audio/wav",body:wav} : {contentType:"text/html",body:"<main></main>"}));
    await page.goto("http://localhost/");
    await page.addScriptTag({content:script.outputFiles[0].text});
    await page.waitForFunction(()=>document.querySelector("audio")?.currentTime>1);
    await page.evaluate(()=>window.renderBoard());
    await page.waitForFunction(()=>document.querySelector("audio").paused || document.querySelector("audio").currentTime>2);
    const audio = page.locator("audio");
    assert.equal(await audio.evaluate(el=>el.paused),false);
    await page.getByRole("button",{name:"Pause"}).click();
    assert.equal(await audio.evaluate(el=>el.paused),true);
    await page.getByRole("button",{name:"Play",exact:true}).click();
    await page.getByRole("button",{name:"Replay"}).waitFor();
    assert.equal(await audio.evaluate(el=>el.paused),true);
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
