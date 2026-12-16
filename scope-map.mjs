import {modes,subset,layout} from "./map-model.mjs";
import {viewport} from "./viewport.mjs";
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{
  const node=document.createElement(tag);node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
};
const svg=tag=>document.createElementNS("http://www.w3.org/2000/svg",tag);
const motion=()=>!matchMedia("(prefers-reduced-motion:reduce)").matches;
function icon(state){
  const s=svg("svg");
  s.setAttribute("class","icon");s.setAttribute("viewBox","0 0 24 24");s.setAttribute("aria-hidden","true");
  const d={inferred:"M12 2 22 12 12 22 2 12Z",excluded:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M6 6l12 12"};
  const item=svg(d[state]?"path":"use");
  if(d[state])item.setAttribute("d",d[state]);
  else item.setAttribute("href","#i-"+({neutral:"layers",awaiting:"clock"}[state]||state));
  s.append(item);return s;
}
function route(a,b,tree){
  if(b.spoke){
    const y=a.y+b.spoke*a.h/2;
    return "M0,"+y+" V"+b.y+" H"+(b.x-Math.sign(b.x)*b.w/2);
  }
  if(tree){
    const y=a.y+a.h/2,t=b.y-b.h/2,m=(y+t)/2;
    if(b.rail!==undefined)return "M"+a.x+","+y+" C"+a.x+","+(y+30)+" "+b.rail+","+(y+25)+" "+b.rail+","+(y+55)+" V"+b.y+" H"+(b.x-b.w/2);
    return "M"+a.x+","+y+" C"+a.x+","+m+" "+b.x+","+m+" "+b.x+","+t;
  }
  const sign=Math.sign(b.x-a.x)||1,x=a.x+sign*a.w/2,t=b.x-sign*b.w/2,m=(x+t)/2;
  return "M"+x+","+a.y+" C"+m+","+a.y+" "+m+","+b.y+" "+t+","+b.y;
}
export function scopeMap(detail){
  const stage=$("scopemap"),canvas=$("map-canvas"),world=$("world"),preview=$("map-preview");
  const cards=new Map(),paths=new Map(),collapsed=new Set();
  let graph,tree=false,mode="all",query="",focus="",selected="",first=true,pos=new Map(),previous="";
  const camera=viewport(canvas,world,()=>select(""));
  const filter=$("map-view");
  for(const [key,label] of Object.entries(modes)){
    filter.add(new Option(label,key));
    if(!["all","blockers"].includes(key)){
      const row=el("div","legend-row");row.dataset.state=key;
      row.append(icon(key),label);$("legend").append(row);
    }
  }
  $("legend").append(el("small","","Dashed lines are inferred links. Arrows indicate prerequisites."));
  function defaultCollapse(){
    collapsed.clear();
    if(graph.counts.all>12)for(const n of graph.nodes.values()){
      if(n.id!=="project"&&n.children&&(graph.counts.all>30||n.type==="group"||(canvas.clientWidth||innerWidth)<560))collapsed.add(n.id);
    }
  }
  function select(id,bring=false){
    selected=id;
    const near=new Set([id]);
    for(const {edge,path} of paths.values()){
      const active=edge.from===id||edge.to===id;
      if(active){near.add(edge.from);near.add(edge.to);}
      path.classList.toggle("linked",active);
      path.classList.toggle("dim",!!id&&!active);
    }
    for(const [key,card] of cards){
      card.classList.toggle("dim",!!id&&!near.has(key));
      card.firstChild.setAttribute("aria-pressed",String(id===key));
    }
    preview.hidden=!id;
    preview.replaceChildren();
    if(!id)return;
    const n=graph.nodes.get(id);
    const close=el("button","text-button","Close");
    close.onclick=()=>{select("");cards.get(id)?.firstChild.focus({preventScroll:true});};
    const head=el("div","panel-heading");head.append(el("h3","",n.label),close);preview.append(head);
    if(n.children && id!=="project"){
      const btn=el("button","text-button","Focus branch");
      btn.onclick=()=>{focus=id;collapsed.clear();select("");draw(true);};
      preview.append(btn);
    }
    for(const e of graph.edges.filter(e=>e.manual&&(e.from===id||e.to===id))){
      preview.append(el("p","help",(e.from===id?"Needs ":"Needed by ")+graph.nodes.get(e.from===id?e.to:e.from).label+" · linked by you"));
    }
    const links=graph.edges.filter(e=>(e.from===id||e.to===id)&&e.inferred);
    if(links.length)preview.append(el("p","help","Inferred from related wording · "+links.map(e=>graph.nodes.get(e.from===id?e.to:e.from).label).join(", ")));
    detail(preview,n);
    if(bring)camera.reveal(pos.get(id),canvas.clientWidth>680?350:0);
  }
  function makeCard(n){
    const card=el("div","map-node "+n.type);
    const btn=el("button","node-face");
    btn.onclick=()=>select(n.id===selected?"":n.id,true);
    btn.onfocus=()=>{if(btn.matches(":focus-visible"))camera.reveal(pos.get(n.id));};
    card.append(btn);
    if(n.children&&n.id!=="project"){
      const toggle=el("button","branch-toggle");
      toggle.onclick=()=>{
        if(collapsed.has(n.id))collapsed.delete(n.id);else collapsed.add(n.id);
        draw(true);
      };
      card.append(toggle);
    }
    world.append(card);return card;
  }
  function draw(fit=false){
    if(!graph||stage.hidden)return;
    const view=subset(graph,{mode,query,focus,collapsed});
    const ids=new Set(view.nodes.map(n=>n.id));
    if(!ids.has(selected))selected="";
    for(const [key,card] of cards)if(!ids.has(key)){
      cards.delete(key);
      if(motion()){
        card.inert=true;
        card.animate([{opacity:1},{opacity:0}],{duration:130,fill:"forwards"}).onfinish=()=>card.remove();
      }else card.remove();
    }
    for(const opt of filter.options)opt.textContent=modes[opt.value]+" ("+graph.counts[opt.value]+")";
    $("mind").setAttribute("aria-pressed",String(!tree));$("tree").setAttribute("aria-pressed",String(tree));
    $("branches").textContent=collapsed.size?"Expand all":"Collapse all";
    $("branches").disabled=!view.nodes.some(n=>n.id!=="project"&&n.children);
    $("unfocus").hidden=!focus;
    const note=$("map-note");
    note.textContent=!view.hits.size?"No matching items in this view":graph.cycles.length?"Circular links shown as peers · No order assumed":
      mode==="blockers"?"Ranked by affected requirements, tracked decisions and question order":tree?"Structure only · No assumed work order":"";
    note.hidden=!note.textContent;
    for(const n of view.nodes){
      const card=cards.get(n.id)||makeCard(n);
      cards.set(n.id,card);
      const btn=card.firstChild;
      const context=!view.hits.has(n.id)&&n.state!=="neutral";
      card.classList.toggle("context",context);
      const state=n.state,changed=card.dataset.state&&card.dataset.state!==state;
      card.dataset.state=state;
      const body=el("span","node-body");
      body.append(el("strong","",mode==="blockers"&&n.rank?"#"+n.rank+" · "+n.label:n.label));
      const meta=n.id==="project"?n.detail:n.type==="group"?n.children+" items":
        (context?"Context · ":"")+(n.origin==="manual"?"Manual":n.origin==="agreement"?"Approved change":n.outcome==="sufficient"&&n.resolution==="pending_review"?"Pending review":modes[state]);
      body.append(el("small","",meta+(n.total?" · "+n.open+" open":"")));
      if(n.total){
        const progress=el("progress","");progress.max=n.total;progress.value=n.total-n.open;
        progress.setAttribute("aria-label",progress.value+" of "+n.total+" decisions settled");body.append(progress);
      }
      btn.replaceChildren(icon(state),body);
      if(changed&&state==="confirmed"&&motion())btn.firstChild.animate([{transform:"scale(.55)"},{transform:"scale(1)"}],250);
      if(card.children[1]){
        const toggle=card.children[1],closed=collapsed.has(n.id);
        toggle.hidden=!closed&&!view.edges.some(e=>e.from===n.id);
        toggle.textContent=closed?"+":"−";toggle.setAttribute("aria-expanded",String(!closed));
        toggle.setAttribute("aria-label",(closed?"Expand ":"Collapse ")+n.label);
      }
    }
    const compact=canvas.clientWidth<560;
    world.classList.toggle("compact",compact);
    const sizes=new Map([...cards].map(([id,c])=>[id,{w:c.offsetWidth,h:c.offsetHeight}]));
    const next=layout(view,sizes,tree,compact);
    const signature=JSON.stringify([...next]);
    let i=0;
    for(const [id,p] of next){
      const card=cards.get(id);
      card.style.transform="translate("+(p.x-p.w/2)+"px,"+(p.y-p.h/2)+"px)";
      if(!pos.has(id)&&motion())card.firstChild.animate([{opacity:0,scale:".94"},{opacity:1,scale:"1"}],
        {duration:260,delay:first?Math.min(640,p.level*145+i++*17):95,fill:"backwards"});
    }
    pos=next;
    const keep=new Set();
    for(const edge of view.edges){
      const id=edge.from+"|"+edge.to;
      keep.add(id);
      let path=paths.get(id)?.path;
      if(!path){
        path=svg("path");if(!edge.inferred)path.setAttribute("pathLength","1");
        $("wires").append(path);
        if(motion()&&!edge.inferred)path.animate([{strokeDasharray:"1",strokeDashoffset:1},{strokeDasharray:"1",strokeDashoffset:0}],
          {duration:360,delay:first?pos.get(edge.from).level*180+110:0,fill:"backwards"});
      }
      paths.set(id,{edge,path});
      path.classList.toggle("inferred",!!edge.inferred);
      if(edge.type==="depends_on"||edge.type==="precedes")path.setAttribute("marker-end","url(#arrow-tip)");
      const target=graph.nodes.get(edge.to);
      path.dataset.state=target.state;
      path.setAttribute("d",route(pos.get(edge.from),pos.get(edge.to),tree));
    }
    for(const [id,w] of paths)if(!keep.has(id)){w.path.remove();paths.delete(id);}
    camera.measure(pos);
    if(first||fit||signature!==previous)camera.fit(!first);
    previous=signature;first=false;
    select(selected);
  }
  function layoutMode(value){tree=value;draw(true);}
  new ResizeObserver(()=>{
    if(canvas.clientWidth&&world.classList.contains("compact")!==(canvas.clientWidth<560))draw(true);
  }).observe(canvas);
  $("mind").onclick=()=>layoutMode(false);
  $("tree").onclick=()=>layoutMode(true);
  function filterView(){
    mode=filter.value;query=$("map-search").value;
    if(mode==="all"&&!query&&!focus)defaultCollapse();else collapsed.clear();
    draw(true);
  }
  filter.onchange=filterView;$("map-search").oninput=filterView;
  $("unfocus").onclick=()=>{focus="";filterView();};
  $("branches").onclick=()=>{
    if(collapsed.size)collapsed.clear();
    else for(const n of graph.nodes.values())if(n.id!=="project"&&n.children)collapsed.add(n.id);
    draw(true);
  };
  function wide(value){
    $("review").classList.toggle("map-wide",value);
    $("wide").title=value?"Exit expanded workspace":"Expand workspace";
    $("wide").setAttribute("aria-label",$("wide").title);
  }
  $("wide").onclick=()=>wide(!$("review").classList.contains("map-wide"));
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&!stage.hidden&&!document.querySelector("dialog[open]")){
      if($("review").classList.contains("map-wide"))wide(false);
      else select("");
    }
  });
  return {
    inspect(id){
      if(!graph.nodes.has(id))return;
      focus=query=selected="";mode=filter.value="all";$("map-search").value="";
      collapsed.clear();draw(true);select(id,true);
    },
    update(model,reset=false){
      graph=model;
      if(reset){
        first=true;tree=false;selected=focus=query="";mode="all";
        filter.value="all";$("map-search").value="";defaultCollapse();
        for(const c of cards.values())c.remove();
        for(const w of paths.values())w.path.remove();
        paths.clear();cards.clear();pos.clear();
      }
      draw();
    },
    show(open){
      stage.hidden=!open;
      $("review").classList.toggle("map-open",open);
      $("view-request").hidden=$("map-readiness").hidden=!open;
      if(open)draw();else wide(false);
    }
  };
}
