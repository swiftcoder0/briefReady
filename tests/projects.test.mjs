import test from "node:test";
import assert from "node:assert/strict";
import {hydrate,localProjects,workspace,filterProjects,uuid,explicitDate,dueLabel} from "../home/projects.mjs";
test("Only exact calendar deadlines become planning dates",()=>{
  for(const s of ["ASAP","next week","02/03/2027","2027-02-29","June 3 2027 or June 6 2027"])assert.equal(explicitDate(s),"");
  for(const s of ["2028-02-29","By 29th February 2028","Feb 29, 2028"])assert.equal(explicitDate(s),"2028-02-29");
  assert.equal(dueLabel("2028-03-01",new Date(2028,1,29)),"Due tomorrow");
});
test("Scope memory search finds decisions and private notes",()=>{
  const items=[{scope:{events:[{text:"Reception approves"}]},memory:[{text:"Call Monday"}]}];
  for(const word of ["approves","monday"])assert.equal(filterProjects(items,word,false).length,1);
});
import {cloudStore} from "../home/cloud.mjs";
import {requirementId} from "../scope-data.mjs";

const draft=(name="One")=>({id:uuid(),name,client:"Sunrise",pendingBrief:true,request:"",type:"Website"});
const wait=()=>new Promise(resolve=>setImmediate(resolve));
test("A project and its requirement keep their IDs after changes to the label",()=>{
  const f={label:"Booking",start:4,quote:"book"};
  const original=requirementId(f);
  const project=hydrate({analysis:{title:"Clinic",findings:[f]}},true);
  f.label="Book an appointment";
  assert.equal(requirementId(f),original);
  const recovered=hydrate(structuredClone(project));
  assert.equal(recovered.id,project.id);
  assert.equal(requirementId(recovered.analysis.findings[0]),original);
});
test("Two new projects with identical requirements get different requirement IDs",()=>{
  const create=()=>hydrate({analysis:{findings:[{label:"Booking",start:4,quote:"book"}]}});
  assert.notEqual(create().analysis.findings[0].uid,create().analysis.findings[0].uid);
});
test("Local project migration is idempotent and keeps archives searchable",()=>{
  let raw=JSON.stringify([{...draft(),id:null},{...draft("Two"),archived:true}]);
  const storage={getItem:()=>raw,setItem:(_,v)=>{raw=v;}};
  const entries=localProjects(storage);
  assert.deepEqual(localProjects(storage),entries);
  assert.equal(filterProjects(entries,"sunrise",false).length,1);
  assert.equal(filterProjects(entries,"TWO",true).length,1);
  assert.equal(filterProjects(entries,"two",false).length,0);
});
test("Cloud creates are serialised with subsequent changes and use revisions",async()=>{
  const calls=[];
  const item=draft();
  const cloud=cloudStore([],async(path,o)=>{
    calls.push([path,o.method,o.body]);
    return [{id:item.id,revision:calls.length}];
  },()=>{});
  const store=workspace({cloud});
  store.save(item);store.save({...item,name:"New title"});
  assert.equal(cloud.dirty(),true);
  await wait();
  assert.equal(cloud.dirty(),false);
  assert.equal(calls[0][1],"POST");
  assert.equal(calls[1][1],"PATCH");
  assert.match(calls[1][0],/revision=eq.1$/);
  assert.equal(JSON.parse(calls[1][2]).document.name,"New title");
  store.remove(item);await wait();
  assert.equal(calls[2][1],"DELETE");
  assert.match(calls[2][0],/revision=eq.2$/);
});
test("Conflicting remote versions cannot silently overwrite another device",async()=>{
  const item=draft(),requests=[];
  const cloud=cloudStore([{id:item.id,revision:5,document:item}],async path=>{requests.push(path);return [];},()=>{});
  cloud.save({...item,name:"Unsaved"});await wait();
  assert.equal(cloud.dirty(),true);
  cloud.retry();await wait();
  assert.equal(requests.length,2);
  assert.equal(requests[0],requests[1]);
  assert.match(requests[0],/revision=eq.5$/);
  assert.equal(cloud.list()[0].name,"Unsaved");
});
