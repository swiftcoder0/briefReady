import {filterProjects,localProjects,uuid,dueLabel} from "./projects.mjs";

const $=id=>document.getElementById(id);
const button=(label,action,cls="text-button")=>{
  const b=document.createElement("button");
  b.textContent=label;b.className=cls;b.onclick=action;
  return b;
};

export function projectManager({store,cloud,open,update,iconButton}){
  const editor=$("project-editor"),form=$("project-form"),search=$("project-search");
  const filter=$("archive-filter"),list=$("recent-list"),panel=$("recent-panel");
  const name=$("project-name"),client=$("project-client"),type=$("project-kind");
  type.append(...Array.from($("type-options").options,o=>o.cloneNode(true)));
  let importing=false;
  function refresh(){
    render();update();
  }
  function edit(entry){
    name.value=entry?.name||"";client.value=entry?.client||"";type.value=entry?.type||"Website";
    $("project-type-field").hidden=!!entry&&!entry.pendingBrief;
    $("project-editor-title").textContent=entry?"Edit project":"New project";
    $("editor-note").textContent=entry?"":"Add the client message now or come back later.";
    form.onsubmit=e=>{
      e.preventDefault();
      if(!name.value.trim()){name.focus();return;}
      const project={...(entry||{id:uuid(),pendingBrief:true,request:"",domain:"",createdAt:Date.now()}),
        name:name.value.trim(),client:client.value.trim(),type:entry&&!entry.pendingBrief?entry.type:type.value};
      if(!store.save(project)){$("editor-note").textContent="Could not save. Check storage access.";return;}
      editor.close();refresh();
      if(!entry){panel.close();open(project);}
    };
    editor.showModal();
  }
  function render(){
    list.replaceChildren();
    $("project-import").hidden=!cloud||cloud.unavailable||cloud.demo;
    $("project-create").disabled=!!cloud?.unavailable||importing;
    $("project-import").textContent=importing?"Back to cloud":"Import from this browser";
    $("library-note").textContent=importing?"Select a local project to copy. The original stays on this browser.":
      cloud?.unavailable?"Cloud unavailable. Open Account to reconnect.":cloud?.demo?"Demo projects · This tab only":cloud?"Private cloud workspace":"Saved in this browser";
    let entries;
    try{entries=importing?localProjects(localStorage):store.list();}
    catch{list.textContent="Couldn’t read local projects.";return;}
    const visible=filterProjects(entries,search.value,filter.value==="archived");
    if(!visible.length)list.textContent=search.value?"No matching projects.":filter.value==="archived"?"No archived projects.":"No projects here yet.";
    for(const item of visible){
      const row=document.createElement("div");row.className="library-row";
      const title=button(item.name,()=>{panel.close();open(item);},"project-open");
      const meta=document.createElement("small");
      meta.textContent=[item.client,item.type,item.pendingBrief?"Draft":"",item.updatedAt?new Date(item.updatedAt).toLocaleDateString():""].filter(Boolean).join(" · ");
      title.append(meta);
      if(item.due){
        const due=document.createElement("small");due.textContent=dueLabel(item.due);title.append(due);
      }
      if(importing){
        const imported=store.list().some(p=>p.importedFrom===item.id);
        title.disabled=true;
        const copy=button(imported?"Imported":"Import",()=>{
          if(!confirm("Copy this project, including client text, replies, edits, chat and reminders, to your signed-in cloud account?"))return;
          if(store.save({...item,id:uuid(),importedFrom:item.id}))refresh();
        });
        copy.disabled=imported;
        row.append(title,copy);
      }else{
        if(item.archived)title.disabled=true;
        row.append(iconButton(item),title,button("Edit",()=>edit(item)),button(item.archived?"Restore":"Archive",()=>{
          if(store.save({...item,archived:!item.archived}))refresh();
        }));
        if(item.archived)row.append(button("Delete",()=>{
          if(confirm("Permanently delete "+item.name+" and its saved brief?"+(cloud?.request?" This also deletes client reviews and agreements. Download any records you need first.":""))&&store.remove(item))refresh();
        }));
      }
      list.append(row);
    }
  }
  function reset(){
    search.value="";filter.value="active";render();
  }
  $("project-create").onclick=()=>edit();
  $("project-import").onclick=()=>{importing=!importing;reset();};
  search.oninput=filter.onchange=render;
  return {render,create(){if(!cloud?.unavailable){importing=false;edit();}},show(){importing=false;reset();}};
}
