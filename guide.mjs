// Each crop describes the relevant area of a 1458 × 996 offline demo screenshot.
const topics = [
  ["start","Start a brief","From a message to a project plan",
    "Paste the client’s own words. BriefReady separates what they asked for from what you still need to ask.",
    [410,428,855,280],
    "Paste a chat or email into New brief. Choose Website, Mobile app, Design, E-commerce or Custom.",
    "Check for private details, then select Analyse. Live analysis sends the text to your AI provider.",
    "No request yet? Choose Try an example below, pick Hospital website and analyse the unchanged sample offline."],
  ["mask","Mask private details","Choose what the AI sees",
    "Masking hides common contact details before analysis. Your original text stays editable in the message box.",
    [475,430,510,296],
    "Click the shield in the message box once. Masking on means the next request will use placeholders.",
    "Open Settings and check the masked preview for emails, phone numbers, links and UPI IDs.",
    "Remove names, addresses and anything else sensitive yourself. Click the shield again to turn masking off."],
  ["scope","Read the analysis","What did the client actually ask for?",
    "The hospital asked for booking. That confirms the feature, but how booking works still needs a decision.",
    [253,493,1168,332],
    "Open Scope. Select a confirmed item to see the client’s original words. Unclear means vague wording. Missing means a decision wasn’t mentioned.",
    "Review exclusions and optional suggestions separately. Only approve extra work after the client agrees.",
    "Open Breakdown beside Brief readiness. It counts settled decisions, not tasks completed or the number of features."],
  ["scopemap","Explore ScopeMap","See what’s holding up a feature",
    "ScopeMap connects each feature to the decisions behind it. Booking can be green while schedules and cancellation rules remain open.",
    [257,330,895,295],
    "Open ScopeMap after analysis. Mind Map groups related work. Dependency Tree shows which decisions sit under each feature.",
    "Select a feature to inspect it. Open a branch with + or use Focus branch. Dashed links are inferred, so check them with the client.",
    "Choose Blockers in the filter or open Dependencies to find decisions that affect several features. Drag to pan and use Fit to see the whole map."],
  ["questions","Copy client questions","Ask the client in plain language",
    "Turn open decisions into a short message you can paste into WhatsApp or email. BriefReady never sends it for you.",
    [273,489,1121,312],
    "Open Questions. Start with Ask before quoting, then review Follow-up.",
    "Expand one question and choose Copy question. For a list, Copy unanswered skips recorded replies. Copy all includes every listed question.",
    "Paste into the client’s chat, review the wording and send it yourself. Use Mark as asked to track a pending reply."],
  ["replies","Check a reply","Does the answer settle the question?",
    "“Soon” still leaves the launch date open. A specific date gives you something you can confirm.",
    [290,588,885,325],
    "Open Questions, expand the matching question and paste the client’s exact answer into Client reply.",
    "Choose Check reply. If the answer is incomplete, ask for the missing detail. Saving an answer alone does not settle it.",
    "Review the evidence and choose Confirm resolution when available. Reopen question if the answer changes."],
  ["brief","Copy the brief","Share the agreed work",
    "Use the brief as a draft for your client. Check deliverables, exclusions and outstanding questions before sharing.",
    [720,475,700,223],
    "Choose Open brief or the Brief tab. Click the text to edit it, or use Edit Markdown.",
    "Select Copy brief and paste it into a document or email. Use Download .md if you want a Markdown file.",
    "After new answers, review any notice about saved edits. Use generated brief shows the updated version. Restore my edits brings back your wording."],
  ["chat","Ask ScopeChat","Get help with this project",
    "ScopeChat uses your current project. Try asking, “What should I clarify before I quote for booking?”",
    [734,286,720,394],
    "After analysis, click the chat bubble at the bottom right. Pick a suggested question or type your own.",
    "Expand the chat for a longer conversation. Use Copy question when a suggested client question appears.",
    "Check the answer against Scope. An AI suggestion is not client approval."],
  ["changes","Review changes","Spot extra work with ScopeGuard",
    "A client agreed to a simple form. Now they want live booking. Compare the new request before promising a price.",
    [260,486,1140,361],
    "After the client agrees, open Changes, review the brief and choose Save approved scope · v1.",
    "Paste the new request and select Preview impact. Check suggested matches, affected work, cost and timing.",
    "Include or decline each change, edit the revised agreement and get client approval before saving the next version."],
  ["criteria","Define done","Set a clear test with ScopeCheck",
    "For example, “When a visitor submits a request, reception receives it and the visitor sees a confirmation.”",
    [416,306,635,390],
    "Go to Brief → Acceptance criteria. Choose a confirmed deliverable.",
    "Write an observable result and choose Add draft, or use Suggest with AI. Edit or reject anything the client hasn’t agreed to.",
    "Choose Approve criterion to include it in the checklist. Tick it only after you test the result."],
  ["calendar","Plan a milestone","Save an agreed date",
    "ScopeSync turns a confirmed date into a milestone. Export a calendar file without connecting an account.",
    [414,370,638,365],
    "In Brief, open Calendar & reminders. Enter a milestone title, local date and time.",
    "Confirm the client agreed to the date and choose Preview event. Check the time and reminder.",
    "Choose Save milestone or Save & download .ics. Import the file into your calendar. Recent briefs stay in this browser."]
];

export function installGuide(){
  const $=id=>document.getElementById(id);
  const guide=$("guide"),index=$("guide-index"),picker=$("guide-picker");
  const image=$("guide-image"),zoom=$("guide-zoom"),share=$("guide-share").querySelector("span");
  let current=0, timer;
  function render(i){
    current=i;
    const [slug,,title,summary,[x,y,width,height],...steps]=topics[i];
    for(const [n,button] of Array.from(index.children).entries()){
      if(i===n)button.setAttribute("aria-current","step");
      else button.removeAttribute("aria-current");
    }
    picker.value=slug;
    $("guide-count").textContent="Topic "+(i+1)+" of "+topics.length;
    $("guide-heading").textContent=title;
    $("guide-summary").textContent=summary;
    $("guide-shot").style.aspectRatio=width+"/"+height;
    $("guide-shot").style.setProperty("--crop-ratio",width/height);
    image.style.width=145800/width+"%";
    image.style.left=-100*x/width+"%";
    image.style.top=-100*y/height+"%";
    image.alt="Hospital website example · "+topics[i][1];
    image.src="guide/"+slug+".png";
    $("guide-steps").replaceChildren(...steps.map(text=>{
      const item=document.createElement("li");
      const actions=/(Copy unanswered|Copy question|Copy all|Copy brief|Download \.md|Open brief|Check reply|Confirm resolution|Reopen question|Mark as asked|Dependencies|Focus branch|Mind Map|Dependency Tree|Blockers|Breakdown|New brief|Try an example|Masking on|Settings|Analyse|Edit Markdown|Preview impact|Save approved scope · v1|Acceptance criteria|Add draft|Suggest with AI|Approve criterion|Calendar & reminders|Preview event|Save milestone|Save & download \.ics)/g;
      text.split(actions).forEach((part,n)=>{
        if(n%2===0)item.append(part);
        else {const action=document.createElement("strong");action.textContent=part;item.append(action);}
      });
      return item;
    }));
    $("guide-back").disabled=i===0;
    $("guide-next").textContent=i===topics.length-1?"Done":"Next →";
    $("guide-content").scrollTop=0;
    $("guide-url").hidden=true;
    share.textContent="Copy link";
    if(guide.open)index.children[i].scrollIntoView({block:"nearest"});
  }
  topics.forEach(([slug,name],i)=>{
    const button=document.createElement("button");
    button.textContent=name;
    button.onclick=()=>render(i);
    index.append(button);
    picker.add(new Option((i+1)+". "+name,slug));
  });
  picker.onchange=()=>render(picker.selectedIndex);
  $("guide-back").onclick=()=>render(current-1);
  $("guide-next").onclick=()=>current===topics.length-1?guide.close():render(current+1);
  $("guide-try").onclick=()=>{guide.close();$("templates-panel").showModal();};
  $("guide-shot").onclick=()=>{
    const full=zoom.querySelector("img");
    full.src=image.src;full.alt=image.alt;
    zoom.showModal();
    const [x,y,width,height]=topics[current][4],pane=full.parentElement;
    const scale=full.clientWidth/1458;
    pane.scrollTo((x+width/2)*scale-pane.clientWidth/2,(y+height/2)*scale-pane.clientHeight/2);
  };
  $("guide-share").onclick=async()=>{
    const selected=current;
    const link=new URL(location.pathname,location.origin);
    link.searchParams.set("guide",topics[selected][0]);
    try{
      await navigator.clipboard.writeText(link.href);
      if(current!==selected)return;
      share.textContent="Link copied";
      clearTimeout(timer);
      timer=setTimeout(()=>share.textContent="Copy link",2000);
    }catch{
      if(current!==selected)return;
      const field=$("guide-url");
      field.value=link.href;field.hidden=false;field.select();
    }
  };
  const url=new URL(location.href);
  const initial=topics.findIndex(([slug])=>slug===url.searchParams.get("guide"));
  if(initial>=0){
    render(initial);
    guide.showModal();
    function clearLink(){
      const clean=new URL(location.href);
      clean.searchParams.delete("guide");
      history.replaceState(history.state,"",clean);
    }
    guide.addEventListener("beforetoggle",clearLink,{once:true});
    guide.addEventListener("close",()=>{
      if(new URL(location.href).searchParams.has("guide"))clearLink();
    },{once:true});
  }
  for(const trigger of document.querySelectorAll('[data-panel="guide"]')){
    trigger.addEventListener("click",()=>render(current));
  }
}
