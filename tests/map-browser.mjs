// Isolated visual regression harness. Each scene gets an empty Chrome profile.
import {createBriefHandler,applyDomainRules} from "../server.mjs";
import {createServer} from "node:http";
import {mkdtemp,rm,mkdir,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {once} from "node:events";
const scenes="projects projects-phone home-first home home-phone home-flow home-saved guide guide-phone loading intake studio phone analysis tooltip clarify mind missing unclear confirmed awaiting blockers inferred excluded tree tree-missing selected expanded verified mobile large shared restaurant sparse commerce tablet exercise".split(" ");
scenes.push("cloud","password","demo-login","match-client","demo-phone","agreement","guest","guest-phone");
function fixture(scene){
  let title="Shop website",industry="E-commerce",features=["Product catalogue","Shopping cart","Checkout","Order tracking"],optional=["Gift cards","Product reviews"];
  if(scene==="large"){
    title="Event platform";
    industry="General";
    features=["Event directory","Guest registration","Ticketing","Venue map","Speaker profiles","Event filtering","Exhibitor profiles","Calendar","Guest support","Networking","Live streaming","Attendee feedback","Reminders","Workshop bookings","Wait lists","Event reports"];
    optional=features.map(f=>f+" preferences");
  }
  if(scene==="restaurant"||scene==="tablet"){
    title="Restaurant website";industry="Hospitality";
    features=["Seasonal menu","Table reservations","Opening hours","Gallery"];optional=["Gift vouchers"];
  }
  if(scene==="sparse"||scene==="exercise"){
    title="Studio website";industry="General";features=["Portfolio <b>gallery</b>"];optional=[];
  }
  if(scene==="shared"){
    title="Training centre";industry="Education";features=["Manage teachers","Search teachers","Course details","Course format"];
  }
  const request="I need a website with "+features.join(", ")+". Make it modern. Launch ASAP. No online payments.";
  const analysis=applyDomainRules({title,industry,projectType:"Website",summary:title,deadline:{status:"unclear",quote:"ASAP",prompt:"When should we launch?"},
    findings:[...features,"modern","ASAP","No online payments"].map(quote=>({quote,label:quote==="ASAP"?"Deadline":quote==="modern"?"Visual style":quote,kind:quote.startsWith("No ")?"excluded":features.includes(quote)?"confirmed":"unclear",start:request.indexOf(quote)})),
    questions:[],suggestions:optional,technicalDecisions:[],pages:[]},request);
  return {request,analysis,domain:"",type:"Website",answers:[],approvals:[],edited:null,previousEdits:""};
}

async function sceneTest(name,entry){
  const assert=(c,m)=>{if(!c)throw Error(m)};
  const pause=()=>new Promise(r=>setTimeout(r,110));
  const frame=document.createElement("iframe");
  frame.style="border:none;width:100%;height:100%;display:block";
  if(["mobile","phone","guide-phone","home-phone","projects-phone","demo-phone","guest-phone"].includes(name))frame.style.width="390px";
  document.body.append(frame);
  if(entry){
    assert(localStorage.length===0,"occupied");
    localStorage.setItem("briefready.recent.v1",JSON.stringify([entry]));
  }
  const accountScene=["cloud","password","demo-login","match-client","demo-phone","agreement"].includes(name);
  await new Promise(resolve=>{frame.onload=resolve;frame.src=name==="match-client"?"/home/review.html?fixture=account#match=12345678-1111-1111-1111-123456789abc":accountScene?"/?fixture=account":name.startsWith("guide")?"/?guide=scopemap":name.startsWith("home")?"/":"/#request";});
  if(accountScene){
    const find=s=>frame.contentDocument.querySelector(s);
    const click=s=>find(s).click();
    const until=async f=>{for(let i=0;i<25;i++){if(f())return;await pause();}throw Error("Timed out "+f);};
    if(name==="match-client"){
      await until(()=>find(".client-review textarea"));
      assert(!find("#workspace-nav"),"isolated client");
      find(".client-review textarea").value="By May 5";click(".client-review button");
      await until(()=>find(".client-review p").textContent.includes("Replies sent"));
      return "client answers";
    }
    await until(()=>find("#auth-form")&&!find("#auth-form").hidden);
    click("#workspace-nav [data-panel=account-panel]");
    if(name.startsWith("demo-")){
      const fits=s=>find(s).scrollWidth<=find(s).clientWidth+1;
      assert(fits("#account-panel"),"login fits");
      find("#account-panel").close();
      click("#workspace-nav [data-panel=templates-panel]");click("#demo-login");
      await until(()=>find("#logout")?.textContent==="Leave demo");
      click("#workspace-nav [data-panel=recent-panel]");
      assert(find("#project-import").hidden&&find(".project-open"),"private demo");
      click(".project-open");await pause();click("#journey");
      find(".tool-content textarea").value="Call on Monday";click(".tool-content button:nth-of-type(3)");
      assert(find(".history-card").textContent.includes("Monday"),"memory");
      find(".tool-content input[type=date]").value="2030-03-31";click(".tool-content button");
      assert(JSON.parse(sessionStorage.getItem("br.demo")).some(p=>p.due==="2030-03-31"),"deadline");
      assert(!localStorage.getItem("briefready.recent.v1"),"guest isolated");
      assert(fits("#project-tools"),"project history fits");
      click(".tool-content button:nth-of-type(2)");
      await until(()=>find('input[aria-label="Local date and time"]')?.value==="2030-03-31T09:00");
      return "demo, history and planning";
    }
    find("#login-email").value="sample@example.com";
    if(name==="password"){
      click("#auth-register");find("#login-password").value="fixture-only";
      click("#auth-submit");await until(()=>find("#account-note").textContent.includes("confirmation"));
      find("#login-password").value="fixture-only";click("#auth-submit");
      await until(()=>find("#account-note")?.textContent.includes("Signed in"));
      assert(!sessionStorage.getItem("br.account").includes("fixture-only"),"no password saved");
      return "signup and password login";
    }
    click("#auth-options summary");click("#auth-link");
    click("#auth-submit");await until(()=>!find("#login-code").hidden);
    find("#login-code").value="123456";click("#auth-submit");
    await until(()=>find("#account-note")?.textContent.includes("Signed in"));
    assert(!find("#bring-projects").hidden&&!find("#home-projects .project-row"),"no automatic upload");
    frame.contentWindow.confirm=()=>true;click("#bring-projects");click(".library-row .text-button");
    await until(()=>find("#sync-status").textContent==="Saved to cloud");
    click("#project-import");
    assert(find(".project-open").textContent.includes("Shop website"),"imported");
    assert(JSON.parse(localStorage.getItem("briefready.recent.v1")).length===1,"original remains local");
    click(".project-open");await pause();
    if(name==="agreement"){
      const owner=frame.contentWindow;
      const open=async()=>{
        click("#approval-nav");
        await until(()=>find("#tools-body .primary")?.textContent.includes("· v"));
      };
      const issue=async()=>{
        click("#tools-body input[type=checkbox]");await until(()=>find("#tools-body .primary:enabled"));click("#tools-body .primary");
        await until(()=>find("#tools-body input[readonly]"));
        return find("#tools-body input[readonly]").value;
      };
      const client=document.createElement("iframe");
      document.body.append(client);client.style="width:390px;height:850px";
      const cf=s=>client.contentDocument.querySelector(s);
      const downloadRecord=async(win,button)=>{
        let file,fileName;
        const create=win.URL.createObjectURL,click=win.HTMLAnchorElement.prototype.click;
        try{
          win.URL.createObjectURL=blob=>{file=blob;return create.call(win.URL,blob);};
          win.HTMLAnchorElement.prototype.click=function(){fileName=this.download;};
          button.click();
          assert(fileName?.endsWith(".txt"),"agreement file");
          return await file.text();
        }finally{win.URL.createObjectURL=create;win.HTMLAnchorElement.prototype.click=click;}
      };
      const visit=async url=>{
        const target=new URL(url);target.searchParams.set("fixture","account");
        target.searchParams.set("visit",Math.random());
        await new Promise(resolve=>{client.onload=resolve;client.src=target.href;});
        await until(()=>cf(".agreement"));
        assert(!cf("#workspace-nav"),"standalone review");
      };
      const submit=async reject=>{
        await until(()=>cf("fieldset"));
        const doc=client.contentDocument;
        assert(doc.documentElement.scrollWidth<=390,"client phone overflow");
        const sign=cf("input[autocomplete=name]");
        sign.value="Demo client";sign.dispatchEvent(new Event("input",{bubbles:true}));
        assert(cf("form button").disabled,"blocked empty approval");
        doc.querySelectorAll("fieldset").forEach((row,i)=>row.querySelector(reject&&!i?"[value=reject]":"[value=accept]").click());
        assert(cf("form button").disabled,"consent or reason required");
        if(reject){
          cf("textarea").value="Change the first item";cf("textarea").dispatchEvent(new Event("input",{bubbles:true}));
        }else cf("input[type=checkbox]").click();
        cf("form button").click();await until(()=>cf(".agreement-result"));
        assert(cf(".agreement-result").textContent.includes(reject?"Changes requested":"Approved"),"receipt");
      };
      owner.location.hash="preview";await pause();await open();
      const first=await issue();await visit(first);await submit(true);
      click("#tools-body .actions .secondary");
      await until(()=>find("#tools-body .rejected"));
      assert(find("#tools-body").textContent.includes("Change the first item")&&!find("#tools-body").textContent.includes("Use in ScopeGuard"),"rejection preserved");
      find("#project-tools").close();
      const edit=async text=>{
        find("#draft").value+=text;find("#draft").dispatchEvent(new owner.Event("input"));
        await pause();await until(()=>find("#sync-status").textContent==="Saved to cloud");
      };
      await edit("\nAgreed revision");await open();
      const second=await issue();assert(second!==first,"new token");
      await visit(second);await until(()=>cf("fieldset"));
      assert(cf(".snapshot").textContent.includes("Agreed revision"),"revision visible");
      find("#project-tools").close();await edit("\nLater edit");
      await submit(false);
      const receipt=await downloadRecord(client.contentWindow,cf(".agreement-result button"));
      assert(receipt.includes("Agreed revision")&&!receipt.includes("Later edit"),"client record contents");
      await visit(second);await until(()=>cf(".agreement p")?.textContent.includes("already answered"));
      await open();await until(()=>find(".history-card .primary"));
      assert(find("#tools-body").textContent.includes("draft has changed"),"stale copy warning");
      assert(await downloadRecord(owner,find(".agreement-result button"))===receipt,"owner and client record match");
      click(".history-card .primary");await until(()=>owner.location.hash==="#changes");
      await until(()=>find("#impact details pre"));
      assert(find("#impact details pre").textContent.endsWith("Agreed revision"),"baseline frozen");
      assert(find("#draft").value.endsWith("Later edit"),"working edits preserved");
      return "owner to phone client, reject, revise, approve, block replay, ScopeGuard baseline";
    }
    frame.contentWindow.location.hash="questions";await pause();
    click("#match-open");await until(()=>find(".tool-content input[type=checkbox]"));
    click(".tool-content button");
    await until(()=>find(".history-card input[readonly]")).catch(e=>{throw Error(e.message+" "+find("#tools-body")?.textContent);});
    assert(find(".history-card input").value.includes("/home/review.html#match="),"private review URL");
    await fetch("/fixture-answer",{method:"POST"});
    click(".tool-content > button:nth-of-type(2)");
    await until(()=>find(".history-card blockquote"));
    click(".history-card button");
    assert(find("#questions details[open] textarea").value==="May 5 2030","review before confirmation");
    return "simulated email, cloud import, link and reply";
  }
  const doc=frame.contentDocument,w=frame.contentWindow,$=s=>doc.querySelector(s),all=s=>[...doc.querySelectorAll(s)];
  const click=s=>$(s).click();
  if(name.startsWith("guest")){
    click("#workspace-nav [data-panel=account-panel]");
    const panel=$("#account-panel");
    assert(panel.open&&$("#auth-form").hidden&&$("#demo-entry").hidden,"no login forms");
    assert(all(".guest-options button:disabled").length===2,"coming soon");
    assert(panel.scrollWidth<=panel.clientWidth+1,"guest options fit");
    assert(!w.performance.getEntriesByType("resource").some(r=>r.name.includes("/api/account")),"no account requests");
    click("#guest-continue");
    assert(!panel.open&&!$("#request").hidden,"guest can start");
    click("#workspace-nav [data-panel=account-panel]");
    return "guest only";
  }
  if(name.startsWith("projects")){
    const library=()=>click('#workspace-nav [data-panel="recent-panel"]');
    const saved=()=>JSON.parse(localStorage.getItem("briefready.recent.v1"));
    for(const client of ["CityCare","Hope"]){
      library();click("#project-create");$("#project-name").value=client+" website";$("#project-client").value=client;
      $("#project-form").requestSubmit();await pause();
      assert(!$("#draft-project").hidden,"draft opened");
      click("#load-hospital");click("#analyze");await pause();
      assert(w.location.hash==="#review","analysed");
    }
    const [one,two]=saved();
    assert(one.id!==two.id && one.analysis.findings[0].uid!==two.analysis.findings[0].uid,"cross-project IDs");
    library();
    const search=$("#project-search");
    search.value="CityCare";search.dispatchEvent(new w.Event("input"));
    assert(all(".project-open").length===1,"client search");
    const press=label=>all(".library-row button").find(b=>b.textContent===label).click();
    press("Archive");assert(!$(".project-open"),"archive");
    $("#archive-filter").value="archived";$("#archive-filter").dispatchEvent(new w.Event("change"));
    press("Restore");$("#recent-panel").close();library();await pause();
    assert(all(".project-open").length===2,"restore");
    assert($("#recent-panel").scrollWidth<=$("#recent-panel").clientWidth+1,"overflow");
    return "projects";
  }
  if(name.startsWith("home")){
    if(!entry){
      assert(!$("#request").hidden && $("#home").hidden && all("#start-tools button").length===4,"new visitor");
      if(name==="home-first")return "new visitor";
      click(".brand");await pause();
    }
    assert(!$("#home").hidden && all(".shortcuts button").length===6,"home");
    if(!entry){
      assert(!$("#home-projects .project-row")&&$(".empty-projects")&&$("#home-next").hidden&&$(".shortcuts").hidden,"no sample projects or attention prompts");
      assert(!$("#project-options .project-row"),"no sample shortcuts");
      click("#load-hospital");await pause();click("#analyze");await pause();click(".brand");await pause();
      assert(!$("#home-projects .project-row")&&$("#home-next").hidden,"example never becomes personal work");
      click(".welcome [data-create]");
      $("#project-name").value="My new shop";$("#project-form").requestSubmit();await pause();
      assert($("#draft-project").textContent.includes("My new shop"),"new draft");
      click(".brand");await pause();
      assert(!$(".water-level")&&!$(".project-metrics")&&$(".shortcuts").hidden,"draft has no invented stats");
      return "empty dashboard and draft";
    }
    assert($("#home-projects .project-row"),"project list");
    const tank=$(".water-level"),fill=tank.querySelector("i");
    assert(tank&&all(".project-metrics button").length===2,"live project metrics");
    const actual=tank.style.getPropertyValue("--level");
    assert(!tank.getAnimations({subtree:true}).length,"reduced motion");
    for(const percent of [0,65,100]){
      tank.style.setProperty("--level",percent+"%");
      for(const animation of tank.getAnimations({subtree:true}))if(animation.animationName==="fill-level")animation.finish();
      assert(Math.abs(fill.getBoundingClientRect().height-tank.clientHeight*percent/100)<1.1,"wave height "+percent);
    }
    tank.style.setProperty("--level",actual);
    assert(doc.documentElement.scrollWidth<=w.innerWidth+1,"dashboard fits");
    click(name==="home-phone"?'[data-theme="dark"]':'[data-theme="light"]');
    if(name==="home-saved"){
      const [q,m]=all(".project-metrics strong").map(el=>el.textContent);
      click(".project-metrics button:last-child");await pause();
      assert($('[data-open="missing"][aria-pressed="true"] [data-count]').textContent===m,"missing details match");
      assert($("#clarity").textContent===actual,"readiness matches");
      click(".brand");await pause();click(".project-metrics button");await pause();
      assert(!$("#questions-panel").hidden&&$("#open-total").textContent===q,"question count matches");
      click(".brand");await pause();
      click("#art-mode");assert(!$(".project-art svg"),"optional 3D art");click("#art-mode");
      click("#home-projects .change-art");
      assert(all("#art-options button").length===41,"icon library");
      click('#art-options button[aria-label="coffee"]');
      assert($("#home-projects .project-art").dataset.icon==="coffee","selected icon");
      click("#home-projects .project-row");await pause();
      $("#draft").dispatchEvent(new w.Event("change"));
      click(".brand");await pause();
      assert($("#home-projects .project-art").dataset.icon==="coffee","saved icon");
      click("#home-projects .change-art");click("#art-reset");
      assert($("#home-projects .project-art").dataset.icon==="shopping","auto icon");
      $("#display-name").value="Aditya";
      $("#display-name").dispatchEvent(new w.Event("input"));
      assert($("#home-title").textContent.includes("Aditya"),"personal greeting");
    }
    if(name==="home-flow"){
      click("#home-theme");assert(doc.documentElement.classList.contains("dark"),"home theme");
      const file=new w.DataTransfer();
      file.items.add(new w.File(["New gym website"],"gym.txt",{type:"text/plain"}));
      $("#text-file").files=file.files;$("#text-file").dispatchEvent(new w.Event("change"));
      for(let i=0;i<20&&$("#request").hidden;i++)await pause();
      assert($("#message").value==="New gym website"&&!$("#request").hidden,"file intake");
      click(".brand");await pause();
      click("#home-new");await pause();
      assert(!$("#request").hidden && !$("#message").value,"new request");
      click(".brand");await pause();
      click("[data-panel=rate-panel]");$("#hours").value=20;$("#rate").value=750;
      $("#rate").dispatchEvent(new w.Event("input",{bubbles:true}));
      assert($("#total").value.includes("15,000"),"estimate");$("#rate-panel").close();
      for(const id of ["questions","preview","sync","checks","chat-launch","approval"]){
        click('[data-action="'+id+'"]');click("#project-options button");await pause();
        assert(!$("#review").hidden,"review "+id);
        if(id==="checks"||id==="sync"){assert($("#tool").open,id);$("#tool").close();}
        if(id==="chat-launch")assert(!$("#chat").hidden,id);
        if(id==="approval"){
          assert($("#project-tools").open,"approval desk");
          click(".preview-client");assert($(".client-preview form")&&!$(".client-preview button.primary:enabled"),"read-only client preview");
          $(".client-preview").close();$("#project-tools").close();
        }
        if(id==="questions"||id==="preview")assert(w.location.hash==="#"+id,id);
        click(".brand");await pause();
      }
    }
    await pause();
    assert(doc.documentElement.scrollWidth<=w.innerWidth+1,"home overflow");
    return "home "+w.innerWidth;
  }
  const action=label=>all("#wording button").find(b=>b.textContent===label).click();
  const phrase=()=>all("#source-message mark").find(m=>/ASAP|soon/.test(m.textContent));
  if(name.startsWith("guide")){
    const guide=$("#guide"),picker=$("#guide-picker");
    assert(guide.open&&picker.value==="scopemap","direct guide link");
    const visible=()=>assert(guide.scrollWidth<=guide.clientWidth+1&&$("#guide-content").scrollWidth<=$("#guide-content").clientWidth+1,"guide overflow");
    let shared;
    Object.defineProperty(w.navigator,"clipboard",{value:{writeText:async url=>{shared=url;}}});
    click("#guide-share");await pause();
    assert(shared===w.location.origin+"/?guide=scopemap","public guide link");
    for(const option of picker.options){
      picker.value=option.value;picker.dispatchEvent(new w.Event("change"));
      const shot=$("#guide-image");
      if(!shot.complete)await new Promise((resolve,reject)=>{
        shot.onload=resolve;shot.onerror=()=>reject(Error("Missing screenshot "+shot.src));
      });
      visible();
      assert($("#guide-image").naturalWidth>0&&all("#guide-steps li").length===3,"topic illustration and steps");
    }
    click("#guide-next");await pause();
    assert(!guide.open&&!w.location.search,"done");
    click("#load-hospital");click("#analyze");await pause();
    click('a[href="#questions"]');await pause();
    click('.topbar [data-panel="guide"]');
    click("#guide-index button:nth-child(5)");
    assert($("#guide-steps").textContent.includes("Copy unanswered"),"copy guidance");
    click("#guide-shot");assert($("#guide-zoom").open,"enlarge");
    click("#guide-zoom button");click("#guide .guide-head form button");await pause();
    assert(!guide.open&&w.location.hash==="#questions"&&!$("#questions-panel").hidden,"return to project");
    click('.topbar [data-panel="guide"]');
    if(name==="guide")click("#guide-back");
    await pause();visible();return "11 topics";
  }
  if(name==="loading"){
    let stream;
    let sent;
    w.fetch=async(_,opts)=>{
      sent=JSON.parse(opts.body).request;
      return new w.Response(new w.ReadableStream({start(c){stream=c;}}),{headers:{"Content-Type":"application/x-ndjson"}});
    };
    $("#message").value="Test bakery site hello@example.com";
    $("#message").dispatchEvent(new w.Event("input"));
    click("#privacy-toggle");
    click("#analyze");await pause();
    assert(sent==="Test bakery site [EMAIL_1]"&&$("#privacy-toggle").disabled,"masked payload");
    assert($("#analyze").disabled&&$("#analyse-label").textContent.endsWith("…"),"single word");
    const push=data=>stream.enqueue(new w.TextEncoder().encode(JSON.stringify(data)+"\n"));
    push({event:"switch",reason:"busy"});await pause();
    assert($("#analyse-label").textContent==="High demand…","busy");
    await new Promise(resolve=>setTimeout(resolve,1650));
    assert($("#analyse-label").textContent==="Switching models…","switching");
    push({error:"Test error"});stream.close();await pause();
    assert(!$("#analyze").disabled&&$("#analyse-label").textContent==="Analyse"&&$("#request-error").textContent==="Test error","reset");
    return "loading";
  }
  if(["studio","phone","intake"].includes(name)){
    click('[data-panel="settings-panel"]');
    click('[data-theme="light"]');
    click("#settings-mask");
    $("#settings-panel").close();
    assert($("#privacy-toggle").getAttribute("aria-pressed")==="true","mask sync");
    click("#theme-toggle");
    assert(doc.documentElement.classList.contains("dark")&&localStorage.getItem("br.theme")==="dark","quick dark");
    click("#theme-toggle");
    assert(!doc.documentElement.classList.contains("dark")&&$('[data-theme="light"]').getAttribute("aria-pressed")==="true","quick light");
    $("#message").value="Contact hello@example.com";
    click("#privacy-toggle");
    assert(!$("#settings-mask").checked&&localStorage.getItem("br.mask")==="false","quick unmask");
    click("#privacy-toggle");await pause();
    assert($("#settings-mask").checked&&!$("dialog[open]")&&!$("#privacy")&&localStorage.getItem("br.mask")==="true","quick mask");
    click('[data-panel="settings-panel"]');
    assert($("#safe-preview").textContent.includes("[EMAIL_1]"),"mask preview");
    $("#settings-panel").close();
    if(name==="intake"){
      click("#load-sample");await pause();return "intake";
    }
  }
  if(entry)click("#recent-shortcuts button");
  else {click("#load-hospital");click("#analyze");}
  await pause();
  assert(!$("#review").hidden,"analysis");
  if(["studio","phone"].includes(name)){
    const press=(selector,label)=>all(selector+" button").find(b=>b.textContent===label).click();
    w.fetch=async(url,opts)=>{
      const task=JSON.parse(opts.body).task;
      return {ok:true,json:async()=>({answer:"Check availability",question:"Who confirms?",items:[{kind:"Addition",text:"Live slots",quote:"Live slots"}]})};
    };
    assert($("#chat").hidden&&!$("#chat-launch").hidden,"closed initially");
    click("#chat-launch");
    $("#ask-text").value="Can I start?";
    $("#ask-text").dispatchEvent(new w.Event("input"));
    click("#chat-send");await pause();
    click("#chat-close");click("#chat-launch");
    assert($("#thread").textContent.includes("Check availability"),"chat retained");
    assert(($("#chat").offsetWidth===w.innerWidth)===(name==="phone"),"chat dimensions");
    click("#chat-close");
    click("#chat-launch");
    click("#chat-size");await pause();
    if(name==="phone")assert($("#chat").offsetHeight<w.innerHeight*.7,"phone half screen");
    else assert($("#chat").offsetWidth>=w.innerWidth-20,"desktop full screen");
    click("#chat-size");await pause();
    assert($("#thread").textContent.includes("Check availability"),"resize preserves chat");
    const originalFetch=w.fetch;
    w.fetch=async()=>new w.Response(new w.ReadableStream({start(c){
      c.enqueue(new w.TextEncoder().encode(JSON.stringify({event:"switch",reason:"timeout"})+"\n"));
    }}),{headers:{"Content-Type":"application/x-ndjson"}});
    $("#ask-text").value="What next?";
    $("#ask-text").dispatchEvent(new w.Event("input"));click("#chat-send");await pause();
    assert($("#thread").textContent.includes("Switching models"),"switch announced");
    click("#chat-send");await pause();assert($("#thread").textContent.includes("Reply stopped"),"stop");
    w.fetch=originalFetch;press("#thread","Retry");await pause();
    assert($("#thread .chat-reply:last-child").textContent.includes("Check availability"),"retry");
    click("#chat-close");
    click("#open-brief");await pause();click("#checks");
    $("#tool-body textarea").value="Staff can edit profiles";
    press("#tool-body","Add draft");press("#tool-body","Approve criterion");
    assert($("#draft").value.includes("Staff can edit profiles"),"criteria exported");
    $("#tool").close();click("#sync");
    $("#tool-body input[type=datetime-local]").value="2027-05-15T10:00";
    click("#tool-body input[type=checkbox]");press("#tool-body","Preview event");
    assert($("#tool-body a").href.startsWith("https://calendar.google.com/"),"calendar preview");
    press("#tool-body","Save milestone");
    $("#tool").close();click('a[href="#changes"]');await pause();
    w.confirm=()=>true;
    press("#impact","Save approved scope · v1");
    $("#impact textarea").value="Live slots";$("#impact textarea").dispatchEvent(new w.Event("input"));
    press("#impact","Preview impact");await pause();
    assert($("#impact .change-item")&&$("#impact .primary").disabled,"preview only");
    const choice=$("#impact .change-item select");
    choice.value="include";choice.dispatchEvent(new w.Event("change"));
    const schedule=$("#impact select[aria-label='Reschedule milestone']");
    schedule.selectedIndex=1;schedule.dispatchEvent(new w.Event("change"));
    const when=$("#impact input[type=datetime-local]");
    when.value="2027-05-17T10:00";when.dispatchEvent(new w.Event("change"));
    const revised=$("#impact .compare>div:last-child>textarea");
    revised.value="Revised project with Live slots";
    revised.dispatchEvent(new w.Event("input"));
    click("#impact label:not([hidden]) input[type=checkbox]");
    press("#impact","Approve v2");
    assert(all("#impact pre").length===2&&all("#impact pre")[1].textContent===revised.value,"version history");
    assert($("#draft").value===revised.value,"revision applied");
    assert($("#impact pre").textContent.includes("Staff can edit profiles"),"old version preserved");
    click("#sync");$("#tool-body select").selectedIndex=1;$("#tool-body select").dispatchEvent(new w.Event("change"));
    assert($("#tool-body input[type=datetime-local]").value==="2027-05-17T10:00","milestone moved");
    $("#tool").close();
    click('a[href="#scopemap"]');await pause();
    click("#map-plan");click("#tool-body summary");
    $("#tool-body textarea").value="Add review page";
    press("#tool-body","Add manual requirement");
    assert($("#tool-body").textContent.includes("Add review page"),"manual node");
    $("#tool").close();
    click('a[href="#review"]');await pause();
    click("#chat-launch");await pause();
    assert(doc.documentElement.scrollWidth<=w.innerWidth+1,"chat overflow");
    return "workspace";
  }
  const initial=$("#clarity").textContent;
  if(entry)assert($("#source-message").textContent===entry.request&&!$("#source-message b"),"unsafe or changed source");
  if(name==="tooltip"){
    const m=$("#source-message mark.unclear");
    m.dispatchEvent(new PointerEvent("pointerenter"));
    assert(!$("#phrase-tip").hidden,"hover");
  }
  if(["clarify","awaiting","verified","exercise"].includes(name)){
    phrase().click();
    if(name!=="clarify"){
      action("Mark as asked");
      assert(phrase().classList.contains("awaiting"),"blue");
      if(name!=="awaiting"){
        for(const text of ["ASAP","25 January 2027"]){
          const field=$("#wording textarea");field.value=text;field.form.requestSubmit();await pause();
          assert(phrase().classList.contains("unclear")&&$("#clarity").textContent===initial,"review");
        }
        action("Confirm resolution");await pause();
        assert(phrase().classList.contains("confirmed")&&$("#clarity").textContent!==initial,"verified");
      }
      click("#close-wording");
    }
  }
  if(!["analysis","tooltip","clarify","verified"].includes(name)){
    w.location.hash="scopemap";await pause();
    assert(!$("#scopemap").hidden&&$(".project.node-face, .project .node-face"),"map");
    if(name.startsWith("tree"))click("#tree");
    const filter=v=>{$("#map-view").value=v;$("#map-view").dispatchEvent(new Event("change"));};
    if(["missing","unclear","confirmed","awaiting","blockers","inferred","excluded","tree-missing"].includes(name))filter(name.replace("tree-",""));
    if(name==="expanded")click(".group .branch-toggle");
    if(name==="shared")assert(all("#wires .inferred").length>=2,"shared links");
    if(name==="selected")all(".node-face").find(b=>b.textContent.includes("Appointment")).click();
    if(name==="exercise"){
      const canvas=$("#map-canvas"),world=$("#world");
      const before=world.style.transform;
      canvas.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft"}));
      assert(world.style.transform!==before,"pan");
      const zoom=$("#scale").textContent;
      canvas.dispatchEvent(new WheelEvent("wheel",{deltaY:-100,clientX:100,clientY:200}));
      assert($("#scale").textContent!==zoom,"wheel");
      // Synthetic pointer IDs have no OS capture target in headless Chrome.
      canvas.setPointerCapture=()=>{};
      const touch=(type,pointerId,clientX)=>canvas.dispatchEvent(new w.PointerEvent("pointer"+type,
        {pointerType:"touch",pointerId,clientX,clientY:150,button:0}));
      const start=world.style.transform;
      touch("down",1,100);touch("move",1,120);
      assert(world.style.transform!==start,"touch pan");
      const oldScale=$("#scale").textContent;
      touch("down",2,200);touch("move",2,240);
      assert($("#scale").textContent!==oldScale,"pinch");
      touch("up",1,120);touch("up",2,240);delete canvas.setPointerCapture;
      click(".group .node-face");
      all("#map-preview button").find(b=>b.textContent==="Focus branch").click();
      assert(!$("#unfocus").hidden,"focus");click("#unfocus");
      const initialCount=all(".map-node:not([inert])").length;
      click(".group .branch-toggle");
      assert(all(".map-node:not([inert])").length<initialCount,"collapse");
      click("#branches");
      assert(all(".map-node:not([inert])").length===initialCount,"expand");
      for(const layout of ["mind","tree"]){
        click("#"+layout);
        for(const opt of all("#map-view option")){
          filter(opt.value);
          assert($(".map-node.project"),"root");
          assert(all(".map-node:not([inert])").every(c=>c.offsetWidth>=c.scrollWidth-1),"node clipped");
        }
      }
      filter("all");click("#mind");
      const z=$("#scale").textContent;click("#plus");assert($("#scale").textContent!==z,"zoom");click("#fit");
      click("#wide");doc.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}));assert(!$(".map-wide"),"Escape");
      $("#map-search").value="impossible query";$("#map-search").dispatchEvent(new Event("input"));
      assert($("#map-note").textContent.includes("No matching"),"search");
      $("#map-search").value="";$("#map-search").dispatchEvent(new Event("input"));
      click("#view-request");assert($("#wording-content").textContent===entry.request,"View request");click("#close-wording");
      all(".node-face").find(b=>b.textContent.includes("Deadline")).click();
      all("#map-preview button").find(b=>b.textContent==="Reopen question").click();
      assert($("#clarity").textContent===initial&&phrase().classList.contains("unclear"),"reopen");
    }
  }
  await pause();
  const cards=all(".map-node:not([inert])");
  for(const c of cards){
    const a=c.getBoundingClientRect();
    for(const other of cards)if(c!==other){
      const b=other.getBoundingClientRect();
      assert(a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom,"overlap");
    }
  }
  assert(doc.documentElement.scrollWidth<=w.innerWidth+1,"horizontal overflow");
  return [w.innerWidth,w.innerHeight,cards.length,$("#map-view option")?.textContent,$("#scale").textContent].join(" ");
}
const handler=createBriefHandler(),reports=new Map();
// Keep the paused account flows covered in the isolated fixture server only.
const authFixture=(await import("node:fs")).readFileSync(new URL("../index.html",import.meta.url),"utf8").replace(" data-guest-only","");
let review;
const agreements=[];
const server=createServer((req,res)=>{
  const url=new URL(req.url,"http://localhost");
  if(url.pathname==="/"&&url.searchParams.get("fixture")==="account"){
    res.setHeader("Content-Type","text/html; charset=utf-8");res.end(authFixture);return;
  }
  if(url.pathname==="/fixture-answer"&&req.method==="POST"&&review){
    review.replies=["May 5 2030"];res.end("ok");return;
  }
  const scene=url.searchParams.get("scene");
  if(req.headers.referer?.includes("fixture=account")){
    const reply=value=>{res.setHeader("Content-Type","application/json");res.end(JSON.stringify(value));};
    if(url.pathname==="/api/account")return reply({url:"http://"+req.headers.host,key:"fixture"});
    if(url.pathname==="/auth/v1/settings")return reply({external:{google:false,email:true}});
    if(url.pathname==="/auth/v1/otp")return reply({});
    if(url.pathname==="/auth/v1/signup")return reply({id:"user"});
    if(url.pathname==="/rest/v1/briefready_agreements")return reply(agreements.filter(a=>"eq."+a.project_id===url.searchParams.get("project_id")));
    if(url.pathname.startsWith("/rest/v1/rpc/briefready_")&&url.pathname.endsWith("_agreement")){
      let raw="";req.on("data",b=>raw+=b);req.on("end",()=>{
        const data=JSON.parse(raw);
        if(data.project){
          if(req.headers.authorization!=="Bearer test"||!data.expected)return reply(null);
          const row={project_id:data.project,token:crypto.randomUUID(),id:crypto.randomUUID(),version:agreements.length+1,
            created_at:new Date().toISOString(),brief:data.draft_text,title:data.title_text,items:data.work,status:"pending",expires_at:"2099-01-01"};
          agreements.unshift(row);return reply(row.id);
        }
        if(req.headers.authorization)return reply(null);
        const row=agreements.find(a=>a.token===data.link&&a.status==="pending");
        if(!row)return reply(null);
        if(data.choices)Object.assign(row,{decisions:data.choices,signer:data.client_name,feedback:data.note,submitted_at:new Date().toISOString(),status:data.consent?"approved":"changes"});
        reply(row);
      });return;
    }
    if(url.pathname==="/rest/v1/briefready_reviews"){
      if(req.headers.authorization!=="Bearer test")return reply(null);
      if(req.method==="POST"){
        let raw="";req.on("data",buf=>raw+=buf);req.on("end",()=>{
          const input=JSON.parse(raw);
          if(Object.keys(input).sort().join()!=="project_id,questions")return reply(null);
          review={...input,token:"12345678-1111-1111-1111-123456789abc",expires_at:"2099-01-01"};
          reply(null);
        });return;
      }
      reply(review?[review]:[]);
      return;
    }
    if(url.pathname==="/rest/v1/rpc/briefready_review")return reply(["When is launch?"]);
    if(url.pathname==="/auth/v1/verify"||url.pathname==="/auth/v1/token")return reply({access_token:"test",refresh_token:"test",expires_in:3600,user:{email:"sample@example.com",id:"user"}});
    if(url.pathname==="/rest/v1/briefready_projects"){
      if(req.headers.authorization!=="Bearer test")return reply(null);
      if(req.method==="GET")return reply([]);
      let raw="";req.on("data",buf=>raw+=buf);req.on("end",()=>reply([{id:JSON.parse(raw).document.id,revision:Number(url.searchParams.get("revision")?.slice(3)||0)+1}]));
      return;
    }
  }
  if(url.pathname==="/result"){reports.set(scene,url.searchParams.get("result"));res.end("ok");return;}
  if(url.pathname!=="/test"||!scenes.includes(scene))return handler(req,res);
  const entry=["agreement","cloud","home-saved","home-flow","home-phone","large","restaurant","tablet","commerce","shared","sparse","excluded","exercise"].includes(scene)?fixture(scene):null;
  res.setHeader("Content-Type","text/html; charset=utf-8");
  res.end(`<!doctype html><style>body,html{margin:0;height:100%}</style><body><script>
    const report=r=>fetch("/result?scene=${scene}&result="+encodeURIComponent(r));
    (${sceneTest})("${scene}",${JSON.stringify(entry)}).then(r=>report("OK "+r),e=>report(e.stack))
  </script></body>`);
});
const out=resolve(process.env.MAP_SHOTS||join(tmpdir(),"BriefReady-Phase3"));
await mkdir(out,{recursive:true});
console.log(out);
server.listen(0,"127.0.0.1");await once(server,"listening");
const queue=process.argv.length>2?process.argv.slice(2):[...scenes];
async function run(){
  while(queue.length){
    const scene=queue.shift();
    if(!scenes.includes(scene))throw Error("unknown scene");
    const profile=await mkdtemp(join(tmpdir(),"briefready-map-"));
    try{
      const size=["projects-phone","home-phone","mobile","phone","guide-phone"].includes(scene)?"408,940":scene==="tablet"?"786,1120":scene==="restaurant"?"1298,896":"1458,996";
      await promisify(execFile)(process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",
        ["--headless","--no-first-run","--disable-background-networking","--force-prefers-reduced-motion","--hide-scrollbars",
        "--user-data-dir="+profile,"--window-size="+size,"--virtual-time-budget=6000","--screenshot="+join(out,scene+".png"),
        "http://127.0.0.1:"+server.address().port+"/test?scene="+scene],{timeout:45000,windowsHide:true});
      console.log(scene,reports.get(scene));
      if(!reports.get(scene)?.startsWith("OK"))process.exitCode=1;
    }finally{await rm(profile,{recursive:true,force:true,maxRetries:5});}
  }
}
try{await Promise.all([run(),run(),run()]);}finally{server.close();}
