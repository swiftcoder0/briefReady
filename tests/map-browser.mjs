// Isolated visual regression harness. Each scene gets an empty Chrome profile.
import {createBriefHandler,applyDomainRules} from "../server.mjs";
import {createServer} from "node:http";
import {mkdtemp,rm,mkdir,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {once} from "node:events";
const scenes="guide guide-phone loading intake studio phone analysis tooltip clarify mind missing unclear confirmed awaiting blockers inferred excluded tree tree-missing selected expanded verified mobile large shared restaurant sparse commerce tablet exercise".split(" ");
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
  if(["mobile","phone","guide-phone"].includes(name))frame.style.width="390px";
  document.body.append(frame);
  if(entry){
    assert(localStorage.length===0,"occupied");
    localStorage.setItem("briefready.recent.v1",JSON.stringify([entry]));
  }
  await new Promise(resolve=>{frame.onload=resolve;frame.src=name.startsWith("guide")?"/?guide=scopemap":"/";});
  const doc=frame.contentDocument,w=frame.contentWindow,$=s=>doc.querySelector(s),all=s=>[...doc.querySelectorAll(s)];
  const click=s=>$(s).click();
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
const server=createServer((req,res)=>{
  const url=new URL(req.url,"http://localhost");
  const scene=url.searchParams.get("scene");
  if(url.pathname==="/result"){reports.set(scene,url.searchParams.get("result"));res.end("ok");return;}
  if(url.pathname!=="/test"||!scenes.includes(scene))return handler(req,res);
  const entry=["large","restaurant","tablet","commerce","shared","sparse","excluded","exercise"].includes(scene)?fixture(scene):null;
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
      const size=["mobile","phone","guide-phone"].includes(scene)?"408,940":scene==="tablet"?"786,1120":scene==="restaurant"?"1298,896":"1458,996";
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
