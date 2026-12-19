import {hydrate,validProject} from "./projects.mjs";

const sessionKey="br.account";
const verifierKey="br.verifier";
const emailKey="br.email.pkce";
async function challenge(storage,key){
  const verifier=base64url(crypto.getRandomValues(new Uint8Array(48)));
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier));
  storage.setItem(key,verifier);
  return {code_challenge:base64url(new Uint8Array(hash)),code_challenge_method:"s256"};
}
const $=id=>document.getElementById(id);
const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
const table="/rest/v1/briefready_projects";
const demoKey="br.demo";
function demoWorkspace(){
  const list=()=>JSON.parse(sessionStorage.getItem(demoKey)||"[]");
  function write(item,remove){
    const rows=list().filter(row=>row.id!==item.id);
    if(!remove)rows.unshift(item);
    try{sessionStorage.setItem(demoKey,JSON.stringify(rows));return true;}
    catch{return false;}
  }
  return {demo:true,seed:sessionStorage.getItem(demoKey)==="new",list,save:item=>write(item,false),remove:item=>write(item,true)};
}

// One outstanding write per project. Never retry a rejected revision as an unconditional update.
export function cloudStore(rows,request,status){
  const versions=new Map(rows.map(r=>[r.id,r.revision]));
  let items=rows.map(r=>{
    if(!validProject(r.document)||r.id!==r.document.id)throw Error("Unreadable project. No changes were made.");
    return hydrate(r.document,true);
  });
  const waiting=new Map(), running=new Set(),failed=new Set();
  const dirty=()=>waiting.size>0 || running.size>0;
  const announce=()=>status(failed.size?"Cloud save stopped. Check your connection or reopen the latest version. Export unsaved edits first.":dirty()?"Saving…":"Saved to cloud",failed.size>0);
  async function flush(id){
    if(running.has(id))return;
    running.add(id);
    try{
      while(waiting.has(id)){
        const document=waiting.get(id);
        const revision=versions.get(id);
        const method=document===null?"DELETE":revision?"PATCH":"POST";
        if(document===null&&!revision){waiting.delete(id);continue;}
        const path=table+(revision?"?id=eq."+id+"&revision=eq."+revision:"");
        const result=await request(path,{method,headers:{Prefer:"return=representation"},
          body:document===null?undefined:JSON.stringify(revision?{document}:{id,document})});
        if(result?.length!==1||result[0].id!==id)throw Error("Revision conflict");
        if(document===null)versions.delete(id);
        else versions.set(id,result[0].revision);
        if(waiting.get(id)===document)waiting.delete(id);
      }
    }catch{failed.add(id);}
    finally{running.delete(id);announce();}
  }
  function queue(id,value){
    items=items.filter(i=>i.id!==id);
    if(value)items.unshift(value);
    waiting.set(id,value);
    announce();
    if(!failed.has(id))void flush(id);
    return true;
  }
  return {list:()=>structuredClone(items),save:item=>queue(item.id,structuredClone(item)),remove:item=>queue(item.id,null),
    revision:id=>versions.get(id),
    dirty,retry(){for(const id of failed){failed.delete(id);void flush(id);}announce();}};
}

export async function account(){
  const panel=$("account-panel"),note=$("account-note"),state=$("sync-status");
  const tell=msg=>{note.textContent=msg;};
  let config,session,cloud,refresh;
  const url=new URL(location.href);
  const code=url.searchParams.get("code");
  const emailCallback=url.searchParams.get("br-login")==="email" ||
    (code && !url.searchParams.has("br-login") && localStorage.getItem(emailKey));
  const callback=url.searchParams.has("br-login")||emailCallback;
  if(callback)history.replaceState(null,"",location.pathname);
  try{session=JSON.parse(sessionStorage.getItem(sessionKey));}catch{}
  function forget(){
    sessionStorage.removeItem(demoKey);
    sessionStorage.removeItem(sessionKey);
    sessionStorage.removeItem(verifierKey);
    localStorage.removeItem(emailKey);
    history.replaceState(null,"",location.pathname);
    location.reload();
  }
  async function call(path,options={},token){
    const res=await fetch(config.url+path,{...options,signal:AbortSignal.timeout(15000),
      headers:{apikey:config.key,"Content-Type":"application/json",...options.headers,...(token?{Authorization:"Bearer "+token}:{})}});
    const data=await res.json().catch(()=>null);
    if(!res.ok)throw Error(data?.msg||data?.error_description||"Request failed. Check your account and connection.");
    return data;
  }
  function persist(data){
    if(!data?.access_token||!data?.user?.id||!data?.refresh_token)throw Error("Please sign in again.");
    if(session && session.user.id!==data.user.id)throw Error("Account changed. Sign in again.");
    session={access_token:data.access_token,refresh_token:data.refresh_token,user:{id:data.user.id,email:data.user.email},
      expires_at:data.expires_at||Date.now()/1000+data.expires_in,url:config.url};
    sessionStorage.setItem(sessionKey,JSON.stringify(session));
  }
  async function request(path,options){
    if(session.expires_at<Date.now()/1000+90){
      refresh??=call("/auth/v1/token?grant_type=refresh_token",{method:"POST",body:JSON.stringify({refresh_token:session.refresh_token})})
        .then(persist).finally(()=>refresh=null);
      await refresh;
    }
    return call(path,options,session.access_token);
  }
  function status(text,issue=false){
    state.textContent=text;
    state.hidden=false;
    $("retry-sync").hidden=!issue;
  }
  $("retry-sync").onclick=()=>cloud?.retry();
  $("logout").onclick=async()=>{
    if(cloud?.dirty()&&!confirm("Some changes haven’t synced. Discard those changes and sign out?"))return;
    if(config?.url===session?.url && session){
      try{await call("/auth/v1/logout?scope=local",{method:"POST"},session.access_token);}catch{/* Clear this tab even offline. */}
    }
    forget();
  };
  async function attempt(task){
    const controls=panel.querySelectorAll("form:not([method=dialog]) button");
    controls.forEach(b=>b.disabled=true);
    try{await task();}catch(err){tell(err.message);}
    finally{controls.forEach(b=>b.disabled=false);}
  }
  try{
    if(!session&&!callback&&sessionStorage.getItem(demoKey)){
      const demo=demoWorkspace();
      if(demo.seed)sessionStorage.setItem(demoKey,"[]");
      tell("Demo workspace · Edits stay in this tab and are cleared when you leave the demo. Live AI requests still use your configured provider.");
      $("logout").hidden=false;
      $("logout").textContent="Leave demo";
      $("logout").onclick=forget;
      document.querySelectorAll("[data-panel=account-panel]").forEach(b=>b.textContent="Demo");
      return demo;
    }
    if(!session&&!callback){
      $("demo-entry").hidden=false;
      $("demo-login").onclick=()=>{
        sessionStorage.setItem(demoKey,"new");
        history.replaceState(null,"",location.pathname+location.search+"#home");
        location.reload();
      };
    }
    config=await fetch("/api/account",{signal:AbortSignal.timeout(5000)}).then(r=>r.json());
    if(!config?.url||!config.key)throw Error("Cloud sign-in hasn’t been configured. You can keep using this browser as a guest.");
    if(session && session.url!==config.url)throw Error("Cloud settings changed. Sign out and reconnect.");
    if(callback){
      const verifier=emailCallback?localStorage.getItem(emailKey):sessionStorage.getItem(verifierKey);
      if(!code||!verifier)throw Error("Sign-in was cancelled. Try again.");
      persist(await call("/auth/v1/token?grant_type=pkce",{method:"POST",body:JSON.stringify({auth_code:code,code_verifier:verifier})}));
      if(emailCallback)localStorage.removeItem(emailKey);
      else sessionStorage.removeItem(verifierKey);
    }
    if(session){
      $("logout").hidden=false;
      const rows=[];
      for(let offset=0;;offset+=100){
        const page=await request(table+"?select=id,revision,document&order=updated_at.desc,id.asc&limit=100&offset="+offset);
        rows.push(...page);
        if(page.length<100)break;
      }
      cloud=cloudStore(rows,request,status);
      cloud.request=request;
      window.addEventListener("beforeunload",event=>{if(cloud.dirty()){event.preventDefault();event.returnValue=true;}});
      tell("Signed in as "+session.user.email+". Cloud projects are private to this account.");
      $("retry-sync").hidden=true;
      document.querySelectorAll("[data-panel=account-panel]").forEach(b=>b.textContent="Account");
      return cloud;
    }
    $("auth-form").hidden=false;
    tell("Sign in to save projects online. Your guest projects stay on this device.");
    call("/auth/v1/settings").then(settings=>{
      $("google-login").hidden=!settings?.external?.google;
    }).catch(()=>{ /* Email remains available if provider discovery fails. */ });
    $("google-login").onclick=()=>attempt(async()=>{
      const params=new URLSearchParams({provider:"google",redirect_to:location.origin+"/?br-login=1",
        ...await challenge(sessionStorage,verifierKey)});
      location.assign(config.url+"/auth/v1/authorize?"+params);
    });
    const email=$("login-email"),otp=$("login-code"),password=$("login-password");
    let mode="signin";
    function selectMode(next){
      mode=next;
      const link=mode==="link",signup=mode==="signup";
      password.value="";
      password.required=!link;password.disabled=link;
      password.minLength=signup?8:1;
      password.autocomplete=signup?"new-password":"current-password";
      $("password-field").hidden=link;
      $("auth-options").hidden=mode!=="signin";
      $("auth-reset").hidden=mode==="signin";
      $("auth-submit").textContent=signup?"Create account":link?"Send sign-in link":"Sign in";
      tell(signup?"Choose a new BriefReady password with at least 8 characters. Never use your Gmail password.":link?"We’ll email you a link or a one-time code.":"Use your BriefReady password or request an email link.");
    }
    $("auth-register").onclick=()=>selectMode("signup");
    $("auth-link").onclick=()=>selectMode("link");
    $("auth-form").onsubmit=event=>{
      event.preventDefault();
      attempt(async()=>{
        const redirect=encodeURIComponent(location.origin+"/?br-login=email");
        if(mode!=="link"){
          const signup=mode==="signup";
          const credentials={email:email.value.trim(),password:password.value};
          if(signup)Object.assign(credentials,await challenge(localStorage,emailKey));
          const result=await call(signup?"/auth/v1/signup?redirect_to="+redirect:"/auth/v1/token?grant_type=password",
            {method:"POST",body:JSON.stringify(credentials)});
          password.value="";
          if(signup&&!result?.access_token){
            selectMode("signin");
            tell("Check your email for a confirmation link. If you already have an account, sign in below.");
            return;
          }
          persist(result);
          location.reload();
        }else if(otp.hidden){
          await call("/auth/v1/otp?redirect_to="+redirect,{method:"POST",body:JSON.stringify({
            email:email.value.trim(),create_user:true,...await challenge(localStorage,emailKey)})});
          otp.hidden=false;otp.required=true;email.readOnly=true;
          $("auth-submit").textContent="Verify code";
          $("auth-reset").hidden=false;
          tell("Open the newest email link in this browser or enter the one-time code below.");otp.focus();
        }else{
          persist(await call("/auth/v1/verify",{method:"POST",body:JSON.stringify({email:email.value.trim(),token:otp.value.trim(),type:"email"})}));
          localStorage.removeItem(emailKey);
          location.reload();
        }
      });
    };
    $("auth-reset").onclick=()=>{
      otp.hidden=true;otp.required=false;otp.value="";email.readOnly=false;
      selectMode("signin");
    };
  }catch(err){
    tell(err.message);
    if(session){
      $("logout").hidden=false;
      $("account-reload").hidden=false;
      panel.showModal();
      // Never silently write a cloud user's changes into the guest library.
      return {list:()=>[],save:()=>false,remove:()=>false,unavailable:true};
    }
    if(callback){$("account-reload").hidden=false;panel.showModal();}
  }
  return null;
}
