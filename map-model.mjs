import {projectScope,questionId,requirementId} from "./scope-data.mjs";
import {allQuestions} from "./shared.mjs";

export const modes={all:"Full Scope",missing:"Missing",unclear:"Unclear",confirmed:"Confirmed",
  awaiting:"Awaiting Reply",blockers:"Blockers",inferred:"Inferred",excluded:"Excluded"};
export function visual(n){
  if(n.type==="project"||n.type==="group")return "neutral";
  if(n.requirementStatus==="excluded")return "excluded";
  if(n.communication==="asked")return "awaiting";
  if(n.resolution==="verified"||n.requirementStatus==="confirmed")return "confirmed";
  if(["proposed","inferred"].includes(n.requirementStatus))return "inferred";
  return n.requirementStatus==="missing"?"missing":"unclear";
}
export const unresolved=n=>["unclear","missing","awaiting"].includes(n.state);

// The graph is a projection. A question normally lives inside its decision,
// and a finding and its matching decision need only one visible card.
export function mapModel(a,request,scope){
  const g=projectScope(a,request,scope), questions=allQuestions(a);
  const evidence=new Map(g.evidence.map(e=>[e.id,e]));
  const nodes=new Map(g.nodes.map(n=>[n.id,{...n,state:visual(n),qs:[],quote:evidence.get(n.evidenceId)?.quote}]));
  const root=nodes.get("project");
  root.detail=a.industry+" · "+a.projectType;
  const bound=new Set(), aliases=new Map(), edges=[];
  const index=new Map(questions.map((q,i)=>[questionId(q),i]));
  for(const e of g.relationships)if(e.type==="clarified_by"){
    nodes.get(e.from).qs.push(index.get(e.to));
    bound.add(e.to);
  }
  for(const id of bound)nodes.delete(id);
  for(const n of nodes.values()){
    if(n.type==="question")n.qs=[index.get(n.id)];
    if(n.id==="decision:deadline" && a.deadline.quote && request.includes(a.deadline.quote))n.quote=a.deadline.quote;
    if(n.type==="decision")n.detail=a.missing.find(m=>"decision:"+m.id===n.id)?.reason;
    if(n.type==="requirement" && n.requirementStatus!=="confirmed" && n.qs.length){
      const d=nodes.get("decision:"+questions[n.qs[0]].id);
      if(d && d.qs.length===1 && !aliases.has(d.id)){
        aliases.set(d.id,n.id);
        n.tracked=d.tracked;
        n.slot=d.id;
        nodes.delete(d.id);
      }
    }
  }
  for(const e of g.relationships){
    if(!["related_decision","depends_on","precedes"].includes(e.type))continue;
    const from=aliases.get(e.from)||e.from,to=aliases.get(e.to)||e.to;
    if(from===to||!nodes.has(from)||!nodes.has(to))continue;
    edges.push({from,to,inferred:e.origin.includes("inference")||e.origin==="inferred",type:e.type});
  }
  // Surface likely review paths separately from explicit user-created dependencies.
  for(const n of nodes.values()){
    if(n.type!=="requirement"||n.state!=="confirmed")continue;
    const terms=n.quote||n.label;
    const slots=/\b(?:booking|book appointments?|appointments?)\b/i.test(terms)?["booking","schedules","cancellation"]:
      /\b(?:login|accounts?|registration)\b/i.test(terms)?["privacy"]:[];
    for(const slot of slots){
      const to=aliases.get("decision:"+slot)||"decision:"+slot;
      if(nodes.has(to)&&to!==n.id&&!edges.some(e=>e.from===n.id&&e.to===to))
        edges.push({from:n.id,to,inferred:true,type:"related_decision"});
    }
  }
  for(const item of a.workspace?.manual||[]){
    nodes.set(item.id,{id:item.id,type:"requirement",state:"inferred",origin:"manual",label:item.label,qs:[],detail:"Added by you · awaiting client agreement"});
  }
  const version=a.workspace?.versions?.at(-1);
  for(const item of version?.changes||[]){
    if(!item.approvedLine||!version.text.includes(item.approvedLine))continue;
    const target=nodes.get(item.target);
    if(target?.type==="requirement"){
      target.state="excluded";
      target.detail="Original evidence · superseded by approved scope";
      for(let i=edges.length-1;i>=0;i--)if(edges[i].from===target.id){
        if(item.kind==="Removal")edges.splice(i,1);
        else edges[i].from=item.id;
      }
    }
    nodes.set(item.id,{id:item.id,type:"requirement",state:item.kind==="Removal"?"excluded":"confirmed",
      origin:"agreement",label:item.approvedLine,detail:"Approved v"+a.workspace.versions.length+" · "+item.kind,qs:[]});
  }
  for(const link of a.workspace?.links||[]){
    const {from,to}=link;
    if(nodes.has(from)&&nodes.get(from).state!=="excluded"&&nodes.has(to)&&!edges.some(e=>e.from===from&&e.to===to))
      edges.push({from,to,type:"requires",manual:true});
  }
  const groups={decisions:"Project decisions",ideas:"Suggestions & considerations",pages:"Pages & screens",questions:"Other questions"};
  const children=new Set(edges.map(e=>e.to));
  let feature=0;
  const groupFeatures=[...nodes.values()].filter(n=>n.type==="requirement").length>9;
  for(const n of [...nodes.values()]){
    if(n===root||children.has(n.id))continue;
    let group=({decision:"decisions",suggestion:"ideas",technical:"ideas",page:"pages",question:"questions"})[n.type];
    if(groupFeatures&&n.type==="requirement"){
      group="features"+Math.floor(feature++/5);
      groups[group]??=n.label+" & more";
    }
    const from=group&&g.nodes.length>12?group:"project";
    if(from!=="project"&&!nodes.has(from)){
      nodes.set(from,{id:from,type:"group",state:"neutral",label:groups[from],qs:[]});
      edges.push({from:"project",to:from});
    }
    edges.push({from,to:n.id});
  }
  const byFinding=a.findings.map(f=>nodes.get(requirementId(f)));
  const graph=organize(nodes,edges,aliases,byFinding);
  for(const n of nodes.values()){
    const downstream=[...trace([n.id],graph.parents)].map(id=>nodes.get(id)).filter(x=>x!==n&&x.type==="requirement"&&x.state!=="excluded");
    n.affects=downstream.map(x=>x.id);
    n.priority=Math.min(...n.qs,999);
  }
  graph.ranked=[...nodes.values()].filter(unresolved).sort((a,b)=>
    b.affects.length-a.affects.length || Number(b.tracked===true)-Number(a.tracked===true) || a.priority-b.priority);
  graph.ranked.forEach((n,i)=>n.rank=i+1);
  return graph;
}

// Orient prerequisites above dependents. Cycles are reported and their members
// are presented as peers, with no implied order.
export function organize(nodes,links,aliases=new Map(),byFinding=[]){
  const edges=links.map(e=>e.type==="depends_on"?{...e,from:e.to,to:e.from}:{...e});
  const outgoing=new Map([...nodes.keys()].map(id=>[id,[]]));
  for(const e of edges)outgoing.get(e.from).push(e.to);
  function reach(start){
    const seen=new Set(), stack=[start];
    while(stack.length){
      const id=stack.pop();
      if(seen.has(id))continue;
      seen.add(id);stack.push(...outgoing.get(id));
    }
    return seen;
  }
  const cycles=edges.filter(e=>reach(e.to).has(e.from));
  const safe=edges.filter(e=>!cycles.includes(e));
  const parents=new Map(),kids=new Map();
  function insert(e){
    if(!parents.has(e.to))parents.set(e.to,[]);
    if(!kids.has(e.from))kids.set(e.from,[]);
    parents.get(e.to).push(e.from);kids.get(e.from).push(e.to);
  }
  safe.forEach(insert);
  for(const id of nodes.keys())if(id!=="project"&&!parents.has(id)){
    const edge={from:"project",to:id};safe.push(edge);insert(edge);
  }
  for(const n of nodes.values()){
    const children=[...new Set(kids.get(n.id))].map(id=>nodes.get(id));
    const decisions=[...trace([n.id],kids)].filter(id=>id!==n.id).map(id=>nodes.get(id)).filter(c=>c.tracked);
    n.total=decisions.length;
    n.open=decisions.filter(unresolved).length;
    n.children=children.length;
  }
  const items=[...nodes.values()].filter(n=>n.state!=="neutral");
  const counts=Object.fromEntries(Object.keys(modes).map(k=>[k,items.filter(n=>matches(n,k)).length]));
  return {nodes,edges:safe,parents,kids,counts,cycles,aliases,byFinding};
}
function matches(n,mode){
  return mode==="all" || (mode==="blockers"?unresolved(n):n.state===mode);
}
function trace(ids,links,stop=new Set()){
  const seen=new Set(),stack=[...ids];
  while(stack.length){
    const id=stack.pop();
    if(!seen.has(id)&&!stop.has(id))stack.push(...(links.get(id)||[]));
    seen.add(id);
  }
  return seen;
}
export function subset(g,{mode="all",query="",collapsed=new Set(),focus=""}={}){
  const branch=focus?trace([focus],g.kids):null;
  const hits=new Set();
  for(const n of g.nodes.values()){
    if(n.state==="neutral" || branch&&!branch.has(n.id))continue;
    if(matches(n,mode)&&[n.label,n.quote,n.detail].join(" ").toLowerCase().includes(query.trim().toLowerCase()))hits.add(n.id);
  }
  const keep=trace(hits,g.parents);
  keep.add("project");
  const reachable=trace(["project"],g.kids,collapsed);
  const nodes=[...g.nodes.values()].filter(n=>keep.has(n.id)&&reachable.has(n.id));
  const ids=new Set(nodes.map(n=>n.id));
  return {nodes,hits,edges:g.edges.filter(e=>ids.has(e.from)&&ids.has(e.to)&&!collapsed.has(e.from))};
}

// Measure subtree spans across the flow axis, then centre siblings in their
// allocated lanes. Shared children use the deepest parent for placement.
export function layout(view,sizes,tree=false,compact=false){
  const parents=new Map(),kids=new Map(),depths=new Map();
  for(const e of view.edges){
    if(!parents.has(e.to))parents.set(e.to,[]);
    parents.get(e.to).push(e.from);
  }
  function depth(id){
    if(!depths.has(id))depths.set(id,Math.max(0,...(parents.get(id)||[]).map(p=>depth(p)+1)));
    return depths.get(id);
  }
  const lengths=[];
  for(const {id} of view.nodes){
    const d=depth(id),size=sizes.get(id);
    lengths[d]=Math.max(lengths[d]||0,tree?size.h:size.w);
    const best=parents.get(id)?.find(p=>depth(p)===d-1);
    if(best){
      if(!kids.has(best))kids.set(best,[]);
      kids.get(best).push(id);
    }
  }
  const centers=[0],gap=tree?22:14;
  for(let i=1;i<lengths.length;i++)centers[i]=centers[i-1]+(lengths[i-1]+lengths[i])/2+(tree?66:70);
  const spans=new Map();
  // Parallel leaves share a rail in wide trees. Never stack prerequisites
  // behind their dependents, or duplicate a multi-parent decision.
  const rails=new Map();
  if(tree)for(const [parent,ids] of kids){
    if(ids.length<4)continue;
    const leaves=ids.filter(id=>!kids.has(id)&&parents.get(id).length===1);
    const chunk=Math.ceil(leaves.length/(parent==="project"?Math.max(1,(compact?2:4)-(ids.length-leaves.length)):2));
    if(chunk<2)continue;
    for(let i=0;i<leaves.length;i+=chunk)rails.set(leaves[i],leaves.slice(i,i+chunk));
    kids.set(parent,ids.filter(id=>!leaves.includes(id)||rails.has(id)));
  }
  const sum=ids=>ids.reduce((s,id)=>s+span(id)+gap,0)-gap;
  function span(id){
    const size=sizes.get(id);
    if(rails.has(id))return Math.max(...rails.get(id).map(k=>sizes.get(k).w))+26;
    if(!spans.has(id))spans.set(id,Math.max(tree?size.w:size.h,sum(kids.get(id)||[])));
    return spans.get(id);
  }
  const pos=new Map();
  function place(id,cross,sign){
    const main=sign*centers[depth(id)];
    if(rails.has(id)){
      let y=main-lengths[depth(id)]/2;
      for(const k of rails.get(id)){
        const size=sizes.get(k);
        pos.set(k,{x:cross+13,y:y+size.h/2,...size,level:depth(id),rail:cross-span(id)/2+6});
        y+=size.h+14;
      }
      return;
    }
    pos.set(id,{x:tree?cross:main,y:tree?main:cross,...sizes.get(id),level:depth(id)});
    if(id!=="project")row(kids.get(id)||[],sign,cross);
  }
  function row(ids,sign,mid){
    let start=mid-sum(ids)/2;
    for(const id of ids){place(id,start+span(id)/2,sign);start+=span(id)+gap;}
  }
  place("project",0,1);
  const children=kids.get("project")||[];
  if(compact&&!tree&&children.every(id=>!kids.has(id))){
    const offsets=Array(4).fill(sizes.get("project").h/2+18);
    children.forEach((id,i)=>{
      const size=sizes.get(id),lane=i%4,spoke=lane<2?-1:1;
      pos.set(id,{...size,level:1,spoke,x:(i%2?1:-1)*(size.w/2+10),y:spoke*(offsets[lane]+size.h/2)});
      offsets[lane]+=size.h+10;
    });
    return pos;
  }
  if(tree)row(children,1,0);
  else{
    const left=[],right=[];
    const assigned=new Map();
    for(const id of [...children].sort((a,b)=>span(b)-span(a))){
      const side=assigned.get(id)||(sum(left)<=sum(right)?left:right);
      side.push(id);
      for(const child of kids.get(id)||[])for(const parent of parents.get(child))assigned.set(parent,side);
    }
    row(left,-1,0);row(right,1,0);
  }
  return pos;
}

export function canLink(graph,from,to){
  const a=graph.nodes.get(from),b=graph.nodes.get(to);
  return !!a&&!!b&&a.state!=="neutral"&&a.state!=="excluded"&&b.state!=="neutral"&&b.state!=="excluded"&&
    !trace([to],graph.kids).has(from)&&!trace([from],graph.kids).has(to);
}
