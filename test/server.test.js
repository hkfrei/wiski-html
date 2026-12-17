const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { loadFixture, mockUpstream } = require("./helpers.js");
const { app } = require("../server.js");

let server;
let host;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  host = `http://localhost:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

const get = async (path) => {
  const response = await fetch(`${host}${path}`);
  return { response, body: await response.text() };
};

/*
 * The snapshots contain the complete HTML. After an intended change, update
 * them with "npm run test:update" and review the diff.
 */

test("/ renders the index page", async (t) => {
  const { response, body } = await get("/");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/html/);
  t.assert.snapshot(body);
});

test("/wasser without a stationid renders the index page", async () => {
  const index = await get("/");
  const { response, body } = await get("/wasser");
  assert.equal(response.status, 200);
  assert.equal(body, index.body);
});

test("/wasser renders a Fliessgewässer station with documents", async (t) => {
  mockUpstream(t, loadFixture("station-fluss"), loadFixture("docs"));
  const { response, body } = await get("/wasser?stationid=21872");
  assert.equal(response.status, 200);
  assert.match(body, /1\.1\.1972 \| Aktiv/);
  assert.match(body, /https:\/\/data\.monitron\.ch\/UR_Hydrometrie\/bilder/);
  t.assert.snapshot(body);
});

test("/wasser renders a Boden station without documents", async (t) => {
  mockUpstream(t, loadFixture("station-boden"), []);
  const { response, body } = await get("/wasser?stationid=104505");
  assert.equal(response.status, 200);
  assert.match(body, /Centibar \(/);
  t.assert.snapshot(body);
});

test("/wasser still renders when the document server fails", async (t) => {
  mockUpstream(t, loadFixture("station-fluss"));
  const { response, body } = await get("/wasser?stationid=21872");
  assert.equal(response.status, 200);
  assert.match(body, /Es sind keine Bilder verfügbar/);
});

test("/wasser answers with the error page for an unknown station", async (t) => {
  mockUpstream(t, { stationList: [] });
  const { response, body } = await get("/wasser?stationid=999999999");
  assert.equal(response.status, 500);
  assert.match(body, /Error stack:/);
});

test("/boden escapes the stationid", async () => {
  const { response, body } = await get(
    `/boden?stationid=${encodeURIComponent("<script>alert(1)</script>")}`
  );
  assert.equal(response.status, 200);
  assert.ok(body.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!body.includes("<script>alert(1)"));
});

test("unknown routes answer with 404", async () => {
  const { response, body } = await get("/nope");
  assert.equal(response.status, 404);
  assert.equal(body, "Sorry this route does not exist!");
});

test("serves the frontend files with a JavaScript content type", async () => {
  for (const file of ["main.js", "modules/util_module.mjs"]) {
    const { response } = await get(`/javascript/frontend/${file}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /javascript/);
  }
});

test("sets the caching header and compresses the response", async () => {
  const { response } = await get("/");
  assert.equal(
    response.headers.get("cache-control"),
    "public, max-age=300, s-maxage=600s"
  );
  assert.ok(response.headers.get("content-encoding"));
});

test("sends the content security policy", async (t) => {
  const { response } = await get("/");
  // the order of the directives has no meaning and changes between helmet versions
  const directives = response.headers
    .get("content-security-policy")
    .split(";")
    .sort();
  t.assert.snapshot(directives);
});
