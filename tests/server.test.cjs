const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createServer } = require("../server.cjs");
test("loopback server serves only explicit assets, blocks writes and foreign hosts", async () => {
  const port = 4328,
    server = createServer(port);
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  const request = (route, method = "GET", host = `127.0.0.1:${port}`) =>
    new Promise((resolve, reject) => {
      const r = http.request(
        {
          host: "127.0.0.1",
          port,
          path: route,
          method,
          headers: { Host: host },
        },
        (res) => {
          let data = "";
          res.on("data", (c) => (data += c));
          res.on("end", () =>
            resolve({ status: res.statusCode, headers: res.headers, data }),
          );
        },
      );
      r.on("error", reject);
      r.end();
    });
  try {
    const page = await request("/");
    assert.equal(page.status, 200);
    assert.match(page.headers["content-security-policy"], /connect-src 'none'/);
    assert.equal((await request("/.env")).status, 404);
    assert.equal((await request("/server.cjs")).status, 404);
    assert.equal((await request("/", "POST")).status, 405);
    assert.equal((await request("/", "GET", "evil.invalid")).status, 403);
    assert.equal((await request("/room-core.js")).status, 200);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
