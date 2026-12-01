"use strict";
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const { openAcademy } = require("./academy-db.cjs");
const { createAcademyApi } = require("./academy-api.cjs");
const { serveLibrary } = require("./library-files.cjs");
const files = {
  "/": "index.html",
  "/index.html": "index.html",
  "/styles.css": "styles.css",
  "/app.js": "app.js",
  "/room-core.js": "room-core.js",
  "/favicon.svg": "favicon.svg",
  "/regam-mark.webp": "regam-mark.webp",
  "/academy": "academy.html",
  "/academy.html": "academy.html",
  "/academy.css": "academy.css",
  "/academy.js": "academy.js",
  "/academy-i18n.js": "academy-i18n.js",
};
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2",
  ".mp4": "video/mp4", ".vtt": "text/vtt; charset=utf-8",
};
function createServer(port = 4318, { origin = "", db } = {}) {
  if (origin) {
    const parsed = new URL(origin);
    if (parsed.origin !== origin || parsed.protocol !== "https:") throw new Error("REGAM_ORIGIN must be a bare HTTPS origin.");
  }
  const allowedHosts = origin ? [new URL(origin).host] : [`127.0.0.1:${port}`, `localhost:${port}`];
  const academyDb = db || openAcademy(":memory:");
  const api = createAcademyApi(academyDb, { origin });
  const server = http.createServer({ requestTimeout: 15000, headersTimeout: 10000 }, (req, res) => {
    if (!allowedHosts.includes(req.headers.host)) {
      res.writeHead(403);
      return res.end("Forbidden host");
    }
    let url;
    try {
      url = new URL(req.url, "http://127.0.0.1");
    } catch {
      res.writeHead(400);
      return res.end("Bad request");
    }
    if (req.method === "GET" && url.pathname === "/healthz") {
      academyDb.prepare("SELECT 1 FROM users LIMIT 1").get();
      res.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
      return res.end("ok");
    }
    if (url.pathname.startsWith("/api/academy/")) return void api(req, res, url);
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405, { Allow: "GET, HEAD" });
      return res.end("Method not allowed");
    }
    const route = origin && url.pathname === "/" ? "/academy" : url.pathname === "/room" ? "/index.html" : url.pathname;
    if (route === "/library") {
      res.writeHead(308, { Location: "/library/", "Cache-Control": "no-store" });
      return res.end();
    }
    const isLibrary = route === "/library" || route.startsWith("/library/");
    const file = isLibrary ? route : Object.hasOwn(files, route) && files[route];
    if (!file) {
      res.writeHead(404);
      return res.end("Not found");
    }
    const isAcademy = file === "academy.html";
    const connect = isAcademy ? "'self'" : "'none'";
    const headers = {
      "Content-Type": types[path.extname(isLibrary && route.endsWith("/") ? "index.html" : file)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src ${connect}; img-src 'self' data:; font-src 'self'; media-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`,
    };
    if (isLibrary) return serveLibrary(req, res, route, headers);
    res.writeHead(200, headers);
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(path.join(__dirname, "dist", file)).on("error", () => res.destroy()).pipe(res);
  });
  server.once("close", () => academyDb.close());
  return server;
}

if (require.main === module) {
  const port = Number(process.env.REGAM_PORT || 4318);
  const origin = process.env.REGAM_ORIGIN || "";
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid REGAM_PORT");
  const server = createServer(port, { origin, db: openAcademy() });
  server.listen(port, "127.0.0.1", () =>
    console.log(`REGAM Academy: ${origin || `http://127.0.0.1:${port}/academy`}`),
  );
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => server.close());
}
module.exports = { createServer };
