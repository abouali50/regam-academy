"use strict";

const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "dist", "library");
const assets = new Map();
const allowed = new Set([".html", ".css", ".js", ".woff2", ".jpg", ".png", ".webp", ".mp4", ".vtt"]);

function inventory(directory, prefix) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const absolute = path.join(directory, entry.name);
    const route = prefix + "/" + entry.name;
    if (entry.isDirectory()) inventory(absolute, route);
    else if (entry.isFile() && allowed.has(path.extname(entry.name))) assets.set(route, absolute);
  }
}
inventory(root, "/library");

function serveLibrary(req, res, route, headers) {
  const canonical = route === "/library" || route === "/library/" ? "/library/index.html" : route;
  const file = assets.get(canonical);
  if (!file) {
    res.writeHead(404);
    return res.end("Not found");
  }
  const size = fs.statSync(file).size;
  const range = req.headers.range;
  let start = 0;
  let end = size - 1;
  let status = 200;
  const responseHeaders = { ...headers, "Accept-Ranges": "bytes" };
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
    } else {
      start = size;
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) {
      res.writeHead(416, { ...responseHeaders, "Content-Range": "bytes */" + size });
      return res.end();
    }
    status = 206;
    responseHeaders["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  responseHeaders["Content-Length"] = Math.max(0, end - start + 1);
  res.writeHead(status, responseHeaders);
  if (req.method === "HEAD" || !size) return res.end();
  fs.createReadStream(file, { start, end }).on("error", () => res.destroy()).pipe(res);
}

module.exports = { serveLibrary };
