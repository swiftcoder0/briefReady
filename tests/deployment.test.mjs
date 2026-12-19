import test from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { once } from "node:events";
import { createBriefServer } from "../server.mjs";

async function probe(options, headers, method = "POST", path = "/api/analyze") {
  const server = createBriefServer({ trustProxy:false, allowedOrigins:"", ...options });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  try {
    return await new Promise((resolve, reject) => {
      const req = request({ hostname:"127.0.0.1", port, path, method,
        headers:{ "Content-Type":"application/json", ...headers(port) } }, res => {
        let body = "";
        res.on("data", chunk => { body += chunk; });
        res.on("end", () => resolve({status:res.statusCode, headers:res.headers, body}));
      });
      req.on("error", reject);
      req.end(method === "POST" ? "{}" : undefined);
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test("health responds without credentials or configuration details", async () => {
  const response = await probe({}, () => ({}), "GET", "/api/health");
  assert.equal(response.status, 200);
  assert.deepEqual(JSON.parse(response.body), {ok:true,status:"healthy"});
});

const cloud = {publicHost:true, trustProxy:true};
test("home module, stylesheet and local illustrations are served", async () => {
  for(const [name,type] of [["home.mjs","text/javascript"],["home.css","text/css"],["welcome.webp","image/webp"],["actions.webp","image/webp"],["projects.webp","image/webp"],["industries.webp","image/webp"],["specialties.webp","image/webp"]]){
    const response=await probe({},()=>({}),"GET","/home/"+name);
    assert.equal(response.status,200,name);
    assert.ok(response.headers["content-type"].startsWith(type),name);
    assert.ok(response.body.length>0,name);
  }
});
const proxy = {host:"service.internal:3000", "x-forwarded-host":"brief.example.com", "x-forwarded-proto":"https"};
// An empty POST reaching request validation returns 400; rejected origins return 403.
for (const [name, options, headers, status] of [
  ["direct cloud origin", {publicHost:true}, () => ({host:"brief.example.com",origin:"http://brief.example.com"}), 400],
  ["trusted proxy HTTPS origin", cloud, () => ({...proxy,origin:"https://brief.example.com"}), 400],
  ["unrelated origin", cloud, () => ({...proxy,origin:"https://other.example.com"}), 403],
  ["different origin port", cloud, () => ({...proxy,origin:"https://brief.example.com:8443"}), 403],
  ["untrusted forwarded host", {publicHost:true}, () => ({...proxy,origin:"https://brief.example.com"}), 403],
  ["localhost development", {}, port => ({host:"localhost:"+port,origin:"http://localhost:"+port}), 400],
  ["loopback development", {}, port => ({origin:"http://127.0.0.1:"+port}), 400],
  ["unrelated local host", {}, () => ({host:"other.example.com",origin:"http://other.example.com"}), 403],
  ["explicit origin", {allowedOrigins:"https://a.example, https://b.example"}, () => ({origin:"https://b.example"}), 400],
]) test(name, async () => assert.equal((await probe(options,headers)).status,status));

test("allowlisted browser frontend can preflight a JSON POST", async () => {
  const response = await probe({allowedOrigins:"https://client.example"}, () => ({
    origin:"https://client.example","access-control-request-method":"POST"
  }), "OPTIONS");
  assert.equal(response.status,204);
  assert.equal(response.headers["access-control-allow-origin"],"https://client.example");
  assert.equal(response.headers["access-control-allow-headers"],"Content-Type");
});

test("trusted proxy limits each first forwarded IP independently", async t => {
  const server = createBriefServer({trustProxy:true});
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = new URL("/api/analyze", "http://127.0.0.1:" + server.address().port);
  async function post(chain) {
    const response = await fetch(url, {
      method: "POST",
      headers: {"Content-Type":"application/json", Origin:url.origin, "X-Forwarded-For":chain},
      body: "{}"
    });
    await response.text();
    return response.status;
  }
  for (let i = 0; i < 15; i++) assert.equal(await post("192.0.2.1 , 192.0.2.10"), 400);
  assert.equal(await post("192.0.2.1, 192.0.2.11"), 429);
  assert.equal(await post("192.0.2.2, 192.0.2.10"), 400);
});
