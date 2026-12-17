import {canLink} from "./map-model.mjs";
import {localTime,prepareGoogle,reschedule,syncGoogle,disconnect} from "./calendar.mjs";
import {maskPII,allQuestions,readProviderResponse,loadingSequence} from "./shared.mjs";
import {requirementId} from "./scope-data.mjs";
const $=id=>document.getElementById(id);
function el(tag,text="",cls=""){
  const node=document.createElement(tag);
  node.textContent=text;node.className=cls;
  return node;
}
function button(text,action,cls="text-button"){
  const b=el("button",text,cls);
  b.type="button";b.onclick=action;
  return b;
}
function row(...parts){
  const r=el("div","","actions");
  r.append(...parts);
  return r;
}
function field(label,value=""){
  const input=el("textarea");
  input.placeholder=label;input.setAttribute("aria-label",label);
  input.rows=3;input.maxLength=4000;input.value=value;
  return input;
}
function preference(key,value){
  try{
    if(value===undefined)return localStorage.getItem("br."+key);
    localStorage.setItem("br."+key,value);
  }catch{/* Session only */}
}
function appearance(){
  const system=matchMedia("(prefers-color-scheme: dark)");
  let theme=preference("theme")||"system";
  const quickTheme=$("theme-toggle"),choices=document.querySelectorAll("[data-theme]");
  function apply(){
    const dark=theme==="dark"||theme==="system"&&system.matches;
    document.documentElement.classList.toggle("dark",dark);
    quickTheme.title=dark?"Switch to light mode":"Switch to dark mode";
    quickTheme.setAttribute("aria-label",quickTheme.title);
    for(const b of choices)b.setAttribute("aria-pressed",String(theme===b.dataset.theme));
  }
  function selectTheme(value){
    theme=value;
    preference("theme",theme);
    apply();
  }
  for(const b of choices)b.onclick=()=>selectTheme(b.dataset.theme);
  quickTheme.onclick=()=>selectTheme(document.documentElement.classList.contains("dark")?"light":"dark");
  apply();system.onchange=apply;

  const mask=$("settings-mask"),toggle=$("privacy-toggle");
  function preview(){
    $("mask-preview").hidden=!mask.checked;
    $("safe-preview").textContent=mask.checked?maskPII($("message").value||"Contact hello@example.com"):"";
  }
  function sync(){
    toggle.setAttribute("aria-pressed",String(mask.checked));
    toggle.querySelector("span").textContent=mask.checked?"Masking on":"Masking off";
    preview();
  }
  mask.checked=preference("mask")==="true";
  mask.onchange=()=>{preference("mask",String(mask.checked));sync();};
  toggle.onclick=()=>mask.click();
  $("settings-panel").addEventListener("toggle",preview);
  sync();
  const slides=[
    ["Paste","Start with the original message","A clinic site with booking ASAP","Website","Paste the client’s words. Live analysis sends the request to your AI provider."],
    ["Mask","Check personal details","hello@example.com","[EMAIL_1]","Turn on masking. Review the preview in Settings. Remove other private details yourself."],
    ["Review","Check the evidence","Booking ASAP","✓ Booking   ·   ? Launch date","Select a highlight to see the client’s words. Ask for an exact launch date."],
    ["Brief","Turn replies into a brief","Launch on 15 April 2027","✓ Target date","Verify the reply, confirm it, then edit or export the brief. Projects stay in this browser."]
  ];
  function tour(i){
    const [,heading,from,to,body]=slides[i];
    const art=el("div","","tour-art");
    art.append(el("span",from),el("strong","→"),el("span",to));
    const tabs=row(...slides.map(([name],j)=>button(name,()=>tour(j),i===j?"button primary":"text-button")));
    $("tour").replaceChildren(tabs,art,el("h3",heading),el("p",body),row(
      ...(i?[button("Back",()=>tour(i-1))]:[]),
      button(i===3?"Try an example":"Next →",()=>{
        if(i<3)tour(i+1);
        else{$("guide").close();$("templates-panel").showModal();}
      },"button primary")));
  }
  tour(0);
}

export function blockers(graph,id){
  const seen=new Set([id]),queue=[id],open=[];
  for(const key of queue){
    for(const child of graph.kids.get(key)||[]){
      if(seen.has(child))continue;
      seen.add(child);queue.push(child);
      const n=graph.nodes.get(child);
      if(["missing","unclear","awaiting"].includes(n.state))open.push(n);
    }
  }
  return open.sort((a,b)=>(graph.parents.get(b.id)?.length||0)-(graph.parents.get(a.id)?.length||0));
}

export function calendar(title,local,minutes,uid,sequence=0){
  const start=new Date(local);
  if(!Number.isFinite(+start))throw Error("Choose a date and time.");
  const stamp=d=>d.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
  const dates=[start,new Date(+start+1800000)].map(stamp);
  const safe=title.replace(/\\/g,"\\\\").replace(/\r?\n|\r/g,"\\n").replace(/[,;]/g,"\\$&");
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//BriefReady//Milestones//EN","BEGIN:VEVENT",
    "UID:"+uid+"@briefready","SEQUENCE:"+sequence,"DTSTAMP:"+stamp(new Date()),"DTSTART:"+dates[0],"DTEND:"+dates[1],
    "SUMMARY:"+safe,"BEGIN:VALARM","TRIGGER:-PT"+minutes+"M","ACTION:DISPLAY","DESCRIPTION:Milestone reminder",
    "END:VALARM","END:VEVENT","END:VCALENDAR",""];
  return {ics:lines.join("\r\n"),dates:dates.join("/")};
}

// Similar wording is a review hint, never proof that one requirement depends on another.
export function affectedLines(baseline,item){
  const topics=[/book|appointment|callback|availability|slots?/i,/payment|deposit|checkout|invoice|refund/i,
    /deadline|delivery|launch|milestone/i,/budget|pricing|price|cost/i,/login|account|sign.in/i];
  const tokens=t=>new Set(t.toLowerCase().match(/[\p{L}\d]{5,}/gu)?.filter(word=>
    !["client","project","should","could","would","website","request","requires","change"].includes(word)));
  const terms=t=>[...tokens(t),...topics.flatMap((re,i)=>re.test(t)?["topic:"+i]:[])];
  const wanted=new Set(terms(item.quote+" "+item.text));
  return [...new Set(baseline.split(/\r?\n/))].filter(line=>line.trim()&&!/^#/.test(line))
    .map(line=>({line,score:terms(line).filter(t=>wanted.has(t)).length})).filter(x=>x.score)
    .sort((a,b)=>b.score-a.score).slice(0,2).map(x=>x.line);
}

export function localChatSummary(text,graph,questions){
  const lines=[];
  const next=questions[0]?.prompt;
  if(/\b(?:build|start|scope|deliverables?|requirements?|confirmed)\b/i.test(text)){
    const known=[...graph.nodes.values()].filter(n=>n.type==="requirement"&&n.state==="confirmed");
    if(known.length)lines.push("Confirmed requirements",...known.slice(0,5).map(n=>"• "+n.label+(n.open?" · "+n.open+" open":"")));
  }
  if(/\b(?:ask|clarify|unclear|questions?|next|quote|quoting|missing|blockers?)\b/i.test(text)){
    if(!questions.length)lines.push("No unanswered questions are listed. Review the brief before quoting.");
    else lines.push("Open questions",...questions.slice(0,3).map(q=>"• "+q.prompt));
  }else if(lines.length&&next)lines.push("Next question · "+next);
  return lines.join("\n");
}

export function studio({get,save,copy,refresh,reply,adopt,redraw,graph,inspect}){
  appearance();
  const modal=$("tool"),body=$("tool-body"),chat=$("chat"),launch=$("chat-launch");
  let state,project,waiting=false,authorize;
  const googleConfig=fetch("/api/calendar").then(r=>r.json()).then(c=>c.clientId||"").catch(()=>"");
  async function pushEvent(event){
    const owner=state;
    if(!authorize)throw Error("Connect Google Calendar first.");
    const token=await authorize();
    if(owner!==state||!owner.events.includes(event))throw Error("The milestone changed. Review it again.");
    const remote=await syncGoogle(event,token);
    if(owner===state){
      const current=state.events.find(e=>e.uid===event.uid);
      if(current){current.remote=remote;save();}
    }
  }
  function dialog(title,...content){
    $("tool-title").textContent=title;
    body.replaceChildren(...content);
    if(!modal.open)modal.showModal();
  }
  function load(a){
    if(project===a)return;
    closeChat();modal.close();project=a;
    state=a.workspace??={checks:[],versions:[],history:[],events:[]};
    stopReply();$("ask-text").value="";
  }
  function plan(){
    const g=graph(),list=el("div","","rank-list");
    const from=el("select"),to=el("select"),manual=field("Add your own requirement");
    manual.rows=1;manual.maxLength=160;
    from.ariaLabel="Requirement";to.ariaLabel="Needs a decision";
    const nodes=[...g.nodes.values()].filter(n=>!["neutral","excluded"].includes(n.state));
    for(const n of nodes)from.add(new Option(n.label,n.id));
    function choices(){
      to.replaceChildren();
      for(const n of nodes)if(canLink(g,from.value,n.id)&&n.tracked)to.add(new Option(n.label,n.id));
    }
    from.onchange=choices;choices();
    function update(){save();redraw();plan();}
    const links=state.links??=[],notes=state.manual??=[];
    const controls=el("details");controls.append(el("summary","Add a requirement or link a decision"),manual,
      button("Add manual requirement",()=>{
        if(!manual.value.trim())return;
        notes.push({id:"manual:"+crypto.randomUUID(),label:manual.value.trim()});update();
      }),from,el("p","Needs this decision"),to,button("Link decision",()=>{
        if(!canLink(g,from.value,to.value))return;
        links.push({from:from.value,to:to.value});update();
      }));
    for(const link of links)controls.append(row(el("span",(g.nodes.get(link.from)?.label||"Archived")+" → "+(g.nodes.get(link.to)?.label||"Archived")),
      button("Unlink",()=>{links.splice(links.indexOf(link),1);update();})));
    for(const note of notes)controls.append(row(el("span","Manual · "+note.label),button("Remove",()=>{
      notes.splice(notes.indexOf(note),1);state.links=links.filter(l=>l.from!==note.id&&l.to!==note.id);update();
    })));
    for(const n of g.ranked){
      const q=allQuestions(project)[n.qs[0]];
      const entry=el("div");
      entry.append(button("#"+n.rank+"  "+n.label,()=>{modal.close();inspect(n.id);}),
        el("p",n.affects.length?"May affect "+n.affects.map(id=>g.nodes.get(id).label).join(", "):"No linked deliverables","help"));
      if(q)entry.append(el("p",q.prompt),button("Copy question",()=>copy(q.prompt)));
      list.append(entry);
    }
    dialog("Dependencies",controls,el("h3","Open decisions · "+g.ranked.length),
      el("p","Shared decisions come first, followed by tracked decisions and question priority. Dashed links are suggestions.","help"),list);
  }
  $("map-plan").onclick=plan;
  function openQuestions(){
    const {answers}=get();
    return allQuestions(project).map((q,i)=>({...q,i})).filter(q=>!answers[q.i]);
  }
  function next(){
    if(modal.open&&body.querySelector(".reply-form")){
      const index=Number(body.dataset.reply);
      body.replaceChildren(reply(index));
    }
    const q=openQuestions()[0],line=$("next-step");
    line.replaceChildren(el("strong","Next"),el("span",q?.prompt||"Review your project brief"));
    if(q)line.append(button("Copy question",()=>copy(q.prompt)),button("Record reply",()=>record(q)));
    else line.append(button("Open brief",()=>location.hash="preview"));
  }
  function record(q){
    closeChat();body.dataset.reply=q.i;dialog(q.label,reply(q.i));
  }
  function show(screen){
    if(screen==="request")closeChat();
    launch.hidden=screen==="request"||!chat.hidden;
    $("changes").hidden=screen!=="changes";
    if(screen==="changes")impact();
    if(screen!=="request")next();
  }
  async function ai(task,input,signal,onSwitch){
    const {request,answers}=get();
    const approved=state.versions.at(-1)?.text;
    const context=task==="changes"?approved:JSON.stringify({request,approved,
      approvedChecks:state.checks.filter(c=>c.approved),pendingChange:state.message,
      requirements:project.findings.map(f=>[f.kind,f.label,f.quote]),
      decisions:allQuestions(project).map((q,i)=>[q.prompt,answers[i]||"Open"]),
      recent:task==="chat"?state.history.slice(0,-1).filter(m=>!m.error).slice(-4).map(m=>({user:m.user,text:m.text.slice(0,1200)})):[]});
    const protect=t=>project.masked||$("settings-mask").checked?maskPII(t):t;
    if(context.length>28000)throw Error("This project is too long for an AI review. Shorten the brief first.");
    const active=state;
    const headers={"Content-Type":"application/json"};
    if(task==="chat")headers.Accept="application/x-ndjson, application/json";
    const res=await fetch("/api/assistant",{method:"POST",headers,
      body:JSON.stringify({task,project:protect(context),input:protect(input)}),signal:signal||AbortSignal.timeout(58000)});
    const data=await readProviderResponse(res,onSwitch);
    if(active!==state)throw Error("Project changed.");
    if(!res.ok||data.error)throw Error(data.error||"Please try again.");
    return data;
  }
  const mobile=matchMedia("(max-width: 1000px)");
  const input=$("ask-text"),send=$("chat-send"),list=$("thread"),tools=$("chat-tools");
  const nextWord=loadingSequence();
  let full,controller,timer,progress="";
  function resize(){
    const open=!chat.hidden;
    const expanded=full??mobile.matches;
    document.body.classList.toggle("chat-full",open&&expanded);
    chat.classList.toggle("expanded",expanded);
    const size=$("chat-size"),label=expanded?"Half screen":"Full screen";
    size.title=label;size.setAttribute("aria-label",label);
    size.querySelector("use").setAttribute("href",expanded?"#i-panel":"#i-expand");
    for(const node of document.querySelectorAll("body>header,.main"))node.inert=open&&(mobile.matches||expanded);
  }
  function menu(open){
    tools.hidden=!open;
    $("chat-more").setAttribute("aria-expanded",String(open));
    if(!open)return;
    const q=openQuestions()[0];
    tools.replaceChildren(
      ...(q?[el("p",q.prompt),button("Copy question",()=>copy(q.prompt)),button("Record client reply",()=>record(q))]:[]),
      button("View in ScopeMap",()=>{closeChat();location.hash="scopemap";}),
      button("Review changes",()=>{closeChat();location.hash="changes";}),
      button("Acceptance criteria",()=>{closeChat();checks();}));
  }
  $("chat-more").onclick=()=>menu(tools.hidden);
  input.onfocus=()=>menu(false);
  list.onclick=()=>menu(false);
  $("chat-size").onclick=()=>{full=!chat.classList.contains("expanded");resize();};
  function closeChat(){
    menu(false);chat.hidden=true;document.body.classList.remove("chat-open");
    launch.hidden=$("review").hidden;launch.setAttribute("aria-expanded","false");resize();
  }
  mobile.addEventListener("change",()=>{full=undefined;resize();});
  launch.onclick=()=>{
    chat.hidden=false;launch.hidden=true;launch.setAttribute("aria-expanded","true");
    document.body.classList.add("chat-open");resize();thread();updateInput();
    if(!mobile.matches)input.focus();else $("chat-close").focus({preventScroll:true});
  };
  $("chat-close").onclick=()=>{closeChat();launch.focus();};
  document.addEventListener("keydown",e=>{
    if(e.key!=="Escape"||chat.hidden||document.querySelector("dialog[open]"))return;
    if(!tools.hidden)menu(false);else $("chat-close").click();
  },true);
  function thread(){
    $("chat-project").textContent=project.title;
    const content=el("div","","chat-flow");
    if(!state.history.length){
      const welcome=el("div","","chat-welcome");
      welcome.append(el("h2","What would you like to know?"));
      for(const prompt of ["What can I build now?","What should I ask the client?","What could change the quote?"]){
        welcome.append(button(prompt,()=>ask(prompt),"chat-prompt"));
      }
      content.append(welcome);
    }
    for(const msg of state.history){
      if(msg.user){content.append(el("p",msg.text,"mine"));continue;}
      const reply=el("div","","chat-reply");
      reply.append(el("p",msg.text,msg.error?"error":"response"));
      if(msg.local)reply.append(el("small","From your project · Local summary","eyebrow"),el("p",msg.local));
      const actions=row();
      if(msg.question){
        reply.append(el("blockquote",msg.question));
        actions.append(button("Copy question",()=>copy(msg.question)));
      }
      if(msg.error){
        if(!waiting&&msg===state.history.at(-1))actions.append(button("Retry",()=>{
          state.history.pop();
          if(state.history.at(-1)?.user)state.history.pop();
          ask(msg.retry);
        }));
      }else actions.append(button("Copy answer",()=>copy(msg.text)));
      reply.append(actions);
      content.append(reply);
    }
    if(waiting)content.append(el("p",progress,"chat-progress"));
    list.replaceChildren(content);
    list.scrollTop=list.scrollHeight;
  }
  function updateInput(){
    input.style.height="auto";
    input.style.height=Math.min(140,input.scrollHeight)+"px";
    send.disabled=!waiting&&!input.value.trim();
    send.title=waiting?"Stop reply":"Send message";
    send.setAttribute("aria-label",send.title);
    send.classList.toggle("stopping",waiting);
    send.querySelector("path").setAttribute("d",waiting?"M7 7h10v10H7Z":"M12 20V4m-7 7 7-7 7 7");
  }
  function indicate(words=[]){
    clearTimeout(timer);
    if(!waiting)return;
    const special=words.length>0;
    progress=(special?words.shift():nextWord())+"…";
    const status=list.querySelector(".chat-progress");
    if(status)status.textContent=progress;
    timer=setTimeout(()=>indicate(words),special?2400:3400);
  }
  function stopReply(){
    controller?.abort();controller=null;
    clearTimeout(timer);waiting=false;progress="";
  }
  async function ask(text){
    if(!text?.trim()||waiting)return;
    const active=state,job=new AbortController();
    controller=job;waiting=true;menu(false);updateInput();indicate();
    state.history.push({text,user:true});thread();save();
    try{
      const signal=AbortSignal.any([job.signal,AbortSignal.timeout(27000)]);
      const r=await ai("chat",text,signal,({reason})=>{
        if(job===controller)indicate([reason==="busy"?"High demand · Switching models":reason==="timeout"?"Taking longer · Switching models":"Switching models","Retrying"]);
      });
      if(job===controller)active.history.push({text:r.answer,question:r.question});
    }catch(err){
      if(job===controller){
        const local=localChatSummary(text,graph(),openQuestions());
        const message=err.name==="TimeoutError"||/took too long/.test(err.message)
          ?"Gemini took too long. Retry when you’re ready.":err.message;
        active.history.push({error:true,retry:text,text:message,local});
      }
    }finally{
      if(job===controller){stopReply();active.history=active.history.slice(-40);thread();updateInput();save();}
    }
  }
  input.oninput=updateInput;
  input.onkeydown=e=>{
    if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&!mobile.matches){
      e.preventDefault();if(!waiting&&input.value.trim())$("ask").requestSubmit();
    }
  };
  $("ask").onsubmit=e=>{
    e.preventDefault();
    if(waiting){
      const retry=state.history.at(-1).text;
      stopReply();state.history.push({text:"Reply stopped.",error:true,retry});thread();updateInput();save();return;
    }
    const text=input.value.trim();
    if(text){input.value="";ask(text);input.focus();}
  };

  function checks(key){
    const features=project.findings.filter(f=>f.kind==="confirmed");
    const picker=el("select");
    picker.ariaLabel="Deliverable";
    for(const f of features)picker.add(new Option(f.label,requirementId(f)));
    if(!features.length)return dialog("Acceptance criteria",el("p","Confirm a deliverable first."));
    if(key&&features.some(f=>requirementId(f)===key))picker.value=key;
    picker.onchange=()=>checks(picker.value);
    const id=picker.value,label=picker.selectedOptions[0].textContent;
    const list=el("div","","check-list"),input=field("Write a measurable test"),status=el("p","","help");
    function update(){refresh();save();checks(id);}
    for(const c of state.checks.filter(c=>c.id===id)){
      const box=el("div");
      if(c.reviewVersion){
        box.append(el("strong","Review after v"+c.reviewVersion),
          button("Keep criterion",()=>{delete c.reviewVersion;update();}),
          button("Revise criterion",()=>{delete c.reviewVersion;c.approved=c.done=false;update();}));
      }
      if(c.approved){
        const done=el("input");done.type="checkbox";done.checked=c.done;done.disabled=!!c.reviewVersion;
        done.onchange=()=>{c.done=done.checked;update();};
        const line=el("label");line.append(done," "+c.text);
        box.append(line,button("Revise",()=>{c.approved=c.done=false;update();}));
      }else{
        const edit=field(c.origin,c.text);
        edit.oninput=()=>{c.text=edit.value;save();};
        box.append(el("small",c.origin+" · Pending approval"),edit,row(
          button("Approve criterion",()=>{if(c.text.trim()){c.approved=true;update();}}),
          button("Reject",()=>{state.checks=state.checks.filter(x=>x!==c);update();})));
      }
      list.append(box);
    }
    function add(text,origin){state.checks.push({id,label,text,origin,approved:false,done:false});}
    const suggest=button("Suggest with AI",async()=>{
      suggest.disabled=true;status.textContent="Drafting checks…";
      try{
        const result=await ai("criteria",label);
        if(!suggest.isConnected||!modal.open)return;
        if(!result.items.length)throw Error("No criteria suggested.");
        result.items.forEach(i=>add(i.text,"AI suggestion"));update();
      }catch(e){status.textContent=e.message;suggest.disabled=false;}
    });
    dialog("Acceptance criteria",picker,list,input,row(button("Add draft",()=>{
      if(input.value.trim()){add(input.value.trim(),"Manual");update();}
    },"button primary"),suggest),status);
  }
  $("checks").onclick=()=>checks();
  function markdown(){
    const items=state.checks.filter(c=>c.approved);
    return items.length?"\n\n## Acceptance criteria\n"+items.map(c=>"- ["+(c.done?"x":" ")+"] "+c.label+" — "+c.text).join("\n"):"";
  }

  function impact(){
    const container=$("impact"),versions=state.versions,last=versions.at(-1);
    const message=field("Paste the client’s new request",state.message||"");
    const status=el("p","","help");
    function approve(text){
      const proposed=state.proposal;
      const changes=(last?.changes||[]).filter(c=>text.includes(c.approvedLine));
      const priorDraft=get().draft;
      if(proposed){
        if(priorDraft!==last.text&&!confirm("The working brief contains edits. Apply this revision and keep the old draft in version history?"))return;
        for(const item of proposed.items)if(item.action==="include"){
          changes.push({...item,approvedLine:item.line});
        }
        if(proposed.milestone){
          const i=state.events.findIndex(e=>e.uid===proposed.milestone);
          if(i<0||state.events[i].seq!==proposed.seq){status.textContent="Milestone changed. Select it again.";return;}
          try{state.events[i]=reschedule(state.events[i],proposed.date,versions.length+1);}
          catch{status.textContent="Choose a valid milestone date.";return;}
        }
        for(const criterion of state.checks.filter(c=>c.approved)){
          if(proposed.items.some(i=>i.action==="include"&&
            (i.target===criterion.id||affectedLines(criterion.label+" "+criterion.text,i).length))){
            criterion.reviewVersion=versions.length+1;
            criterion.done=false;
          }
        }
        adopt(text);
      }
      versions.push({text,time:new Date().toISOString(),request:state.message||"",changes,priorDraft,
        reviewed:proposed?.items,impact:proposed?.answer});
      redraw();
      delete state.proposal;state.message="";save();impact();
      if(proposed?.milestone&&auto.checked){
        const target=state.events.find(e=>e.uid===proposed.milestone);
        const info=el("p","Updating Google Calendar…","help");
        container.prepend(info);
        pushEvent(target).then(()=>{if(info.isConnected){impact();container.prepend(el("p","Google Calendar updated."));}},
          err=>info.textContent="Approved locally. "+err.message);
      }
    }
    container.replaceChildren();
    if(!last){
      const original=el("pre",get().draft);
      container.append(el("p","Review this snapshot first. Save it only after the client agrees. Your working brief stays editable."),original,
        button("Save approved scope · v1",()=>{
          if(original.textContent.trim()&&confirm("Has the client approved this exact version?"))approve(original.textContent);
        },"button primary"));
      return;
    }
    const history=el("details");
    history.append(el("summary","Approved versions · "+versions.length));
    versions.forEach((v,i)=>history.append(el("h4","v"+(i+1)+" · "+new Date(v.time).toLocaleString()),el("pre",v.text),
      button("Copy v"+(i+1),()=>copy(v.text))));
    for(const v of versions){
      if(v.priorDraft&&v.priorDraft!==v.text)history.append(button("Restore draft before v"+(versions.indexOf(v)+1),()=>{
        if(confirm("Restore this working copy? The approved agreement will stay unchanged.")){adopt(v.priorDraft);save();location.hash="preview";}
      }));
      if(v.reviewed)history.append(el("p","v"+(versions.indexOf(v)+1)+" · "+v.reviewed.map(i=>i.kind+" — "+i.action).join(" · ")));
    }
    container.append(history,row(button("Use approved brief",()=>{
      if(last.text===get().draft||confirm("Replace working text with this approved version?")){adopt(last.text);save();location.hash="preview";}
    }),button("Calendar & reminders",()=>$("sync").click())));
    if(state.checks.some(c=>c.reviewVersion)){
      const c=state.checks.find(c=>c.reviewVersion);
      container.append(button("Review affected criteria · "+c.label,()=>checks(c.id)));
    }
    if(state.events.some(e=>e.remote&&e.remote.seq!==e.seq))container.append(el("p","A Google Calendar update is pending. Review the milestone before syncing.","help"));
    const p=state.proposal;
    if(!p){
      message.oninput=()=>{state.message=message.value;save();};
      const preview=button("Preview impact",async()=>{
        if(!message.value.trim()){message.focus();return;}
        preview.disabled=message.disabled=true;status.textContent="Comparing with approved scope…";
        try{
          const result=await ai("changes",message.value);
          if(!preview.isConnected||last!==state.versions.at(-1))return;
          if(!result.items.length)throw Error("No supported change found. Try a more specific request.");
          state.proposal={...result,text:last.text,base:get().draft,items:result.items.map(item=>({...item,id:"change:"+crypto.randomUUID()}))};
          save();impact();
        }catch(e){status.textContent=e.message;}
        finally{preview.disabled=message.disabled=false;}
      },"button primary");
      container.append(el("p","Compare a new request with v"+versions.length+". No approved text will change during review."),message,preview,status);
      return;
    }
    const diagram=el("div","","impact-links");
    const overview=el("div");
    const renderComparison=proposed=>{
      diagram.replaceChildren();
      for(const item of p.items){
        const lines=affectedLines(last.text,item);
        const lane=el("div","","impact-lane");
        lane.dataset.kind=item.kind;
        const old=el("div");
        old.append(el("small","Possible match · v"+versions.length),el("p",lines[0]||"No clear match"));
        const revised=el("div");
        revised.append(el("strong",item.kind),el("p",item.text));
        if(proposed)lane.append(old,el("span","→"),revised);
        else lane.append(old);
        diagram.append(lane);
      }
    };
    const original=button("Original",()=>switchView(false)),proposal=button("Proposed",()=>switchView(true));
    function switchView(on){
      original.setAttribute("aria-pressed",String(!on));
      proposal.setAttribute("aria-pressed",String(on));
      renderComparison(on);
    }
    switchView(true);
    overview.append(row(original,proposal),diagram);
    const compare=el("div","","compare");
    const left=el("div"),right=el("div"),edit=field("Revised agreement",p.text);
    edit.maxLength=60000;
    left.append(el("h3","Approved · v"+versions.length),el("pre",last.text));
    right.append(el("h3","Proposed · v"+(versions.length+1)));
    for(const item of p.items){
      const line=el("div","","change-item");
      line.dataset.kind=item.kind;
      line.append(el("strong",item.kind),el("p",item.text),el("small","“"+item.quote+"”"));
      const target=el("select");
      target.ariaLabel="Original requirement affected";
      target.add(new Option("No original requirement replaced",""));
      for(const n of graph().nodes.values()){
        if(n.type==="requirement"&&n.origin!=="manual")target.add(new Option("Replace · "+n.label,n.id));
      }
      target.value=item.target||"";
      target.onchange=()=>{item.target=target.value;check.checked=false;validate();save();};
      const choice=el("select");
      choice.ariaLabel="Review "+item.kind;
      choice.add(new Option("Review this change",""));
      choice.add(new Option("Include agreed wording","include"));
      choice.add(new Option("Decline or defer","decline"));
      choice.value=item.action||"";
      const wording=field("Exact agreed wording",item.line||item.text);
      wording.rows=2;wording.hidden=choice.value!=="include";
      function revise(){
        item.action=choice.value;item.line=wording.value.trim();wording.hidden=item.action!=="include";
        check.checked=false;validate();save();
      }
      choice.onchange=wording.oninput=revise;
      const insert=button("Insert into revision",()=>{
        if(!item.line||edit.value.includes(item.line))return;
        edit.value+="\n\n"+item.line;edit.oninput();
      });
      insert.hidden=wording.hidden;
      choice.addEventListener("change",()=>insert.hidden=wording.hidden);
      line.append(choice,target,wording,insert);
      right.append(line);
    }
    right.append(el("h4","Edit the agreement to reflect accepted changes"),edit);
    compare.append(left,right);
    const check=el("input");check.type="checkbox";
    const label=el("label");label.append(check," I resolved conflicts, reviewed affected criteria, costs and dates, and the client approved this revision.");
    const accept=button("Approve v"+(versions.length+1),()=>{if(!accept.disabled)approve(edit.value);},"button primary");
    const auto=el("input"),consent=el("label");auto.type="checkbox";
    consent.append(auto," Update Google Calendar and notify existing guests on approval");
    function allowSync(){
      auto.checked=false;
      consent.hidden=!authorize||!state.events.find(e=>e.uid===schedule.value)?.remote;
    }
    const schedule=el("select"),date=el("input");
    schedule.ariaLabel="Reschedule milestone";date.type="datetime-local";date.ariaLabel="New confirmed date";
    schedule.add(new Option("Keep milestone dates unchanged",""));
    for(const e of state.events)schedule.add(new Option("Move "+e.title,e.uid));
    schedule.value=p.milestone||"";date.value=p.date||"";date.hidden=!schedule.value;
    allowSync();
    schedule.onchange=()=>{
      allowSync();
      const current=state.events.find(e=>e.uid===schedule.value);
      p.milestone=schedule.value;p.seq=current?.seq;date.hidden=!current;
      p.date=date.value=current?.date||"";check.checked=false;validate();save();
    };
    date.onchange=()=>{allowSync();p.date=date.value;check.checked=false;validate();save();};
    function validate(){
      const missing=p.items.some(i=>!i.action||i.action==="include"&&(!i.line||!edit.value.includes(i.line)));
      status.textContent=missing?"Review each change. Include the exact agreed wording in the revision.":"";
      accept.disabled=missing||!p.items.some(i=>i.action==="include")||!check.checked||!edit.value.trim()||edit.value.trim()===last.text.trim()||!!p.milestone&&!date.value;
    }
    check.onchange=validate;
    edit.oninput=()=>{p.text=edit.value;check.checked=false;validate();save();};
    validate();
    container.append(el("p","Draft · Original unchanged"),el("blockquote",state.message),overview,compare,
      el("h3","Potential impact · AI review"),el("p",p.answer),...state.checks.some(c=>c.approved)?[el("p","Check these approved criteria","eyebrow")]:[],
      ...state.checks.filter(c=>c.approved).map(c=>el("p",c.label+" · "+c.text)),schedule,date,consent,status,label,
      row(button("Discard preview",()=>{delete state.proposal;save();impact();}),accept),
      el("small","Approval updates your brief and map. The original client request stays available as evidence."));
  }

  $("sync").onclick=()=>{
    const picker=el("select");picker.ariaLabel="Milestone";
    picker.add(new Option("New milestone",""));
    state.events.forEach((event,i)=>picker.add(new Option(event.title,String(i))));
    const name=el("input"),date=el("input"),minutes=el("select"),email=el("input");
    name.placeholder="Milestone";name.value=project.title+" launch";
    date.type="datetime-local";date.ariaLabel="Local date and time";
    email.type="email";email.placeholder="Client email (optional for Google)";
    minutes.ariaLabel="Reminder";
    minutes.add(new Option("1 day before","1440"));minutes.add(new Option("1 hour before","60"));
    const result=el("div","","actions"),approved=el("input");approved.type="checkbox";
    const label=el("label");label.append(approved," The client confirmed this date and time.");
    const note=el("p","","help"),connection=el("p","","help");
    const connect=button(authorize?"Disconnect Google":"Connect Google Calendar",async()=>{
      if(authorize){disconnect();authorize=null;connect.textContent="Connect Google Calendar";connection.textContent="Disconnected locally.";return;}
      try{
        const id=await googleConfig;
        if(!id)throw Error("Google Calendar needs a web client ID. Calendar drafts and .ics downloads still work.");
        const request=await prepareGoogle(id);
        await request();authorize=request;connect.textContent="Disconnect Google";connection.textContent="Connected for this session.";
      }catch(e){connection.textContent=e.message;}
    });
    function reset(){approved.checked=false;result.replaceChildren();}
    picker.onchange=()=>{
      const event=state.events[picker.value];
      date.value=event?.instant?localTime(event.instant):event?.date||"";name.value=event?.title||project.title+" launch";minutes.value=event?.minutes||"1440";reset();
    };
    const selectEvent=picker.onchange;
    picker.onchange=()=>{
      selectEvent();
      const event=state.events[picker.value];
      email.value=event?.email||"";email.disabled=!!event?.remote;
      note.textContent=event?.remote?(event.seq===event.remote.seq?"Synced to Google":"Google update pending"):event?"Saved locally":"";
    };
    const pending=state.events.findIndex(e=>e.remote&&e.remote.seq!==e.seq);
    if(pending>=0)picker.value=String(pending);
    picker.onchange();
    for(const input of [date,name,email,minutes])input.oninput=reset;
    approved.onchange=()=>result.replaceChildren();
    dialog("Calendar & reminders",picker,note,name,el("small","30 minutes · "+Intl.DateTimeFormat().resolvedOptions().timeZone),date,minutes,email,label,
      button("Preview event",()=>{
        if(!date.value||!name.value.trim()||!approved.checked||!email.checkValidity()){
          result.textContent="Check the title, time, email and confirmation.";return;
        }
        const previous=state.events[picker.value];
        let event;
        try{
          event=reschedule({...previous,title:name.value.trim(),email:email.value.trim(),minutes:minutes.value,
            uid:previous?.uid||crypto.randomUUID(),seq:previous?.seq??-1},date.value,state.versions.length);
        }catch{result.textContent="Check the local date and time.";return;}
        const {ics,dates}=calendar(event.title,event.instant,event.minutes,event.uid,event.seq);
        const params=new URLSearchParams({action:"TEMPLATE",text:event.title,dates});
        if(event.email)params.set("add",event.email);
        const google=el("a","Open Google Calendar draft ↗","text-button");
        google.href="https://calendar.google.com/calendar/render?"+params;google.target="_blank";google.rel="noreferrer";
        function persist(){
          if(picker.value===""){picker.add(new Option(event.title,String(state.events.length)));picker.value=String(state.events.length);}
          state.events[picker.value]=event;picker.selectedOptions[0].textContent=event.title;save();
          note.textContent="Saved locally";
        }
        const send=button(event.remote?"Update Google event":event.email?"Create & invite client":"Create Google event",async()=>{
          if(!authorize){connection.textContent="Connect Google Calendar first.";return;}
          if(event.email&&!confirm("Send Google Calendar notifications to "+event.email+"?"))return;
          persist();send.disabled=true;
          try{
            await pushEvent(event);
            if(send.isConnected){picker.onchange();if(location.hash==="#changes")impact();}
          }catch(err){note.textContent="Saved locally. "+err.message;send.disabled=false;}
        },"button primary");
        result.replaceChildren(el("strong",event.title+" · "+new Date(event.instant).toLocaleString()),
          button("Save milestone",()=>{persist();picker.onchange();}),
          button("Save & download .ics",()=>{
            persist();
            const a=el("a");a.download="milestone.ics";a.href=URL.createObjectURL(new Blob([ics],{type:"text/calendar"}));a.click();
            setTimeout(()=>URL.revokeObjectURL(a.href),2000);
          }),send,...event.remote?[]:[google,el("small","A Google draft is independent. Use Create for linked updates.")]);
      },"button primary"),connect,connection,result);
  };
  function toggleCriterion(body,done){
    const matches=state.checks.filter(c=>c.approved&&c.label+" — "+c.text===body);
    if(matches.length!==1||matches[0].reviewVersion)return false;
    matches[0].done=done;
    return true;
  }
  return {load,show,next,checks,markdown,thread,toggleCriterion};
}
