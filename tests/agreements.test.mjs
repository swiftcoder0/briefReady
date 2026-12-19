import {test} from "node:test";
import assert from "node:assert/strict";
import {deliverables,receipt} from "../home/agreements.mjs";

test("ScopeMatch reviews the edited deliverables, not internal checks or old suggestions",()=>{
  const brief="# Clinic\n## Deliverables and requirements\n- [ ] Doctors\n- [x] Booking requests\n- [ ] Doctors\n## Acceptance criteria\n- [ ] Internal check";
  assert.deepEqual(deliverables(brief),["Doctors","Booking requests"]);
  assert.deepEqual(deliverables("## Deliverables and requirements\nTo be confirmed.\n## Other\n- [ ] Later"),[]);
  assert.deepEqual(deliverables("Updated scope\n- [ ] Custom upload"),["Custom upload"]);
});
test("Both parties can retain a timestamped record without exposing the link or project ID",()=>{
  const base={id:"public receipt",title:"Clinic",version:2,created_at:"2026-01-01T10:00:00Z",
    submitted_at:"2026-01-02T11:22:33Z",token:"private credential",project_id:"owner only",
    items:["Doctors","Booking"],brief:"Unchanged draft",signer:"Test client"};
  const approved=receipt({...base,status:"approved",decisions:["accept","accept"]});
  for(const field of [base.id,base.title,"v2",base.submitted_at,"Accepted — Booking",base.signer,base.brief])assert(approved.includes(field));
  assert(!approved.includes(base.token)&&!approved.includes(base.project_id));
  const rejected=receipt({...base,status:"changes",feedback:"Use phone requests",decisions:["accept","reject"]});
  assert.match(rejected,/Rejected — Booking/);
  assert.match(rejected,/Use phone requests/);
  assert.doesNotMatch(rejected,/Approved/);
});
