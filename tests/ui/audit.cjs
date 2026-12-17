// Start npm run dev:local, then npm install --prefix tests/ui and npm test --prefix tests/ui.
// Uses demo accounts only. Point CHROME_BIN at Chrome or install Playwright Chromium.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const baseURL = "http://127.0.0.1:3000";
const run = async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  const failures = [];
  try {
    for (const role of process.argv.slice(2).length ? process.argv.slice(2) : ["teacher","student","admin"]) {
      const p = await browser.newPage({baseURL, viewport:{width:375,height:812}});
      p.setDefaultTimeout(45000);
      const by = (role,name) => p.getByRole(role,{name,exact:typeof name === "string"});
      const btn = name => by("button",name);
      const text = name => p.getByText(name,{exact:true});
      const go = async path => { await p.goto(path,{timeout:90000}); await p.locator("main h1").first().waitFor(); };
      const width = w => p.setViewportSize({width:w,height:w===1366?850:812});
      const check = async label => {
        // Measure the settled UI, not a partially transparent frame of the opening transition.
        await p.evaluate(async () => {
          await document.fonts.ready;
          await Promise.allSettled(document.getAnimations().filter(a => a.effect?.getTiming().iterations === 1
            && a.playState === "running" && a.effect.getComputedTiming().endTime < 1000).map(a => a.finished));
        });
        await p.addScriptTag({path:require.resolve("axe-core/axe.min.js")});
        const issues = await p.evaluate(async()=>{
          const result = await axe.run({exclude:[["nextjs-portal"]]}, {runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}});
          const errors = result.violations.map(v=>[v.id,v.nodes.length,v.nodes[0].target,v.nodes[0].failureSummary]);
          if(document.documentElement.scrollWidth>innerWidth) errors.push("Page overflow");
          return errors;
        });
        console.log(label,issues.length?issues:"OK");
        if(issues.length) failures.push(label);
      };
      const test = async (name,fn) => {
        try { await fn(); console.log("PASS", name); }
        catch(e){ failures.push(name); console.error(name,String(e).slice(0,500),p.url(),(await p.locator("main").innerText({timeout:1500}).catch(()=>"")).slice(0,320)); }
      };
      if(role==="student"){
        await p.goto("/");
        await check("Landing");
        await p.route("**/api/health",r=>r.fulfill({json:{worker:false,openrouter:true}}));
      }
      await p.goto("/login?switch=1");
      await btn("Demo "+role).click();
      await p.waitForURL(u=>u.pathname!=="/login",{timeout:90000});
      if(role==="teacher"){
        await test("Editor and worksheet",async()=>{
          await btn("Worksheet").waitFor();
          await text("No playback link created").waitFor();
          await p.getByText(/Assigned students · 1/).waitFor();
          assert.match(await p.locator("main").innerText(),/0 of 1 lesson videos ready/);
          await check("Lesson overview");
          let requests=0;
          await p.route("**/api/lessons/*/exports",r=>r.fulfill({json:++requests===1?{id:"test",status:"queued"}:{id:"test",status:"failed",error:"Worker offline"}}));
          await p.route("**/api/exports/test",r=>r.fulfill({json:{id:"test",status:"queued"}}));
          await btn("Worksheet").click();
          const box=by("checkbox",/^Include all of/).first();
          await box.waitFor();
          await box.press("Space");
          assert.equal(await box.isChecked(),false);
          const disclosure=p.getByRole("dialog").locator("summary").first();
          assert(await disclosure.locator("..").evaluate(e=>e.open));
          await disclosure.press("Space");
          assert.equal(await box.isChecked(),false);
          await box.press("Space");
          await width(1366);
          await check("Worksheet controls");
          await p.getByText(/Preview took too long/).waitFor();
          await btn("Retry preview").click();
          await text("Worker offline").waitFor();
          assert(await box.isChecked());
          await p.keyboard.press("Escape");
          assert(await btn("Worksheet").evaluate(e=>e===document.activeElement));
          await by("link","Preview as student").click();
          await p.locator("main").getByText(/Student preview ·/).waitFor();
          await p.getByText(/A cyclist travels/).first().waitFor();
          await check("Student preview");
          await by("textbox",/Your answer/).fill("8 m/s");
          await btn("Check answer").click();
          await text("Correct.").waitFor();
          await btn(/Show solution to question/).click();
          await p.getByText(/Divide the total distance/).waitFor();
          await by("link","Exit preview").click();
          await by("link","Present").click();
          await btn(/^Step picker/).click();
          await p.getByRole("menu").waitFor();
          await check("Present");
          await p.keyboard.press("Escape");
          assert(await btn(/^Step picker/).evaluate(e=>e===document.activeElement));
        });
        await test("Chapter keyboard and scope",async()=>{
          await width(375);
          await go("/lessons/new?board=cbse&grade=10&subject=mathematics");
          const first=by("checkbox",/Add all topics and subtopics in Real Numbers/);
          await first.waitFor();
          await check("Chapters mobile");
          await width(1366);await check("Chapters desktop");await width(375);
          assert.match(await btn(/^Real Numbers/).innerText(),/12 videos/);
          await first.press("Space");
          await by("link","Review lesson details").waitFor();
          for(const key of ["Tab","Tab","Tab","Shift+Tab","Shift+Tab","Shift+Tab"]){
            await p.keyboard.press(key);
            await p.waitForTimeout(350);
            assert(await p.evaluate(()=>{
              const el=document.activeElement,r=el.getBoundingClientRect();
              return el!==document.body && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
            }),"Focused control hidden");
          }
          await by("checkbox",/Add all topics and subtopics in Polynomials/).press("Space");
          await btn("Keep Real Numbers").click();
          assert(await first.isChecked());
          await btn(/^Real Numbers/).click();
          await check("Expanded chapter");
          await by("link","Review lesson details").click();
          await check("Selected chapter");
          await width(320);
          await check("Narrow lesson form");
          assert(await by("checkbox","Add separate worked examples with solutions").isChecked());
          assert(await by("checkbox","Use examples in narration").isVisible());
          await by("checkbox","Add separate worked examples with solutions").uncheck();
          await by("checkbox","Use examples in narration").check();
          let payload;
          await p.route("**/api/lessons",r=>{
            if(r.request().method()!=="POST")return r.continue();
            payload=r.request().postDataJSON();
            return r.fulfill({status:409,json:{error:"Please retry lesson creation."}});
          });
          await btn("Create lesson").click();
          await text("Please retry lesson creation.").waitFor();
          assert.equal(payload.selection.length,12);
          assert.equal(payload.settings.examples,true);
          assert(await first.isChecked());
          await width(375);
        });
        for(const [path,ready] of [["/app",by("link","Create lesson").first()],["/library",by("tab",/^Uploads/)],["/voice",btn(/^Use .+, /).first()],["/settings",text("School branding").last()],["/branding",text("Sample worksheet with school branding")],["/textbooks/new",text("Add and read")],["/students",text("Add students")]]){
          await test(path,async()=>{
            await go(path);await ready.waitFor();
            if(path==="/branding")await ready.click();
            await check(path);
          });
        }
      }
      if(role==="student"){
        await test("Outage and draft",async()=>{
          const input=by("textbox","Message");
          await input.fill("What is velocity?");
          await text("Video rendering unavailable. Your draft is here.").waitFor();
          assert(await btn("Send video request").isDisabled());
          await btn("Switch to Chat").click();
          assert.equal(await input.inputValue(),"What is velocity?");
          assert(await btn("Send chat message").isEnabled());
          await check("Chat fallback");
          await by("radio","Video").click();
          await p.route("**/api/health",r=>r.fulfill({json:{worker:true,openrouter:true}}));
          await btn("Check again").click();
          await p.locator('[aria-label="Send video request"]:enabled').waitFor();
          assert.equal(await input.inputValue(),"What is velocity?");
        });
        await test("Study setup",async()=>{
          await go("/s/study");
          // A fresh demo account already has a school track. The setup form appears only without one.
          if (await p.locator('[data-tour="chapters"]').count()) {
            await check("Configured school syllabus");
            return;
          }
          await by("radio","CBSE").waitFor();
          await check("Profile in Study");
          await p.getByText("CBSE",{exact:true}).first().click();
          await by("textbox","Class").fill("9");
          let posted;
          await p.route("**/api/profile",r=>{
            if(r.request().method()!=="POST")return r.continue();
            posted=r.request().postDataJSON();return r.fulfill({json:{role:"student"}});
          });
          await Promise.all([p.waitForNavigation(),btn("Save and return to Study").click()]);
          assert.equal(posted.board,"cbse");assert.deepEqual(posted.grades,[9]);
          assert.equal(new URL(p.url()).pathname,"/s/study");
        });
        await test("Doubts to exercise",async()=>{
          await width(320);await go("/s/doubts");
          await p.locator("main").getByRole("link",{name:"My lessons"}).click();
          await by("link",/Demo lesson/).first().click();
          await btn("Check answer").waitFor();
          const prev=await btn("Previous step").boundingBox(),next=await btn("Next step").boundingBox();
          assert.equal(prev.y,next.y);
          await check("Exercise");
        });
        for(const path of ["/s/account","/s/library"])await test(path,async()=>{
          await go(path);
          if(path.endsWith("account"))await by("textbox","Your name").waitFor();
          else await p.locator('#tab-videos[aria-selected="true"]').waitFor();
          await check(path);
        });
      }
      if(role==="admin"){
        await width(320);
        await test("Sections and filters",async()=>{
          await btn(/All sections/).click();
          await check("Admin menu");
          await by("navigation","Admin").getByRole("link",{name:"Users",exact:true}).click();
          await text("Filters and sort · 0 active").click();
          await by("combobox","Show").selectOption("active");
          await btn("Apply").click();
          await text("Filters and sort · 1 active").waitFor();
          await check("Accounts");
        });
        await test("Video results",async()=>{
          await go("/admin/videos");await by("link","Jump to video results").click();
          assert(p.url().endsWith("#video-results"));await check("Videos");
        });
        await test("Organization disclosure",async()=>{
          await go("/admin/orgs");assert(!await btn("Create organization").isVisible());
          await text("New organization").click();await btn("Create organization").waitFor();await check("Organizations");
        });
        await test("Invite instructions",async()=>{
          await p.route("**/api/admin/invites",r=>r.fulfill({json:{created:1}}));
          await go("/admin/invites");await p.locator("textarea").first().fill("test@example.invalid");
          await btn("Create invites").click();await btn("Copy sign-in instructions").waitFor();
          await p.context().grantPermissions(["clipboard-read","clipboard-write"],{origin:baseURL});
          await btn("Copy sign-in instructions").click();
          await text("Instructions copied.").waitFor();
          assert.match(await p.evaluate(()=>navigator.clipboard.readText()),/login/);
          await check("Invites");
        });
        await test("Audience confirmation",async()=>{
          let sent;
          await p.route("**/api/admin/announcements",r=>{sent=r.request().postDataJSON();return r.fulfill({json:{ok:true}})});
          await go("/admin/announcements");
          await by("textbox","Title").fill("UI check");
          const send=btn("Send announcement");
          assert(await send.isDisabled());await by("radio","Everyone").check();
          await check("Announcement draft");
          let message;
          p.once("dialog",async d=>{message=d.message();await d.dismiss()});
          await send.click();assert.match(message,/Everyone/);assert(!sent);
          await by("radio","Specific people").check();
          await p.locator("textarea").first().fill("test@example.invalid");
          p.once("dialog",d=>d.accept());await send.click();
          await text("Choose who should receive this announcement.").waitFor();
          assert.equal(sent.audience,"users");
        });
        await test("Audit labels",async()=>{
          await go("/admin/audit");await text("Signed in").first().waitFor();
          await check("Audit entries");await width(1366);await check("Desktop admin");
        });
      }
      await p.close();
    }
  } finally { await browser.close(); }
  assert.deepEqual(failures,[]);
};
run().catch(e=>{console.error(e);process.exitCode=1});
