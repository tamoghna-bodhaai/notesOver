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
      import { LessonVideo } from "./components/LessonVideo";
      createRoot(document.querySelector("main")).render(<LessonVideo token="student" itemId="demo" title="Lesson" />);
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
    let chats = [], recording;
    await page.route("**/*", async route=>{
      const req=route.request(), url=new URL(req.url()).pathname;
      const send=(contentType,body)=>route.fulfill({contentType,body});
      if(url==="/") return send("text/html",'<meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><main></main><script src="/test.js"></script>');
      if(url==="/test.js") return send("text/javascript",Buffer.from(script.outputFiles[0].contents));
      if(url==="/style.css") return send("text/css",css.css);
      if(url.endsWith("/tutor/video")) return route.fulfill({json:{id:"demo",scenes:[{title:"Speed",duration:30,narration:"Speed"}]}});
      if(url==="/api/share/student/items/demo") return send("video/webm",video);
      if(url.startsWith("/worklets/")) return send("text/javascript",fs.readFileSync(web+"/public"+url));
      if(url.startsWith("/chalk/")) return route.fulfill({path:path.join(web,"public/chalk",path.basename(url))});
      if(url.includes("/fonts/")) return route.fulfill({path:path.resolve(web,"../../node_modules/katex/dist/fonts",path.basename(url))});
      // A chat with no drawings is saved as plain JSON, without audio.
      if(url.endsWith("/history") && req.method()==="POST" && req.headers()["content-type"].includes("json")) chats=req.postDataJSON().chats;
      else if(url.endsWith("/history") && req.method()==="POST") {
        const form = await new Response(req.postDataBuffer(),{headers:req.headers()}).formData();
        chats=JSON.parse(form.get("history")).chats;
        const pcm=Buffer.from(await form.get("pcm").arrayBuffer());
        assert.ok(pcm.length && pcm.length%2===0);
        chats[0].audioSeconds=pcm.length/48000;
        recording=require("node:child_process").execFileSync("ffmpeg",["-v","error","-f","s16le","-ar","24000","-ac","1","-i","pipe:0","-c:a","libopus","-f","ogg","pipe:1"],{input:pcm});
      }
      if(url.endsWith("/history") && new URL(req.url()).searchParams.has("audio")) {
        const offset=Number(req.headers().range?.match(/bytes=(\d+)/)?.[1] || 0);
        return route.fulfill({status:206,contentType:"audio/ogg",headers:{"Accept-Ranges":"bytes","Content-Range":`bytes ${offset}-${recording.length-1}/${recording.length}`},body:recording.subarray(offset)});
      }
      return route.fulfill({json:{chats,maxSeconds:240}});
    });
    const button=name=>page.getByRole("button",{name,exact:true});
    const board=page.locator(".tutor-board");
    const shot=async name=>{if(process.env.BOARD_SHOTS) await board.screenshot({animations:"disabled",path:process.env.BOARD_SHOTS+"/"+name+".png"});};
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
      const offsets=[];
      let duration=0;
      for (const e of events) {
        for(const f of e.toolCall?.functionCalls||[]) if(f.name!=="resume_video") offsets.push(duration);
        for(const p of e.serverContent?.modelTurn?.parts||[]) if(p.inlineData) duration+=Buffer.from(p.inlineData.data,"base64").length/48000;
      }
      assert.ok(offsets.length && duration);
      const accepted=await page.evaluate(events=>{
        window.observed=[];
        let previous;
        new MutationObserver(()=>{
          const current=document.querySelector(".tb-paper [aria-current] > div");
          if(current && current!==previous) {
            requestAnimationFrame(()=>observed.push(audioClock.currentTime));
            previous=current;
          }
        }).observe(document.body,{childList:true,subtree:true});
        const accepted=[];
        for (const event of events) {
          emit(event);
          if(event.toolCall) for(const f of response.functionResponses)
            if(f.name!=="resume_video") accepted.push(!!f.response.ok);
        }
        return accepted;
      },events);
      const expected=offsets.filter((_,i)=>accepted[i]);
      assert.ok(expected.length);
      await page.waitForFunction(n=>observed.length>=n,expected.length,{timeout:duration*1000+5000});
      const times=await page.evaluate(()=>observed.map(t=>t-firstPCM));
      console.log("PCM cue offsets",expected,"Rendered offsets",times);
      assert.ok(times.every((t,i)=>Math.abs(t-expected[i])<0.15));
      await page.waitForTimeout(950);
      const name=path.basename(process.env.BOARD_CAPTURE,".json");
      await shot("live-"+name);
      if(process.env.BOARD_REOPEN){
        await button("Resume").click();
        await page.waitForTimeout(500);
        await page.reload();
        await page.locator("summary").filter({hasText:"Board history"}).click();
        await page.locator(".tb-thumb").first().waitFor();
        await page.locator("details").filter({hasText:"Board history"}).getByRole("button").first().click();
        const review=page.getByRole("dialog");
        await review.getByRole("button",{name:"Replay"}).waitFor({timeout:12000});
        await page.waitForTimeout(1000);
        if(process.env.BOARD_SHOTS) await review.screenshot({path:process.env.BOARD_SHOTS+"/saved-"+name+".png"});
        await button("Close board").click();
      }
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
    await page.locator("summary").filter({hasText:"Tutor conversations"}).click();
    await page.getByText("Review board").first().click();
    await page.getByRole("dialog").getByText("Constant acceleration").waitFor();
    await button("Close board").click();
    assert.equal(chats[0].lines.filter(l=>l.board).length,5);
    assert.doesNotMatch(JSON.stringify(chats),/Never reveal/);
    assert.deepEqual(errors,[]);
    // Two failures from the classroom: a first answer with no tool, then a
    // spoken follow-up that would otherwise leave the previous example visible.
    await page.evaluate(()=>delete window.emit);
    await button("Ask a doubt").click();
    await page.waitForFunction(()=>!!window.emit);
    await page.locator("#tutor-typed").fill("Give me a different example than the current one.");
    await button("Send").click();
    await page.evaluate(()=>{
      emit({serverContent:{outputTranscription:{text:"A share at 80 with a strike of 50."}}});
      speak(.15);
    });
    await board.getByText(/A share at 80/).waitFor();
    await page.evaluate(()=>{
      draw("show_note",{note:"A farmer and bakery agree on wheat prices."});
      speak(.2);
    });
    await board.getByText(/farmer and bakery/).waitFor();
    await page.evaluate(()=>{
      emit({serverContent:{inputTranscription:{text:"Can you give me another "}}});
      emit({serverContent:{inputTranscription:{text:"example?"}}});
      emit({serverContent:{outputTranscription:{text:"A coffee shop buys beans."}}});
      speak(.2);
    });
    await board.getByText(/coffee shop/).waitFor();
    assert.doesNotMatch(await board.innerText(),/farmer|bakery/);
    await page.evaluate(()=>{
      draw("show_example",{setup:"Coffee beans at a fixed price",outcomes:["Price rises → shop saves money","Price falls → shop pays more"]});
      speak(.3);
    });
    await board.getByText(/shop saves money/).waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await page.evaluate(()=>document.fonts.check("600 30px BoardHand")));
    await shot("beans");
    await page.setViewportSize({width:960,height:850});
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.evaluate(()=>{
      draw("show_example",{setup:"Coffee beans @ ₹100/kg",
        sketch:["ellipse 80 32 40 9","line 40 32 32 98 128 98 120 32","yellow label 80 65 Beans"],outcomes:["At ₹120 → 120 − 100 = ₹20 saved","At ₹80 → 100 − 80 = ₹20 extra"]});
      speak(.3);
    });
    await board.getByText(/saved/).first().waitFor();
    assert.equal(await board.locator(".tb-result").count(),2);
    assert.equal(await board.locator(".tb-result").first().textContent(),"₹20");
    assert.equal(await board.locator(".tb-sketch").count(),1);
    assert.equal(await board.locator(".tb-ring path").first().evaluate(el=>getComputedStyle(el).animationName),"none");
    await shot("chalk-coffee");
    await page.setViewportSize({width:375,height:812});
    await shot("sketch-mobile");
    await button("Previous step").click();
    await board.getByText(/shop saves money/).waitFor();
    assert.equal(await board.locator("article").count(),1);
    await button("Previous step").click();
    await board.getByText(/farmer and bakery/).waitFor();
    await button("Go live").click();
    await board.getByText(/Coffee beans @/).waitFor();
    await board.locator(".tb-sketch ellipse").waitFor();
    await page.evaluate(()=>{
      draw("show_note",{fresh:true,note:"A river flows from mountains to the sea.",
        sketch:["line 5 45 28 10 51 45","blue curve 28 30 116 60 80 100","blue line 10 100 150 100","label 80 110 Sea"]});
      speak(.3);
    });
    await board.getByText("Sea",{exact:true}).waitFor();
    assert.equal(await board.locator(".tb-sketch ellipse").count(),0);
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.setViewportSize({width:960,height:850});
    await page.evaluate(()=>{
      draw("show_note",{fresh:true,note:"Ball above ground",sketch:["line 10 100 150 100","circle 80 20 10"]});
      speak(.9);
      draw("focus_step",{step:5,caption:"Ball falls",note:"Ground contact",sketch:["line 10 100 150 100","circle 80 90 10"],compare:true,focus:2});
      speak(1);
    });
    await board.getByText("Ball above ground").waitFor();
    await page.waitForFunction(()=>{
      const y=Number(document.querySelector(".tb-sketch > g:not(.tb-ghost) circle")?.getAttribute("cy"));
      return y>20 && y<90;
    });
    await board.locator('.tb-sketch circle[cy="90"]').waitFor();
    assert.equal(await board.locator(".tb-ghost circle").getAttribute("cy"),"20");
    await button("Previous step").click();
    await board.getByText("Ball above ground").waitFor();
    await button("Go live").click();
    await board.getByText("Ground contact").waitFor();
    await button("Resume").click();
    assert.deepEqual(errors,[]);
    // Simulate reopening this video with the saved server response.
    await page.waitForFunction(()=>!document.querySelector("video").paused);
    await page.getByText("Saving tutor audio…").waitFor({state:"hidden"});
    assert.equal(chats[0].lines.at(-1).board.kind,"focus_step");
    await page.reload();
    await page.getByText("Transcript",{exact:true}).waitFor();
    await page.locator("summary").filter({hasText:"Board history"}).click();
    await page.locator(".tb-thumb circle").first().waitFor();
    if (process.env.BOARD_SHOTS) await page.locator("details").filter({hasText:"Board history"}).screenshot({path:process.env.BOARD_SHOTS+"/history.png"});
    await page.getByRole("button",{name:/Ball above ground/}).click();
    const review=page.getByRole("dialog");
    await review.getByText("Ball above ground").waitFor();
    await review.getByRole("button",{name:"Pause",exact:true}).click();
    const range=review.getByRole("slider",{name:"Seek explanation"});
    const jump=async t=>range.evaluate((input,value)=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,value);
      input.dispatchEvent(new Event("input",{bubbles:true}));
    },t);
    await jump(1.29);
    await page.waitForFunction(()=>Math.abs(Number(document.querySelector("dialog[open] .tb-sketch > g:not(.tb-ghost) circle")?.getAttribute("cy"))-55)<1);
    await jump(.1);
    await review.getByText("Ball above ground").waitFor();
    await review.getByRole("combobox").selectOption("2");
    assert.equal(await review.locator("audio").evaluate(a=>a.playbackRate),2);
    await review.getByRole("button",{name:"Play",exact:true}).click();
    await review.getByRole("combobox").selectOption("0.75");
    assert.equal(await review.locator("audio").evaluate(a=>a.playbackRate),.75);
    await review.locator('.tb-sketch circle[cy="90"]').waitFor();
    await button("Replay").click();
    await review.getByText("Ball above ground").waitFor();
    await review.locator('.tb-sketch circle[cy="90"]').waitFor();
    await button("Close board").click();
    await page.locator("summary").filter({hasText:"Tutor conversations"}).click();
    await page.locator("li").filter({hasText:"Ball falls"}).getByRole("button",{name:"Review board"}).click();
    const saved = page.getByRole("dialog");
    await saved.getByText("Ground contact").waitFor();
    await saved.locator('.tb-sketch circle[cy="90"]').waitFor();
    await button("Previous step").click();
    await saved.getByText("Ball above ground").waitFor();
    await button("Next step").click();
    await saved.locator('.tb-sketch circle[cy="90"]').waitFor();
    await button("Close board").click();
    assert.deepEqual(errors,[]);
    // Legacy history contains drawings but no recording or sample offsets.
    delete chats[0].audioSeconds;
    for(const l of chats[0].lines) delete l.sample;
    await page.reload();
    await page.locator("summary").filter({hasText:"Board history"}).click();
    await page.getByRole("button",{name:/Ball above ground/}).click();
    await review.getByText("Ground contact").waitFor();
    assert.equal(await review.locator("audio").count(),0);
    await button("Close board").click();
    assert.deepEqual(errors,[]);
    // A half-typed doubt must outlast the 20 s idle limit; clearing it starts the clock again.
    await page.evaluate(()=>delete window.emit);
    await button("Ask a doubt").click();
    await page.waitForFunction(()=>!!window.emit);
    await page.evaluate(()=>speak(.2));
    await page.locator("#tutor-typed").fill("why does");
    await page.waitForTimeout(22500);
    assert.equal(await page.locator("#tutor-typed").inputValue(),"why does");
    await page.locator("#tutor-typed").fill("");
    await page.locator("#tutor-typed").waitFor({state:"detached",timeout:23000});
    // No microphone: the doubt can still be typed.
    await page.evaluate(()=>{
      delete window.emit;
      navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException("blocked","NotAllowedError");};
    });
    await button("Ask a doubt").click();
    await page.waitForFunction(()=>!!window.emit);
    await page.getByText(/can.t use your microphone/).waitFor();
    await page.locator("#tutor-typed").fill("Why is it zero?");
    await button("Send").click();
    assert.match(await page.evaluate(()=>JSON.stringify(sent)),/Why is it zero/);
    assert.ok(await button("Mute").isDisabled());
    assert.deepEqual(errors,[]);
    // resume_video straight after an answer must not cut the learner off; after "got it" it closes.
    await page.evaluate(()=>{
      emit({serverContent:{outputTranscription:{text:"Because the speeds cancel. Does that make sense?"}}});
      speak(.3);
      draw("resume_video",{});
      emit({serverContent:{turnComplete:true}});
    });
    await page.waitForTimeout(1800);
    await page.locator("#tutor-typed").fill("Okay, got it, thanks");
    await button("Send").click();
    await page.evaluate(()=>{
      emit({serverContent:{outputTranscription:{text:"Great, back to the video!"}}});
      speak(.3);
      draw("resume_video",{});
    });
    await page.locator("#tutor-typed").waitFor({state:"detached"});
    await page.waitForFunction(()=>!document.querySelector("video").paused);
    assert.deepEqual(errors,[]);
    console.log("Tutor board browser checks passed");
  } finally {server.close(); await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
