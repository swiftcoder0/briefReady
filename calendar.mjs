// Google access is granted per browser session. Never serialize a token in a brief.
const scope="https://www.googleapis.com/auth/calendar.events.owned";
let grant,script;
export async function prepareGoogle(clientId){
  if(!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId))throw Error("Enter a Google web client ID.");
  if(!window.google?.accounts?.oauth2){
    script??=new Promise((resolve,reject)=>{
      const tag=document.createElement("script");
      tag.src="https://accounts.google.com/gsi/client";tag.async=true;
      tag.onload=resolve;
      tag.onerror=()=>{script=null;reject(Error("Google sign-in could not load. Check your connection."));};
      document.head.append(tag);
    });
    await script;
  }
  return ()=>new Promise((resolve,reject)=>{
    if(grant?.id===clientId&&grant.until>Date.now())return resolve(grant.token);
    const fail=()=>reject(Error("Calendar permission was not granted. No event changed."));
    const client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,
      callback:r=>{
        if(!r.access_token||r.error)return fail();
        grant={id:clientId,token:r.access_token,until:Date.now()+(r.expires_in-60)*1000};
        resolve(grant.token);
      },error_callback:fail});
    client.requestAccessToken();
  });
}
export function disconnect(){grant=undefined;}
export function eventId(uid){
  if(!/^[a-f0-9-]{32,36}$/i.test(uid))throw Error("Invalid milestone identifier.");
  return "br"+uid.toLowerCase().replaceAll("-","");
}

export async function syncGoogle(event,token,fetcher=fetch){
  const start=new Date(event.instant||event.date);
  if(!event.title?.trim()||!Number.isFinite(+start)||!token)throw Error("Check the event details and connection.");
  const id=eventId(event.uid),update=!!event.remote;
  const endpoint="https://www.googleapis.com/calendar/v3/calendars/primary/events";
  const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
  const body={summary:event.title,start:{dateTime:start.toISOString()},end:{dateTime:new Date(+start+1800000).toISOString()},
    reminders:{useDefault:false,overrides:[{method:"popup",minutes:Number(event.minutes)}]}};
  if(update){
    if(!event.remote.etag||event.remote.id!==id)throw Error("Missing Google event version. Check Calendar first.");
    headers["If-Match"]=event.remote.etag;
  }else body.id=id;
  if(event.email&&!update)body.attendees=[{email:event.email}];
  const response=await fetcher(endpoint+(update?"/"+id:"")+"?sendUpdates="+(event.email?"all":"none"),
    {method:update?"PATCH":"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(18000)});
  if(!response.ok){
    if(response.status===401)disconnect();
    throw Error(({401:"Reconnect Google Calendar.",403:"Check Calendar API access and permissions.",
      404:"Event unavailable. Check the connected Google account.",409:"An event with this ID exists. Check Google Calendar before retrying.",
      412:"The Google event was edited elsewhere. Review it in Calendar. No changes overwritten."})[response.status]||"Calendar update failed. Your local milestone is saved.");
  }
  const data=await response.json();
  if(data.id!==id||!data.etag)throw Error("Check Google Calendar to verify this event.");
  return {id,etag:data.etag,seq:event.seq};
}

export function localTime(instant){
  const d=new Date(instant);
  return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
export function reschedule(event,date,version){
  const instant=new Date(date).toISOString();
  if(localTime(instant)!==date)throw Error("Choose an existing local time.");
  return {...event,date,instant,seq:event.seq+1,version};
}
