import {modes} from "./map-model.mjs";
export function explainedStyle(text,start,end){
  const after=text.slice(end,end+190).split(/[.!?\n]/)[0];
  const before=text.slice(0,start).split(/[.!?\n]/).at(-1);
  const clause=before+" "+after;
  const explicit=/^\s*(?:means?|i mean|as defined by|=|:|—|\()/i.test(after)||/by\s*$/i.test(before);
  const concrete=clause.match(/#[0-9a-f]{6}\b|\b\d+\s*(?:px|columns?|steps?|clicks?|seconds?)\b|\b(?:white|black|navy|green|blue|serif|inter|sans-serif|monochrome|two-column|no shadows)\b/ig)||[];
  return /\b(?:use|follow|match|per|using)\b.{0,32}\b(?:approved|attached|supplied|provided|our)\b.{0,20}\b(?:design system|brand guide|figma|mockup)\b/i.test(clause) ||
    concrete.length>=(explicit?1:2);
}
export function pieces(text,ranges){
  const invalid=i=>i>0&&i<text.length&&/[\uD800-\uDBFF]/.test(text[i-1])&&/[\uDC00-\uDFFF]/.test(text[i]);
  const valid=ranges.filter(r=>Number.isInteger(r.start)&&Number.isInteger(r.end)&&r.start>=0&&r.end>r.start&&r.end<=text.length&&
    !invalid(r.start)&&!invalid(r.end)&&text.slice(r.start,r.end)===r.quote);
  const bounds=[...new Set([0,text.length,...valid.flatMap(r=>[r.start,r.end])])].sort((a,b)=>a-b);
  return bounds.slice(1).map((end,i)=>{
    const start=bounds[i],value=text.slice(start,end);
    let hits=valid.filter(r=>r.start<=start&&r.end>=end);
    if(hits.some(r=>r.state==="excluded"))hits=hits.filter(r=>r.state==="excluded");
    const state=["excluded","unclear","awaiting","confirmed"].find(s=>hits.some(r=>r.state===s));
    return {value,hits,state};
  });
}
export function explanation(n){
  if(n.outcome==="sufficient"&&n.resolution==="pending_review")return "Review the client’s reply before confirming.";
  if(n.state==="awaiting")return "Waiting for the client’s reply.";
  if(n.state==="excluded")return "The client ruled this out.";
  if(n.state==="confirmed")return n.resolution==="verified"?"Clarified in a verified reply.":"Explicitly requested by the client.";
  if(/deadline|date/i.test(n.label))return "The launch date is not specific enough.";
  if(/style|visual|design/i.test(n.label))return "The design direction needs a concrete reference or criteria.";
  if(/budget|cost/i.test(n.label))return "The budget needs a definite amount and currency.";
  return "The client’s wording leaves this decision open.";
}
export function highlight(container,text,ranges,selected,inspect){
  const template=document.createDocumentFragment(), tip=document.getElementById("phrase-tip");
  const previous=new Map([...container.querySelectorAll("mark[data-offset]")].map(m=>[m.dataset.offset,[m.className,getComputedStyle(m).backgroundColor]]));
  let offset=0;
  tip.hidden=true;
  let active;
  for(const {value,hits,state} of pieces(text,ranges)){
    const key=offset+"-"+value.length;
    offset+=value.length;
    if(!state){template.append(value);continue;}
    const mark=document.createElement("mark");
    const first=hits.find(h=>h.state===state);
    mark.textContent=value;
    mark.className=state;
    mark.dataset.offset=key;
    if(previous.has(key)&&previous.get(key)[0]!==state&&!matchMedia("(prefers-reduced-motion: reduce)").matches)
      mark.animate([{backgroundColor:previous.get(key)[1]},{}],300);
    mark.tabIndex=0;
    mark.setAttribute("role","button");
    mark.setAttribute("aria-label",value+" · "+modes[state]+" · "+explanation(first));
    if(hits.some(h=>h.index===selected)){mark.dataset.active="true";active??=mark;}
    if(hits.some(h=>h.outcome==="sufficient"&&h.resolution==="pending_review"))mark.dataset.pending="true";
    const hide=()=>tip.hidden=true;
    function show(){
      tip.textContent=modes[state]+" · "+first.label;
      const reason=document.createElement("div");
      reason.textContent=explanation(first);
      tip.append(reason);tip.hidden=false;
      const r=mark.getBoundingClientRect();
      tip.style.left=Math.max(8,Math.min(innerWidth-tip.offsetWidth-10,r.left))+"px";
      tip.style.top=(r.top>tip.offsetHeight+10?r.top-tip.offsetHeight-8:r.bottom+8)+"px";
    }
    mark.onpointerenter=mark.onfocus=show;
    mark.onpointerleave=mark.onblur=hide;
    mark.onclick=()=>{hide();inspect(hits);};
    mark.onkeydown=e=>{
      if(e.key==="Escape")hide();
      if(e.key==="Enter"||e.key===" "){e.preventDefault();mark.click();}
    };
    template.append(mark);
  }
  container.replaceChildren(template);
  container.onscroll=()=>tip.hidden=true;
  return active;
}
