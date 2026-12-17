// Run from repo root after installing tests/ui dependencies. No account or AI calls.
// Uses real React player, CSS, KaTeX, microphone, PCM worklet and video playback.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const web = path.resolve(__dirname, "../../apps/web");

async function run() {
  const video = require("node:child_process").execFileSync("ffmpeg", [
    "-loglevel","error","-f","lavfi","-i","color=navy:s=320x180:d=30","-c:v","libvpx","-f","webm","pipe:1"
  ]);
  const css = await require("postcss")([require("@tailwindcss/postcss")({base:web})])
    .process(fs.readFileSync(web+"/app/globals.css"), { from:web+"/app/globals.css" });
  const script = await require("esbuild").build({
    absWorkingDir:web, bundle:true, write:false, jsx:"automatic", tsconfig:"tsconfig.json",
    define:{"process.env":"{}","process.env.NODE_ENV":'"production"'},
    stdin:{resolveDir:web, loader:"tsx", contents:`
      import { createRoot } from "react-dom/client";
      import { Player } from "./components/Player";
      createRoot(document.querySelector("main")).render(<Player compact video={{id:"demo", url:"/video.webm", title:"Lesson", scenes:[{title:"Speed",duration:30,narration:"Speed"}]}} />);
    `},
    plugins:[{name:"mock-live",setup(build){
      build.onResolve({filter:/^@google\/genai$/},()=>({path:"live",namespace:"mock"}));
      build.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:`
        export const Modality={}, Type={};
        export class GoogleGenAI {
          live = {connect: async ({callbacks}) => {
            window.emit = callbacks.onmessage;
            window.draw = (name,args) => emit({ toolCall:{functionCalls:[{name,args,id:crypto.randomUUID()}]} });
            window.speak = seconds => emit({serverContent:{modelTurn:{parts:[{inlineData:{data:btoa("a".repeat(seconds*48000))}}]}}});
            return {sendToolResponse:r=>window.response=r,sendRealtimeInput(){},sendClientContent:r=>window.sent=r,close(){}};
          }}
        }`}));
    }}],
  });
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN, args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
  // Chromium loads worklet scripts outside page.route.
  const server = require("node:http").createServer((req,res)=>{
    const file = path.basename(req.url.split("?")[0]);
    if (!["mic-capture.js","pcm-player.js"].includes(file)) return res.writeHead(404).end();
    res.writeHead(200,{"Content-Type":"text/javascript"}).end(fs.readFileSync(web+"/public/worklets/"+file));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  try {
    const page = await browser.newPage({viewport:{width:960,height:850}});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", e=>errors.push(e.message));
    page.on("pageerror",console.error);
    let chats = [];
    await page.route("**/*", async route=>{
      const req=route.request(), url=new URL(req.url()).pathname;
      const send=(contentType,body)=>route.fulfill({contentType,body});
      if(url==="/") return send("text/html",'<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><main></main><script src="/test.js"></script>');
      if(url==="/test.js") return send("text/javascript",Buffer.from(script.outputFiles[0].contents));
      if(url==="/style.css") return send("text/css",css.css);
      if(url==="/video.webm") return send("video/webm",video);
      if(url.startsWith("/worklets/")) return send("text/javascript",fs.readFileSync(web+"/public"+url));
      if(url.includes("/fonts/")) return route.fulfill({path:path.resolve(web,"../../node_modules/katex/dist/fonts",path.basename(url))});
      if(url.endsWith("/history") && req.method()==="POST") chats=req.postDataJSON().chats;
      return route.fulfill({json:{chats,maxSeconds:240}});
    });
    const button=name=>page.getByRole("button",{name,exact:true});
    const board=page.locator(".tutor-board");
    const shot=async name=>{if(process.env.BOARD_SHOTS) await board.screenshot({path:process.env.BOARD_SHOTS+"/"+name+".png"});};
    // Optional replay of a local Gemini Live event capture, without API credentials.
    if (process.env.BOARD_CAPTURE) await page.addInitScript(()=>{
      window.AudioWorkletNode = class extends AudioWorkletNode {
        constructor(ctx,name,...args) {
          super(ctx,name,...args);
          if (name === "pcm-player") this.port.addEventListener("message",({data})=>{
            if (data.playing) window.firstPCM ??= data.contextTime;
          });
        }
      };
      window.AudioContext = class extends AudioContext {
        constructor(options){ super(options); window.audioClock = this; }
      };
    });
    await page.goto("http://127.0.0.1:"+server.address().port+"/");
    await button("Ask a doubt").click();
    await page.waitForFunction(()=>!!window.emit || document.querySelector("[role=alert]")); if(await page.locator("[role=alert]").count()) throw Error(await page.locator("[role=alert]").innerText());
    await page.waitForFunction(()=>!!window.emit);
    if (process.env.BOARD_CAPTURE) {
      const events=JSON.parse(fs.readFileSync(process.env.BOARD_CAPTURE,"utf8"));
      const expected=[];
      let duration=0;
      for (const e of events) {
        for(const f of e.toolCall?.functionCalls||[]) if(f.name!=="resume_video") expected.push(duration);
        for(const p of e.serverContent?.modelTurn?.parts||[]) if(p.inlineData) duration+=Buffer.from(p.inlineData.data,"base64").length/48000;
      }
      assert.ok(expected.length && duration);
      await page.evaluate(events=>{
        window.observed=[];
        let previous;
        new MutationObserver(()=>{
          const current=document.querySelector(".tb-paper [aria-current] > div");
          if(current && current!==previous) {
            requestAnimationFrame(()=>observed.push(audioClock.currentTime));
            previous=current;
          }
        }).observe(document.body,{childList:true,subtree:true});
        for (const event of events) emit(event);
      },events);
      await page.waitForFunction(n=>observed.length>=n,expected.length,{timeout:duration*1000+5000});
      const times=await page.evaluate(()=>observed.map(t=>t-firstPCM));
      console.log("PCM cue offsets",expected,"Rendered offsets",times);
      assert.ok(times.every((t,i)=>Math.abs(t-expected[i])<0.15));
      await page.waitForTimeout(300);
      await shot("live-"+path.basename(process.env.BOARD_CAPTURE,".json"));
      assert.deepEqual(errors,[]);
      return;
    }
    await page.evaluate(()=>{
      draw("show_math",{latex:"v = u + at",caption:"Constant acceleration",highlight:"at"});
      speak(1.5);
      draw("show_math",{latex:"v = 0 + 10 \\times 2",highlight:"10",caption:"Substitute the acceleration"});
      speak(.4);
    });
    await board.waitFor();
    assert.equal(await board.locator("article").count(),1);
    await board.locator("article").nth(1).waitFor();
    await shot("math");
    await button("Previous step").click();
    assert.equal(await board.locator("article").count(),1);
    await button("Go live").click();
    await page.evaluate(()=>{
      draw("focus_step",{step:1,highlight:"u",caption:"Starting speed"});
      speak(2);
      draw("show_note",{note:"Never reveal this"});
      speak(.3);
    });
    await board.getByText("Starting speed").waitFor();
    await page.evaluate(()=>emit({serverContent:{interrupted:true}}));
    await page.evaluate(()=>{
      draw("show_graph",{fresh:true,xLabel:"Time (s)",yLabel:"Speed (m/s)",points:[{x:0,y:0},{x:1,y:10},{x:2,y:20}],threshold:15,focus:2,caption:"Speed increases by 10 m/s each second"});
      speak(.4);
    });
    await board.getByRole("slider").waitFor();
    await board.getByRole("slider").press("ArrowRight");
    assert.match(await board.locator("output").innerText(),/20/);
    await shot("graph");
    await page.setViewportSize({width:375,height:812});
    await shot("phone");
    await button("View video").click();
    await button("Show board").click();
    await page.evaluate(()=>{
      draw("show_flow",{fresh:true,steps:["Read price","Below ₹100?"],yes:"Buy",no:"Wait",focus:2});
      speak(.3);
    });
    await button("Wait").click();
    await shot("flow");
    assert.equal(await button("Wait").getAttribute("aria-pressed"),"true");
    await button("Explain #5").click();
    assert.match(await page.evaluate(()=>JSON.stringify(sent)),/step 5/);
    await page.evaluate(()=>draw("show_graph",{points:[]}));
    assert.ok(await page.evaluate(()=>response.functionResponses[0].response.error));
    await button("Resume").click();
    await page.waitForFunction(()=>!document.querySelector("video").paused);
    await page.locator("summary").click();
    await page.getByText("Review board").first().click();
    await page.getByRole("dialog").getByText("Constant acceleration").waitFor();
    await button("Close board").click();
    assert.equal(chats[0].lines.filter(l=>l.board).length,5);
    assert.doesNotMatch(JSON.stringify(chats),/Never reveal/);
    assert.deepEqual(errors,[]);
    console.log("Tutor board browser checks passed");
  } finally {server.close(); await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
