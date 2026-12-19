import test from "node:test";
import assert from "node:assert/strict";
import {artworkFor} from "../home/home.mjs";

test("Project artwork uses the subject before broad categories and supports overrides",()=>{
  const entry={analysis:{title:"Wedding photographer",iconKey:"events",industry:"Events"},type:"Website"};
  assert.equal(artworkFor(entry),"photography");
  assert.equal(artworkFor({...entry,artwork:"dental"}),"dental");
  assert.equal(artworkFor({...entry,artwork:"unknown"}),"photography");
});

test("Unknown subjects fall back to type or a plain folder",()=>{
  const analysis={title:"Aurora",industry:"Other",iconKey:"general"};
  for(const [type,key] of [["Website","website"],["Design","design"],["Mobile app","mobile_app"],["E-commerce","shopping"],["Custom","folder"]]){
    assert.equal(artworkFor({analysis,type}),key);
  }
  for(const [title,key] of [["Gym website","fitness"],["Law firm","legal"],["Leadership coaching","website"],["Hotel booking","hotel"]]){
    assert.equal(artworkFor({analysis:{...analysis,title},type:"Website"}),key);
  }
});
