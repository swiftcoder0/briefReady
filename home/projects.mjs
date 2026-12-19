import {validEntry} from "../shared.mjs";
import {requirementId} from "../scope-data.mjs";

export const recentKey="briefready.recent.v1";
export const uuid=()=>crypto.randomUUID();
export {explicitDate} from "../shared.mjs";
export function dueLabel(date,now=new Date()){
  if(!date)return "";
  const days=(Date.parse(date+"T00:00:00Z")-Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))/86400000;
  return days<0?"Overdue · "+date:days===0?"Due today":days===1?"Due tomorrow":"Due "+date;
}
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validProject(item){
  return item && (item.pendingBrief===true ? typeof item.name==="string" && typeof item.type==="string" && typeof item.request==="string" : validEntry(item));
}
export function hydrate(item,legacy=false){
  if(!idPattern.test(item.id))item.id=uuid();
  item.name ||= item.analysis?.title || "New project";
  item.client ||= "";
  if(item.analysis){
    const seen=new Set();
    const origins=item.requirementOrigins??={};
    for(const f of item.analysis.findings){
      const id=requirementId(f);
      if(!f.uid || id!==f.uid || seen.has(id)){
        f.uid=legacy && !seen.has(id) ? id : "requirement:"+uuid();
      }
      seen.add(f.uid);
      origins[f.uid]??={at:legacy?null:Date.now(),kind:f.kind,label:f.label,quote:f.quote,start:f.start};
    }
  }
  return item;
}
export function localProjects(storage){
  const raw=storage.getItem(recentKey);
  if(!raw)return [];
  const rows=JSON.parse(raw);
  if(!Array.isArray(rows))throw Error("Invalid project list");
  const items=rows.filter(validProject).map(item=>hydrate(item,true));
  const updated=JSON.stringify(rows);
  if(updated!==raw)storage.setItem(recentKey,updated);
  return items;
}
export function filterProjects(items,search,archived){
  const query=search.trim().toLowerCase();
  return items.filter(item=>Boolean(item.archived)===archived && [
    item.name,item.client,item.type,item.request,item.analysis?.industry,item.edited,item.due,
    ...item.scope?.events?.map(e=>e.text)??[],...item.memory?.map(n=>n.text)??[],
    ...item.analysis?.findings.map(f=>f.label)??[]
  ].some(t=>typeof t==="string" && t.toLowerCase().includes(query)));
}

export function workspace({cloud,report}){
  let fallback=[];
  function list(){
    if(cloud)return cloud.list();
    try{fallback=localProjects(localStorage);}
    catch{report("Local projects couldn’t be read. Check this browser’s storage.");}
    return fallback;
  }
  function save(entry){
    const next=hydrate({...entry,updatedAt:Date.now()});
    if(cloud)return cloud.save(next);
    try{
      const raw=JSON.parse(localStorage.getItem(recentKey)||"[]");
      localStorage.setItem(recentKey,JSON.stringify([next,...raw.filter(i=>i?.id!==next.id)]));
      return true;
    }catch{
      report("Browser storage unavailable. Export your brief before leaving.");
      return false;
    }
  }
  function remove(entry){
    if(cloud)return cloud.remove(entry);
    try{
      const raw=JSON.parse(localStorage.getItem(recentKey)||"[]");
      localStorage.setItem(recentKey,JSON.stringify(raw.filter(i=>i?.id!==entry.id)));
      return true;
    }catch{report("Couldn’t delete this project.");return false;}
  }
  return {list,save,remove};
}
