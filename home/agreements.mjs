const el=(tag,text="",cls="")=>{
  const node=document.createElement(tag);node.textContent=text;node.className=cls;return node;
};
function button(label,run,primary=false){
  const b=el("button",label,"button "+(primary?"primary":"secondary"));
  b.type="button";b.onclick=run;return b;
}
const states={pending:"Awaiting approval",revoked:"Link revoked",expired:"Expired",changes:"Changes requested",approved:"Approved"};
const date=value=>new Date(value).toLocaleString();
export function deliverables(brief){
  const section=brief.split(/^## Deliverables and requirements\s*$/im)[1]?.split(/^## /m)[0]??brief;
  return [...new Set([...section.matchAll(/^\s*[-*] +\[[ xX]\] +(.+)$/gm)].map(m=>m[1].trim()).filter(Boolean))];
}
export function receipt(a){
  return ["BriefReady · ScopeMatch",a.title+" · v"+a.version,states[a.status],"Reference: "+a.id,
    "Shared: "+a.created_at,"Responded: "+a.submitted_at,"Name supplied: "+a.signer,
    "Access by private link. Identity not independently verified.","",
    ...a.items.map((item,i)=>(a.decisions[i]==="accept"?"Accepted":"Rejected")+" — "+item),
    "","Comments: "+(a.feedback||"None"),"","Shared brief",a.brief].join("\n");
}
function download(a){
  return button("Download record",()=>{
    const url=URL.createObjectURL(new Blob([receipt(a)],{type:"text/plain;charset=utf-8"}));
    const link=el("a");link.href=url;link.download="BriefReady-agreement-v"+a.version+".txt";
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  });
}
function snapshot(brief,open=false){
  const details=el("details","","snapshot");details.open=open;
  details.append(el("summary","Full brief"),el("pre",brief));return details;
}
function outcome(a){
  const box=el("div","","agreement-result");
  box.append(el("strong",states[a.status]+" · v"+a.version),el("p",a.signer+" · "+date(a.submitted_at),"help"));
  a.items.forEach((item,i)=>{
    const yes=a.decisions[i]==="accept";
    box.append(el("p",(yes?"✓ Accepted":"✕ Rejected")+" · "+item,yes?"accepted":"rejected"));
  });
  if(a.feedback)box.append(el("blockquote",a.feedback));
  box.append(snapshot(a.brief),download(a));return box;
}

export async function clientAgreement(link){
  const page=el("main","","client-review agreement"),note=el("p","Opening shared brief…","help");
  note.role="status";document.title="Review scope · BriefReady";
  page.append(el("strong","BriefReady · ScopeMatch","eyebrow"),note);document.body.replaceChildren(page);
  const closed="This link is invalid, expired, replaced or already answered. Ask the freelancer for the current version.";
  try{
    if(!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(link))throw Error();
    const {url,key}=await fetch("/api/account").then(r=>r.json());
    async function call(fields={}){
      const res=await fetch(url+"/rest/v1/rpc/briefready_client_agreement",{
        method:"POST",headers:{apikey:key,"Content-Type":"application/json"},
        body:JSON.stringify({link,...fields}),signal:AbortSignal.timeout(15000)});
      if(!res.ok)throw Error();
      return res.json();
    }
    const a=await call();
    if(!a){note.textContent=closed;return;}
    renderClient(page,note,a,call);
  }catch{note.textContent="Couldn’t open the brief. Check your connection and try again.";}
}
function renderClient(page,note,a,call){
    const form=el("form"),name=el("input"),feedback=el("textarea"),confirm=el("input"),
      consent=el("label"),send=el("button","Review each item","button primary"),status=el("p","","help");
    note.textContent=call?"Version "+a.version+" · Link expires "+date(a.expires_at):"Client preview · No link created. Responses disabled.";
    page.append(el("h1",a.title),el("p","Read the brief, then accept or reject each deliverable. Unresolved details remain open. Your response can be submitted only once."),
      snapshot(a.brief,true),el("h2","Your decisions"),form);
    const choices=a.items.map((item,i)=>{
      const row=el("fieldset"),controls=el("div","","choices");
      row.append(el("legend",item),controls);
      for(const value of ["accept","reject"]){
        const label=el("label"),radio=el("input");radio.type="radio";radio.name="work"+i;
        radio.value=value;radio.required=true;label.append(radio,value==="accept"?" Accept":" Reject");controls.append(label);
      }
      form.append(row);return row;
    });
    const nameLabel=el("label","Your name"),feedbackLabel=el("label","Comments (optional)");
    name.required=true;name.maxLength=100;name.autocomplete="name";nameLabel.append(name);
    feedback.rows=3;feedback.maxLength=3000;
    confirm.type="checkbox";consent.append(confirm," I approve this exact brief and the accepted deliverables. Open questions remain unresolved.");
    status.role="status";
    form.append(nameLabel,feedbackLabel,feedback,consent,el("small","Your name and response will be visible to the freelancer. This link does not verify identity."),send,status);
    feedback.id="feedback";feedbackLabel.htmlFor=feedback.id;
    const values=()=>choices.map(row=>row.querySelector("input:checked")?.value);
    function update(){
      const selected=values(),reject=selected.includes("reject"),all=selected.every(Boolean);
      if(reject)confirm.checked=false;
      consent.hidden=reject||!all;
      feedback.required=reject;
      feedbackLabel.textContent=reject?"What should change?":"Comments (optional)";
      send.textContent=reject?"Request changes":"Approve version "+a.version;
      send.disabled=!all||!name.value.trim()||!(reject?feedback.value.trim():confirm.checked);
      status.textContent=all?"":selected.filter(Boolean).length+" of "+selected.length+" decisions made";
    }
    form.oninput=update;form.onchange=update;update();
    if(!call){
      for(const c of form.elements)c.disabled=true;
      form.onsubmit=e=>e.preventDefault();
      return;
    }
    form.onsubmit=async e=>{
      e.preventDefault();if(send.disabled)return;
      const data={choices:values(),client_name:name.value.trim(),note:feedback.value.trim(),consent:confirm.checked};
      for(const c of form.elements)c.disabled=true;
      status.textContent="Saving your response…";
      try{
        const result=await call(data);
        if(!result){form.replaceChildren(el("p",closed));return;}
        form.replaceChildren(outcome(result),el("p","Response recorded. Download your copy before closing this page."));
        page.querySelector(".snapshot").open=false;
        form.scrollIntoView({block:"start"});
      }catch{
        for(const c of form.elements)c.disabled=false;
        update();status.textContent="Couldn’t confirm delivery. Check with the freelancer before retrying.";
      }
    };
}

export function agreementDesk(body,cloud,project,title,brief,versions,useVersion){
  const previewButton=button("Preview as client",()=>{
    const dialog=el("dialog","","client-preview agreement"),note=el("p","","help");
    dialog.setAttribute("aria-label","Client preview");
    dialog.append(button("Close preview",()=>dialog.close()),note);
    renderClient(dialog,note,{title,brief,items:deliverables(brief)});
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);dialog.showModal();
  });
  previewButton.classList.add("preview-client");
  body.append(previewButton);
  if(!project){body.append(el("p","This is a sample preview. Create a project with your own request to send an agreement."));return;}
  if(!cloud?.request){body.append(el("p","Sign in and save this project to your cloud workspace to request client approval. Demo and guest projects stay private."));return;}
  const items=deliverables(brief),status=el("p","","help"),history=el("div"),reviewed=el("input"),label=el("label");
  status.role="status";reviewed.type="checkbox";
  label.append(reviewed," I reviewed the entire snapshot for private information and unresolved details.");
  const preview=snapshot(brief);
  let rows=[],loaded=false,busy=false;
  const create=button("Create approval link",()=>run(async()=>{
    if(cloud.dirty())throw Error("Wait for changes to finish saving, then retry.");
    if(!reviewed.checked||!loaded||!items.length)return;
    const result=await manage(null);
    if(!result)throw Error("Couldn’t create a review. Refresh before trying again.");
    reviewed.checked=false;
    await load("Copy the new link below. Earlier pending links are closed.");
  }),true);
  function update(){
    create.disabled=busy||!loaded||!reviewed.checked||!items.length;
    refresh.disabled=busy;
  }
  const refresh=button("Refresh status",()=>run(()=>load()));
  reviewed.onchange=update;
  async function run(task){
    if(busy)return;
    busy=true;update();status.textContent="Checking agreement history…";
    try{await task();}catch(e){status.textContent=e.message||"Check your connection and refresh.";}
    finally{busy=false;update();}
  }
  function manage(revoke_id){
    return cloud.request("/rest/v1/rpc/briefready_manage_agreement",{method:"POST",body:JSON.stringify({
      project,expected:cloud.revision(project),previous:rows[0]?.version||0,title_text:revoke_id?null:title,
      draft_text:revoke_id?null:brief,work:revoke_id?null:items,revoke_id})});
  }
  async function load(message=""){
    loaded=false;
    rows=await cloud.request("/rest/v1/briefready_agreements?project_id=eq."+project+"&order=version.desc");
    history.replaceChildren();
    const latest=rows.find(a=>a.status==="approved");
    for(const a of rows){
      const card=el("section","","history-card"),state=a.status==="pending"&&Date.parse(a.expires_at)<=Date.now()?"expired":a.status;
      if(a.submitted_at){
        card.append(outcome(a));
        if(a.status==="approved"){
          if(versions.some(v=>v.agreementId===a.id))card.append(el("p","Saved in ScopeGuard history.","help"));
          else if(a===latest){
            const same=a.brief===brief;
            if(!same)card.append(el("p","Your draft has changed. Approval applies only to the shared version.","help"));
            card.append(button("Use in ScopeGuard",()=>{
              if(cloud.dirty()){status.textContent="Wait for saving to finish.";return;}
              if(!confirm("Use approved v"+a.version+" as the baseline for future comparisons? Your working draft will stay unchanged."))return;
              useVersion(a);
            },true));
          }
        }
      }else{
        card.append(el("strong","v"+a.version+" · "+states[state]),snapshot(a.brief));
        if(state==="pending"){
          const link=el("input");link.readOnly=true;link.ariaLabel="Approval link";
          link.value=location.origin+"/home/review.html#agree="+a.token;
          card.append(el("p","Expires "+date(a.expires_at),"help"),link,button("Copy link",async()=>{
            try{await navigator.clipboard.writeText(link.value);status.textContent="Approval link copied.";}
            catch{link.select();status.textContent="Copy the selected link.";}
          }),button("Revoke link",()=>run(async()=>{
            const revoked=await manage(a.id);
            await load(revoked?"Link revoked.":"Review already closed. Check its status.");
          })));
          if(a.brief!==brief)card.append(el("p","This link contains a previous draft.","help"));
        }
      }
      history.append(card);
    }
    loaded=true;status.textContent=message||(!rows.length?"No versions shared yet.":"");
    create.textContent="Create approval link · v"+((rows[0]?.version||0)+1);
  }
  const actions=el("div","","actions");actions.append(create,refresh);
  body.append(el("p","Send the full brief and "+items.length+" deliverable"+(items.length===1?"":"s")+" for review. Anyone with this link can respond once within seven days. A new version closes the previous pending link."),
    preview);
  if(!items.length)body.append(el("p","Add deliverables as “- [ ] Item” in the brief before sharing."));
  else body.append(label);
  if(["127.0.0.1","localhost"].includes(location.hostname))body.append(el("small","Local test link only. For external clients, create a link on the deployed site."));
  body.append(actions,status,history);
  void run(()=>load());
}
