import {allQuestions,readinessWithAnswers} from "../shared.mjs";
import {restoreScope,confirmedAnswers} from "../scope-data.mjs";

const $ = id => document.getElementById(id);
const node = (tag,text="",cls="") => {
  const item=document.createElement(tag);
  item.textContent=text;
  item.className=cls;
  return item;
};

// Row-major order within each local illustration sheet.
const sheets = {
  projects:"hospital shopping food education fitness real_estate travel mobile_app website",
  industries:"legal finance logistics salon events photography automotive agriculture saas design folder gaming music construction pets dental",
  specialties:"pharmacy wedding hotel fashion video coffee dessert sports environment charity marketing security books jewellery furniture business"
};
const library = new Map();
for(const [sheet,order] of Object.entries(sheets)){
  const keys=order.split(" ");
  const size=Math.sqrt(keys.length);
  keys.forEach((key,index)=>library.set(key,{sheet,size,index}));
}
const topics = [
  ["photography",/photograph\w*|photo studio/], ["dental",/dental|dentist/],
  ["pharmacy",/pharmacy|medicines?/], ["pets",/pets?|veterinary|vet/],
  ["coffee",/coffee|caf[eé]/], ["dessert",/ice cream|desserts?|bakery/],
  ["wedding",/weddings?|bridal/], ["hotel",/hotels?|resorts?|hostels?/],
  ["fashion",/fashion|clothing|apparel/], ["video",/videos?|cinema|films?/],
  ["sports",/sports?|cricket|football/], ["environment",/sustainability|environment|recycling/],
  ["charity",/charity|ngo|nonprofit/], ["marketing",/marketing|advertising/],
  ["security",/security|cybersecurity/], ["books",/books?|bookstore|library/],
  ["jewellery",/jewell?ery|diamonds?/], ["furniture",/furniture|interior design/],
  ["gaming",/games?|gaming/], ["music",/music|musician|band/],
  ["construction",/construction|builders?/], ["legal",/legal|law|lawyers?|attorney/],
  ["finance",/finance|financial|bank|accounting/], ["logistics",/logistics|courier|shipping/],
  ["salon",/beauty|salon|barber|spa/], ["events",/events?|conference/],
  ["automotive",/automotive|cars?|garage/], ["agriculture",/agriculture|farming|farms?/],
  ["saas",/saas|cloud software/], ["hospital",/healthcare|clinic|hospital/],
  ["fitness",/fitness|gym|yoga/], ["real_estate",/real estate|property/],
  ["food",/food|restaurant/], ["education",/education|school|college|coaching institute/],
  ["travel",/travel|tourism/], ["shopping",/shop|store|e-commerce|retail/],
  ["business",/consulting|corporate/]
].map(([key,re])=>[key,new RegExp("\\b(?:"+re.source+")\\b","i")]);

export function artworkFor({analysis:a={},type,artwork}){
  if(library.has(artwork))return artwork;
  const match=text=>topics.find(([,pattern])=>pattern.test(text))?.[0];
  const specific=match(a.title);
  if(specific)return specific;
  if(library.has(a.iconKey)&&!["website","mobile_app","design","shopping"].includes(a.iconKey))return a.iconKey;
  return match(a.industry) || (library.has(a.iconKey) && !["website","mobile_app"].includes(a.iconKey) ? a.iconKey : null)
    || new Map([["website","website"],["mobile app","mobile_app"],["design","design"],["e-commerce","shopping"]]).get(type.toLowerCase())
    || (library.has(a.iconKey)?a.iconKey:"folder");
}

const outlines={
  hospital:"M4 21V5h16v16H4M9 21v-5h6v5M9 10h6m-3-3v6",
  shopping:"M5 8h14l2 13H3L5 8m4 2V6a3 3 0 0 1 6 0v4",
  education:"M2 9l10-5 10 5-10 5L2 9m4 2v6l6 3 6-3v-6m4-2v7",
  fitness:"M3 8v8m3-11v14m12-14v14m3-11v8M6 12h12",
  food:"M5 3v6q3 4 6 0V3M8 3v18m10 0V3q-5 3-4 11h4",
  coffee:"M3 8h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6V8m14 1h2a3 3 0 0 1 0 6h-2M7 3v2m5-2v2",
  real_estate:"M2 11l10-8 10 8m-17-2v12h14V9M10 21v-7h4v7",
  travel:"M2 14l8-6V4a2 2 0 0 1 4 0v4l8 6v2l-8-3v5l3 3-5-1-5 1 3-3v-5l-8 3z",
  mobile_app:"M6 2h12v20H6zM11 18h2",
  website:"M2 5h20v15H2zM2 10h20M6 7.5h.1m3 0h.1",
  legal:"M12 3v18m-6 0h12M3 6h18M5 6l-4 9h8zM19 6l-4 9h8z",
  finance:"M3 21h18M5 17v-5h3v5zm6 0V8h3v9zm6 0V3h3v14z",
  logistics:"M2 17V5h12v12H8m6-9h4l4 5v4h-2M4 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0m12 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0",
  photography:"M2 7h5l2-3h6l2 3h5v13H2zM8 13a4 4 0 1 0 8 0 4 4 0 0 0-8 0",
  events:"M3 5h18v16H3zM7 3v5m10-5v5M3 11h18m-14 5h3",
  design:"M3 21l2-6L17 3l4 4L9 19zM14 6l4 4M5 15l4 4",
  folder:"M2 5h8l3 3h9v12H2z",security:"M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 11l3 3 5-5",
  music:"M9 17V6l11-3v12M9 17a3 3 0 1 1-3-3h3m11 1a3 3 0 1 1-3-3h3",
  books:"M3 4h5v16H3zm5 0h5v16H8zm6 2 4-1 4 14-4 1z",
  business:"M2 7h20v13H2zM8 7V4h8v3M2 12l10 2 10-2",
  environment:"M4 18Q0 5 21 3q0 20-17 15zm-2 4L15 10",
  wedding:"M12 21 3 12C-2 4 7 0 12 7c5-7 14-3 9 5z",
  video:"M2 6h13v12H2zM15 11l7-4v10l-7-4",
  jewellery:"M2 9l5-5h10l5 5-10 12zM2 9h20M8 9l4 12 4-12-4-5z",
  automotive:"M3 18V11l3-6h12l3 6v7H3zm0-7h18M6 14h2m8 0h2M5 18v2m14-2v2",
  salon:"M9 8l12 12m0-16L9 16M3 6a3 3 0 1 0 6 0 3 3 0 0 0-6 0m0 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0",
  gaming:"M8 6h8q5 0 6 12-1 4-7-2H9q-6 6-7 2Q3 6 8 6zM6 11h4m-2-2v4m7-2h.1m3-2h.1",
  furniture:"M5 11V7q0-3 3-3h8q3 0 3 3v4M3 18v-7h3v3h12v-3h3v7zM5 18v2m14-2v2",
  dental:"M12 5C2 0 1 8 6 20q2 3 3-2 3-11 6 0 1 5 3 2C23 8 22 0 12 5z",
  pets:"M5 16q7-13 14 0 2 6-7 3-9 3-7-3M4 9v1m5-6v2m6-2v2m5 3v1",
  dessert:"M6 10a6 6 0 0 1 12 0q5 1 1 3H5q-4-2 1-3zm1 3 5 9 5-9",
  marketing:"M2 9h6l12-5v16L8 15H2zM8 9v6m-4 0 2 6h4l-2-6",
  fashion:"M8 3q4 6 8 0l6 5-4 4-2-2v11H8V10l-2 2-4-4z",
  construction:"M2 16h20v3H2zM4 16Q4 5 12 5t8 11M10 10V4h4v6",
  sports:"M2 12a10 10 0 1 0 20 0 10 10 0 0 0-20 0M2 12h20M12 2v20M5 5q8 7 0 14M19 5q-8 7 0 14",
  hotel:"M3 5v15m18 0v-9H3m0 5h18M6 8h3m3 3V6h7v5",
  pharmacy:"M5 12l7-7a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7-7zM8 8l8 8",
  agriculture:"M12 22V8M12 16Q3 17 3 7q9 0 9 9zm0-5Q12 2 21 2q0 9-9 9",
  charity:"M2 15h6l5 1h5l4-3M2 20h5l8 2 7-5M12 12 7 7C4 2 10 1 12 5c2-4 8-3 5 2z",
  saas:"M6 19a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8z"
};
function lineIcon(path){
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("aria-hidden","true");
  const shape=document.createElementNS(svg.namespaceURI,"path");
  shape.setAttribute("d",path);
  svg.append(shape);
  return svg;
}
function illustration(entry) {
  const image=node("i","","project-art");
  const key=artworkFor(entry);
  const {size,index,sheet}=library.get(key);
  image.dataset.icon=key;
  if(!$("art-mode").checked){
    image.classList.add("line-tile");
    image.append(lineIcon(outlines[key]||outlines.folder));
    return image;
  }
  image.style.backgroundImage="url(home/"+sheet+".webp)";
  image.style.backgroundSize=size*100+"% "+size*100+"%";
  image.style.backgroundPosition=(index%size)*100/(size-1)+"% "+Math.floor(index/size)*100/(size-1)+"%";
  return image;
}

function details(entry){
  if(entry.pendingBrief)return {};
  const a=entry.analysis;
  const scope=restoreScope(a,entry),answers=confirmedAnswers(a,scope);
  const questions=allQuestions(a);
  const open=a.questions.filter((q,i)=>!answers[i]);
  const date=answers[questions.findIndex(q=>q.id==="deadline")]?.text ||
    (a.deadline.status==="clear" && a.deadline.quote);
  const score=a.readinessBreakdown && readinessWithAnswers(a,answers);
  return {open,date:entry.due||date,score,scope,answers};
}

function projectRow(entry,open){
  const {score,date}=details(entry);
  const row=node("button","","project-row");
  const name=node("span");
  name.append(node("strong",entry.name||entry.analysis.title),node("small",date ? "Target · "+date : [entry.client||entry.analysis?.industry,entry.type].filter(Boolean).join(" · ")));
  row.append(illustration(entry),name,node("b",entry.pendingBrief?"Draft":entry.sample?"Offline demo":score?.percentage!=null?score.percentage+"% ready":"Open brief"));
  row.onclick=()=>open(entry);
  return row;
}

export function installHome({readRecent,openRecent,loadTemplate,setArtwork,drafts,signedIn,demo,missingCount}){
  const mine=entry=>demo||!entry.sample;
  const mode=$("art-mode");
  try{mode.checked=localStorage.getItem("br.3d")==="yes";}catch{}
  mode.onchange=()=>{
    try{localStorage.setItem("br.3d",mode.checked?"yes":"no");}catch{}
    render();
  };
  const shortcuts=["file","questions","cost","preview","approval","checks"];
  const paths={file:outlines.folder,questions:"M3 4h18v13H9l-6 4zM7 9h10m-10 4h6",cost:"M5 2h14v20H5zM8 6h8m-8 4h1m3 0h1m3 0h.1M8 14h1m3 0h1m3 0h.1M8 18h5",preview:"M5 2h10l4 4v16H5zM9 10h6m-6 4h6m-6 4h4",approval:outlines.security,checks:"M5 5h14v16H5zM9 3h6v4H9zM8 14l3 3 5-6",create:"M12 5v14M5 12h14"};
  for(const [i,item] of document.querySelectorAll(".shortcuts i,#start-tools i").entries()){
    item.className="line-tile";
    item.append(lineIcon(paths[shortcuts[i]||["file","create","cost","preview"][i-6]]));
  }
  function iconButton(entry){
    const trigger=node("button","","change-art");
    trigger.title="Change icon for "+(entry.name||entry.analysis.title);
    trigger.setAttribute("aria-label",trigger.title);
    trigger.append(illustration(entry));
    trigger.onclick=()=>{
      const dialog=$("icon-picker");
      $("art-project").textContent=entry.name||entry.analysis.title;
      $("art-error").textContent="";
      function select(key){
        if(!setArtwork(entry,key)){
          $("art-error").textContent="Couldn’t save this icon. Reopen the project list and try again.";
          return;
        }
        dialog.close();
        render();
      }
      $("art-reset").onclick=()=>select(null);
      $("art-options").replaceChildren(...Array.from(library.keys(),key=>{
        const b=node("button");
        b.append(illustration({artwork:key}));
        b.title=key.replaceAll("_"," ");
        b.setAttribute("aria-label",b.title);
        b.setAttribute("aria-pressed",String(key===artworkFor(entry)));
        b.onclick=()=>select(key);
        return b;
      }));
      dialog.showModal();
    };
    return trigger;
  }
  const field=$("display-name");
  try{field.value=localStorage.getItem("br.name")||"";}catch{/* Use a generic greeting. */}
  function greet(){
    const name=field.value.trim();
    $("home-title").textContent=name?"Hi "+name+", what’s next?":"What’s next?";
    const profile=$("home-profile");
    profile.querySelector("span").textContent=name?Array.from(name)[0].toUpperCase():"B";
    profile.querySelector("strong").textContent=name||"Settings";
  }
  field.oninput=()=>{
    greet();
    try{localStorage.setItem("br.name",field.value.trim());}catch{/* Session only. */}
  };
  $("home-theme").onclick=()=>$("theme-toggle").click();
  $("home-new").onclick=()=>{
    loadTemplate($("home-paste").value);
    $("home-paste").value="";
  };
  $("start-file").onclick=$("home-file").onclick=()=>$("text-file").click();
  $("text-file").onchange=async event=>{
    const file=event.target.files[0];
    event.target.value="";
    if(!file)return;
    const page=$("home").hidden?$("request"):$("home");
    const error=page===$("home")?$("file-error"):$("request-error");
    error.textContent="";
    try{
      if(!/\.txt$/i.test(file.name)||file.size>48000)throw Error();
      const value=await file.text();
      if(!value.trim()||value.includes("\0")||value.length>12000)throw Error();
      if(!page.hidden)loadTemplate(value);
    }catch{error.hidden=false;error.textContent="Choose a non-empty .txt file with up to 12,000 characters.";}
  };
  $("rate-panel").oninput=()=>{
    const hours=$("hours").valueAsNumber,rate=$("rate").valueAsNumber;
    const total=hours*rate;
    $("total").value=hours>=0&&rate>=0&&Number.isFinite(total)
      ? total.toLocaleString("en-IN",{style:"currency",currency:"INR"}) : "Enter hours and rate";
  };

  for(const trigger of document.querySelectorAll("#home [data-action],#start-tools [data-action]")){
    trigger.onclick=()=>{
      const entries=readRecent().filter(mine);
      const options=$("project-options");
      const picker=$("pick-project");
      options.replaceChildren(node("p",entries.length?(signedIn?"Your projects":"Saved in this browser"):"Analyse a client request first.","help"));
      for(const entry of entries){
        options.append(projectRow(entry,item=>{
          picker.close();
          openRecent(item,trigger.dataset.action);
        }));
      }
      const add=node("button","+ Paste a new request","text-button");
      add.onclick=()=>{picker.close();loadTemplate("");};
      options.append(add);
      picker.showModal();
    };
  }

  function render(){
    greet();
    const entries=[...readRecent(),...drafts()].filter(mine).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
    const list=$("home-projects");
    list.replaceChildren(...entries.slice(0,3).map(entry=>{
      const row=projectRow(entry,item=>openRecent(item));
      if(entry.sample)return row;
      const group=node("div","","saved-project");
      row.querySelector(".project-art").remove();
      group.append(iconButton(entry),row);
      return group;
    }));
    document.querySelector(".projects-title h2").textContent=demo?"Demo projects":"My projects";
    document.querySelector(".projects-title button").hidden=!entries.length;
    const target=entries.find(entry=>!entry.pendingBrief)||entries[0];
    const next=$("home-next");
    next.replaceChildren();
    next.hidden=!target;
    const analysed=entries.some(e=>!e.pendingBrief);
    for(const el of document.querySelectorAll("#home [data-action],#start-tools [data-action],.shortcuts,.home-wrap>h2"))el.hidden=!analysed;
    if(!target){
      const empty=node("div","","empty-projects");
      empty.append(lineIcon(outlines.folder),node("strong","No projects yet"),node("span","Paste a request or create your first project."));
      list.append(empty);
      return;
    }
    if(target.pendingBrief){
      const start=node("button","Add client request →","home-primary");
      start.onclick=()=>openRecent(target);
      next.replaceChildren(illustration(target),node("small","Draft"),node("h2",target.name),node("p",target.client||target.type),start);
      return;
    }
    const {score,answers,scope,open,date}=details(target);
    const header=node("button","","resume-project"),caption=node("span");
    header.onclick=()=>openRecent(target);
    const tank=node("span","","water-level");
    const percent=score?.percentage;
    tank.style.setProperty("--level",(percent??0)+"%");
    tank.toggleAttribute("data-edge",!percent||percent===100);
    tank.append(node("i"),node("strong",percent==null?"—":percent+"%"));
    caption.append(node("small","Continue working →"),node("h2",target.name||target.analysis.title),
      node("span",score?.totalCount?("Brief readiness · "+Number(score.earned.toFixed(2))+" of "+score.available+" weighted points"):"Brief readiness unavailable"));
    if(date)caption.append(node("span","Target · "+date));
    header.append(tank,caption);
    const metrics=node("div","","project-metrics");
    for(const [count,label,action] of [[open.length,"Questions to ask","questions"],[missingCount(target,scope,answers),"Missing details","missing"]]){
      const b=node("button");
      b.append(node("strong",String(count)),node("span",label),node("span","›"));
      b.onclick=()=>openRecent(target,action);
      metrics.append(b);
    }
    const steps=node("div","","brief-steps");
    steps.setAttribute("aria-label","Project progress");
    const approved=target.analysis.workspace?.versions?.findLast(v=>v.agreementId);
    const stages=[
      ["Analysed",true,undefined],
      [open.length?"Ask client":"Questions clear",!open.length,"questions"],
      [approved?"Approved v"+approved.agreementVersion:"Client approval",!!approved,"approval"]
    ];
    for(const [name,done,action] of stages){
      const step=node("button",name);
      step.classList.toggle("done",done);
      step.onclick=()=>openRecent(target,action);
      steps.append(step);
    }
    next.append(header,metrics,steps);
  }
  return {render,iconButton};
}
