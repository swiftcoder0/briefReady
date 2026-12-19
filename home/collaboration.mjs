const el=(tag,text="",cls="")=>{
  const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;
};
function action(text,run){
  const b=el("button",text,"button secondary");b.type="button";b.onclick=run;return b;
}
export async function clientReview(link){
  const page=el("main","","client-review"),form=el("form"),note=el("p","Opening questions…","help");
  note.role="status";
  page.append(el("strong","BriefReady · ScopeMatch","eyebrow"),el("h1","Your project questions"),note,form);
  document.body.replaceChildren(page);
  document.title="Client questions · BriefReady";
  let config;
  async function call(answers=null){
    const res=await fetch(config.url+"/rest/v1/rpc/briefready_review",{
      method:"POST",headers:{apikey:config.key,"Content-Type":"application/json"},
      body:JSON.stringify({link,answers}),signal:AbortSignal.timeout(15000)});
    if(!res.ok)throw Error();
    return res.json();
  }
  try{
    if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(link))throw Error();
    config=await fetch("/api/account").then(r=>r.json());
    const prompts=await call();
    if(!prompts?.length){note.textContent="This link has expired, was revoked or already received a reply.";return;}
    note.textContent="Reply once. Only answer what you know. Your answers go to the project owner for review. Leave out sensitive information.";
    const fields=prompts.map(q=>{
      const label=el("label",q),field=el("textarea");
      field.rows=3;field.maxLength=4000;label.append(field);form.append(label);return field;
    });
    const send=el("button","Send replies","button primary");
    form.append(send);
    form.onsubmit=async e=>{
      e.preventDefault();
      const answers=fields.map(f=>f.value.trim());
      if(!answers.some(Boolean)){note.textContent="Enter at least one answer.";fields[0].focus();return;}
      send.disabled=true;
      try{
        if(!(await call(answers))?.length){note.textContent="This link is no longer active.";return;}
        form.replaceChildren();note.textContent="Replies sent. Thank you!";
      }catch{note.textContent="Couldn’t confirm delivery. Check with the project owner before retrying.";send.disabled=false;}
    };
  }catch{note.textContent="Couldn’t open this review. Check the link or ask for a new one.";}
}

export function shareReview(body,cloud,id,questions,review){
  if(!cloud?.request){body.append(el("p","Private question links are coming soon. Copy your questions from the Questions tab and send them to your client."));return;}
  const table="/rest/v1/briefready_reviews",note=el("p","","help"),list=el("div");
  note.role="status";
  const boxes=questions.slice(0,7).map(q=>{
    const label=el("label"),box=el("input");box.type="checkbox";box.checked=true;
    label.append(box," "+q.prompt);body.append(label);return box;
  });
  let generation=0;
  async function load(){
    const current=++generation;
    try{
      const rows=await cloud.request(table+"?project_id=eq."+id+"&order=created_at.desc");
      if(current!==generation)return;
      list.replaceChildren();
      for(const row of rows){
        const card=el("section","","history-card");
        const expired=Date.parse(row.expires_at)<=Date.now();
        card.append(el("strong",row.replies?"Client replies":expired?"Expired":"Awaiting reply · expires "+new Date(row.expires_at).toLocaleDateString()));
        row.questions.forEach((prompt,i)=>{
          card.append(el("p",prompt));
          if(row.replies){
            const answer=row.replies[i];
            card.append(el("blockquote",answer||"No answer"));
            if(answer&&questions.some(q=>q.prompt===prompt))card.append(action("Review this reply",()=>review(prompt,answer)));
          }
        });
        if(!row.replies&&!expired){
          const link=el("input");link.readOnly=true;link.ariaLabel="Client review link";
          link.value=location.origin+"/home/review.html#match="+row.token;
          card.append(link,action("Copy link",async()=>{
            try{await navigator.clipboard.writeText(link.value);note.textContent="Link copied.";}
            catch{link.select();note.textContent="Copy the selected link.";}
          }));
        }
        card.append(action(row.replies?"Delete review":"Revoke link",async()=>{
          if(!confirm("Permanently remove this review and its replies?"))return;
          try{await cloud.request(table+"?token=eq."+row.token,{method:"DELETE"});await load();}
          catch{note.textContent="Couldn’t remove the review.";}
        }));
        list.append(card);
      }
    }catch{if(current===generation)note.textContent="Couldn’t load reviews. Check your connection.";}
  }
  const create=action("Create private link",async()=>{
    const prompts=questions.filter((_,i)=>boxes[i]?.checked).map(q=>q.prompt);
    if(!prompts.length){note.textContent="Select at least one question.";return;}
    if(cloud.dirty()){note.textContent="Wait for the project to finish saving first.";return;}
    create.disabled=true;
    try{
      await cloud.request(table,{method:"POST",body:JSON.stringify({project_id:id,questions:prompts})});
      note.textContent="Link ready. Copy it below.";await load();
    }catch{note.textContent="Couldn’t create the link. Refresh reviews before retrying.";}
    finally{create.disabled=false;}
  });
  if(boxes.length)body.append(el("p","Anyone with the link can read the selected questions and respond once within 7 days. Share it directly with your client.","help"),create);
  if(["127.0.0.1","localhost"].includes(location.hostname))body.append(el("p","Local test only. This link works on this computer. Create a new link on the deployed site to share externally.","help"));
  body.append(action("Refresh replies",load),note,list);void load();
}
