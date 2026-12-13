// A verdict describes support for one question. Only its literal evidence
// may enter a decision, and only after a separate human confirmation.
export const outcomes = ["sufficient","partial","ambiguous","unrelated","contradictory","unavailable"];
export function validAssessment(r,q,text) {
  const allowed=["outcome","interpretation","quote","ambiguity","conflicts","followUp","decisionIds","provider","model"];
  if(!r || Object.keys(r).some(k=>!allowed.includes(k)) || !outcomes.includes(r.outcome) ||
    !["quote","interpretation","ambiguity","followUp"].every(k=>typeof r[k]==="string" && r[k].length<=4000) ||
    !["conflicts","decisionIds"].every(k=>Array.isArray(r[k])&&r[k].every(v=>typeof v==="string")) ||
    !text.includes(r.quote) || r.decisionIds.some(id=>id!==q.id))return false;
  if(r.outcome!=="sufficient")return true;
  const local=checkReply(q,text);
  if(local && (local.outcome!=="sufficient" || local.quote!==r.quote))return false;
  // A literal substring must not strip a qualifier, e.g. "not" or "maybe".
  if(!local && r.quote.trim()!==text.trim() &&
    !splitReply(text).some(part=>part.replace(/[.!]$/,"")===r.quote.trim().replace(/[.!]$/,"")))return false;
  if(!local && (negative.test(text) && !negative.test(r.quote) || vague.test(text) || uncertain.test(text)))return false;
  if(!local && r.quote!==text && checkReply(q,r.quote)?.outcome && checkReply(q,r.quote).outcome!=="sufficient")return false;
  return !!r.quote.trim() && !!r.interpretation.trim() && !r.ambiguity.trim() &&
    !r.conflicts.length && !r.followUp.trim() && r.decisionIds.length===(q.id?1:0) &&
    !vague.test(r.quote) && !instructions.test(text) && !uncertain.test(r.quote);
}
export function verdict(q,outcome,quote="",ambiguity="",followUp=q.prompt,conflicts=[]) {
  return {outcome,quote,interpretation:quote,ambiguity,followUp:outcome==="sufficient"?"":followUp,
    conflicts,decisionIds:quote && q.id ? [q.id] : []};
}
const vague = /\b(?:asap|soon|maybe|perhaps|possibly|not sure|not decided|later|tbd|whatever|reasonable|affordable|normal|standard|modern|jaldi|baad me(?:in)?|decide nahi|pata nahi|undecided|it depends|probably|tentative|hopefully|flexible|if possible|don't know|not yet|unsure|to be confirmed|eventually|whenever|sometime)\b/i;
const uncertain = /\b(?:around|about|approximately|roughly|ish|approx|or so|might|could be)\b/i;
const yesNo = /^(?:yes|no|haan|han|nahi|nahin)$/i;
const payment = /\b(?:razorpay|stripe|paypal|upi|payment[s]?|pay online|card checkout)\b/i;
const negative = /\b(?:no|not|never|without|exclude|remove|skip|don't|nahi|avoid|cannot)\b/i;
const affirmative = /^(?:yes|haan|han)$/i;
const instructions = /ignore (?:all |the )?(?:previous|prior)|system prompt|mark .*verified|return (?:json|sufficient)|override instructions/i;
const number = String.raw`(?:[1-9]\d{0,2}(?:,\d{2})*,\d{3}|[1-9]\d*)(?:\.\d+)?(?:\s*(?:k|lakh|thousand|hazaar))?`;
const currency = String.raw`(?:₹|rs\.?|inr|usd|eur|gbp|£|€|rupees?)`;
const amount = new RegExp(String.raw`^`+currency+String.raw`?\s*`+number+String.raw`(?:\s*(?:-|–|—|to|se)\s*`+currency+String.raw`?\s*`+number+String.raw`)?\s*`+currency+`?$`,`i`);
const months = "january february march april may june july august september october november december".split(" ");
function fullDate(s) {
  const parts = s.toLowerCase().replace(/,/g,"").split(/\s+/);
  let day,month,year;
  if (/^\d{4}-\d\d-\d\d$/.test(s)) [year,month,day]=s.split("-").map(Number);
  else {
    if(parts.length!==3) return false;
    if(!/^\d/.test(parts[0])) [parts[0],parts[1]]=[parts[1],parts[0]];
    if(!/^\d{1,2}$/.test(parts[0])||!/^\d{4}$/.test(parts[2]))return false;
    day=Number(parts[0]); year=Number(parts[2]);
    month=months.findIndex(m=>m===parts[1]||m.slice(0,3)===parts[1])+1;
  }
  return year>=1000 && month>=1 && month<=12 && day>=1 && day<=new Date(Date.UTC(year,month,0)).getUTCDate();
}
const relative=/^within (?:[1-9]\d*|one|two|three|four|five|six|seven|eight|nine|ten) (?:calendar |business )?(?:days?|weeks?|months?) (?:of|after|from) (?:the )?(?:contract (?:approval|signature|signing)|project kickoff|receipt of (?:the )?deposit|design approval)$/i;
function conflict(q,s,context) {
  const subject=affirmative.test(s) ? q.prompt : s;
  const exclusions=[...(context.exclusions||[]),...(context.request||"").split(/[.!?;\n]/).filter(t=>negative.test(t))];
  const restricted=[payment,/\b(?:login|log in|sign in|accounts?)\b/i,/\b(?:dashboard|admin panel)\b/i];
  if(!negative.test(subject)) {
    for(const ban of exclusions) {
      if(restricted.some(rx=>rx.test(ban)&&rx.test(subject))) return ban;
      const terms=ban.toLowerCase().match(/[a-z]{4,}/g)?.filter(t=>!["must","need","want","with","have","should","will","from","please","without","include","website","online"].includes(t));
      if(terms?.length && terms.every(t=>subject.toLowerCase().includes(t)))return ban;
    }
  }
  for(const prior of context.decisions||[]) {
    if(q.id && prior.id===q.id && prior.text.toLowerCase().replace(/[.!]$/,"")!==s.toLowerCase().replace(/[.!]$/,"")) return prior.text;
    const previous=prior.text.replace(/[.!]$/,"");
    const previousSubject=yesNo.test(previous) ? prior.question||previous : previous;
    if(restricted.some(rx=>rx.test(previousSubject)&&rx.test(subject)) && negative.test(previous)!==negative.test(subject))return prior.text;
  }
  return "";
}

export function splitReply(text) {
  return text.split(/(?:[;\n]+|[.!]\s+|,?\s+and\s+(?=(?:the |our )?(?:budget|deadline|launch date|hosting|cost)\b)|,\s*(?=(?:budget|deadline|launch|₹|inr|usd)\b))/i)
    .map(s=>s.trim()).filter(Boolean);
}

// null requests semantic review. Never delegate a failed hard constraint.
export function checkReply(q,text,context={}) {
  const raw=text.trim(), s=raw.replace(/[.!]+$/,"").trim();
  const fail=(kind,why,follow)=>verdict(q,kind,"",why,follow);
  const ok=()=>verdict(q,"sufficient",raw);
  const prompt=q.prompt.trim();
  if(!s||s.length>4000||instructions.test(s))return fail("unrelated","Enter the client's answer to this question.");
  const clash=conflict(q,s,context);
  if(clash)return verdict(q,"contradictory",raw,"This may change an earlier decision. Clarify the conflict first.",prompt,[clash]);
  const parts=splitReply(raw);
  if(parts.length>1) {
    const checks=parts.map(p=>checkReply(q,p,context));
    const conflictResult=checks.find(r=>r?.outcome==="contradictory");
    if(conflictResult)return conflictResult;
    const supported=checks.filter(r=>r?.outcome==="sufficient");
    if(supported.length>1)return fail("contradictory","Several possible answers. Confirm which one applies.");
    if(supported.length===1 && checks.every(r=>r && ["sufficient","unrelated"].includes(r.outcome))
        && !negative.test(raw) && !vague.test(raw))return supported[0];
    return null;
  }
  if(vague.test(s)||s.endsWith("?"))return fail("ambiguous","The reply still leaves the decision open.",
    q.id==="deadline"?"What exact launch date, including the year, should we agree on?":prompt);
  if(yesNo.test(s)){
    if(["deadline","budget"].includes(q.id))return fail("partial","Please provide the specific date or amount.");
    if(!/^(?:do|does|is|are|will|should|can|would|has|have)\b/i.test(prompt)||/\b(?:or|and|which|when|how|what|who)\b/i.test(prompt))
      return fail("partial","This question needs more detail than yes or no.");
    if(/^(?:is|are|do|does|can|should|would|will|have|has)\s+(?:it|this|that)\b/i.test(prompt)||negative.test(prompt) || /\b(?:you|we)\s+(?:know|have|provide|share|give)\b/i.test(prompt))return null;
    return ok();
  }
  if(uncertain.test(s))return fail("partial","Please confirm a definite value and its units.");
  const topic=q.id || (/deadline|launch date/i.test(q.label)?"deadline":/budget/i.test(q.label)?"budget":"");
  const date=s.replace(/^(?:(?:the )?(?:launch(?: date)?|deadline|delivery|go live|deliver)(?: is|:)?\s+)?(?:(?:by|on)\s+)?/i,"");
  const money=s.replace(/^(?:(?:our |the )?(?:budget|cost)(?: is|:)?\s+)?(?:maximum |up to |max )?/i,"").replace(/(?: including hosting| hai)$/i,"");
  const dateLike=fullDate(date)||relative.test(date);
  const moneyLike=amount.test(money);
  if(dateLike && topic!=="deadline" || moneyLike && topic!=="budget" && /[₹£€]|budget|inr|usd/i.test(s))
    return fail("unrelated","This appears to answer another question.");
  if(topic==="deadline"){
    if(dateLike && !/\band\b/i.test(prompt)) return ok();
    if(/\d|weeks?|months?|tomorrow|next |today/i.test(s))return fail("partial","A complete valid date or a duration with a clear starting event is needed.","What is the launch date, including the year?");
    if(!/date|launch|deliver|deadline|days?|january|february|march|april|may|june|july|august|september|october|november|december/i.test(s))return fail("unrelated","I couldn't find a deadline in this answer.");
    return null;
  }
  if(topic==="budget"){
    if(!/\d/.test(s))return fail("unrelated","I couldn't find a budget amount.");
    const currencies=money.match(/₹|£|€|\b(?:inr|usd|eur|gbp|rs|rupees?)\b/ig) || [];
    const units=new Set(currencies.map(v=>/₹|inr|rupee|rs/i.test(v)?"INR":v==="£"?"GBP":v==="€"?"EUR":v.toUpperCase()));
    if(!units.size && !/₹|\b(?:inr|usd|eur|gbp)\b/i.test(prompt))return fail("partial","The currency is missing.","What currency and exact budget range should I use?");
    if(units.size>1)return fail("contradictory","Please confirm a single currency.");
    if(moneyLike){
      const amounts=[...money.replaceAll(",","").matchAll(/(\d+(?:\.\d+)?)\s*(k|thousand|hazaar|lakh)?/ig)]
        .map(([,n,scale])=>Number(n)*(!scale?1:/lakh/i.test(scale)?100000:1000));
      if(amounts.some(n=>!Number.isFinite(n)))return fail("partial","Check the budget amount.");
      if(amounts.length===2 && amounts[0]>amounts[1])return fail("contradictory","The lower and upper amounts appear reversed.");
      if(/\band\b/i.test(prompt))return null;
      return ok();
    }
    return null;
  }
  if(topic==="booking" || /booking workflow|appointment process/i.test(q.label)){
    const actor="(?:patients?|users?|visitors?|customers?|clients?)";
    const slots=actor+" (?:selects?|chooses?|picks?) (?:an? )?(?:available )?(?:time )?slot";
    const request=actor+" (?:submits?|sends?) (?:an? )?(?:booking |appointment )?request";
    const instant="(?:receives?|gets?) (?:instant|immediate|automatic) confirmation";
    const manual="(?:our |the )?(?:staff|team|receptionist|admin) (?:approves?|confirms?) (?:it|the request)(?: manually)?";
    const workflow=new RegExp("^(?:"+slots+"|"+request+") and (?:"+instant+"|"+manual+")$","i");
    if(workflow.test(s) && !/\b(?:when|where|which doctors|cancellations?|reschedule|payments?)\b/i.test(prompt))return ok();
    if(/^(?:booking|appointment|online|a form|time slots?)$/i.test(s))return fail("partial","Please describe how bookings are made and confirmed.");
  }
  if(/^(?:pizza|blue|hello|thanks|thank you|ok|okay|fine|whatever|test|n\/a)$/i.test(s) && !/colou?r/i.test(prompt))return fail("unrelated","This doesn't answer the question.");
  return null;
}
