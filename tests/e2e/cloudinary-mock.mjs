// A tiny stand-in for Cloudinary's Upload and Admin APIs, started by
// Playwright. The dev server under test points at it through
// CLOUDINARY_API_BASE, and the browser's chunked upload goes to the endpoint
// the server signs, so it lands here too. Per-video state is set by tests:
//   POST /__control/<public_id>   {"ready": true, "duration": 765}
//   GET  /__control/<public_id>   -> {"exists", "deleted", "uploadIds", ...state}
//   POST /__control               {"failUploads": true}  (drop every chunk request until set back to false;
//                                 a count would not work: Chrome silently retries a dropped POST)
import { createServer } from "node:http";

const port = Number(process.env.CLOUDINARY_MOCK_PORT ?? 4011);
const TRANSFORMATION = "c_limit,h_720,w_1280,q_auto,vc_h264";

/** public_id -> { exists, deleted, ready, duration, uploadIds: Set } */
const videos = new Map();
let failUploads = false;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function video(id) {
  if (!videos.has(id)) videos.set(id, { exists: false, deleted: false, ready: false, duration: 0, uploadIds: new Set() });
  return videos.get(id);
}

function send(res, status, body) {
  res.writeHead(status, { ...cors, "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function formOf(req) {
  return new Request("http://mock", { method: "POST", headers: req.headers, body: req, duplex: "half" }).formData();
}

async function jsonOf(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://mock");
    const path = decodeURIComponent(url.pathname);
    if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
    if (path === "/health") return send(res, 200, { ok: true });

    if (path === "/__control" && req.method === "POST") {
      failUploads = Boolean((await jsonOf(req)).failUploads);
      return send(res, 200, { failUploads });
    }
    if (path.startsWith("/__control/")) {
      const v = video(path.slice("/__control/".length));
      if (req.method === "POST") Object.assign(v, await jsonOf(req));
      return send(res, 200, { ...v, uploadIds: [...v.uploadIds] });
    }

    let m = /^\/v1_1\/[^/]+\/video\/upload$/.exec(path);
    if (m && req.method === "POST") {
      if (failUploads) {
        return req.socket.destroy(); // a dropped connection
      }
      const form = await formOf(req);
      for (const field of ["api_key", "timestamp", "signature", "public_id", "file"]) {
        if (!form.get(field)) return send(res, 400, { error: { message: `Missing ${field}` } });
      }
      const v = video(String(form.get("public_id")));
      v.uploadIds.add(req.headers["x-unique-upload-id"]);
      const [, end, total] = /bytes \d+-(\d+)\/(\d+)/.exec(String(req.headers["content-range"])) ?? [];
      if (Number(end) + 1 !== Number(total)) return send(res, 200, { done: false });
      v.exists = true;
      return send(res, 200, { done: true, public_id: form.get("public_id"), type: "authenticated", duration: v.duration });
    }

    m = /^\/v1_1\/[^/]+\/resources\/video\/authenticated\/(.+)$/.exec(path);
    if (m && req.method === "GET") {
      if (!req.headers.authorization?.startsWith("Basic ")) return send(res, 401, { error: { message: "No auth" } });
      const v = video(m[1]);
      if (!v.exists || v.deleted) return send(res, 404, { error: { message: "Resource not found" } });
      return send(res, 200, {
        public_id: m[1],
        duration: v.duration,
        derived: v.ready ? [{ transformation: TRANSFORMATION, format: "mp4" }] : [],
      });
    }

    m = /^\/v1_1\/[^/]+\/video\/destroy$/.exec(path);
    if (m && req.method === "POST") {
      const v = video(String((await formOf(req)).get("public_id")));
      if (!v.exists || v.deleted) return send(res, 200, { result: "not found" });
      v.deleted = true;
      return send(res, 200, { result: "ok" });
    }

    send(res, 404, { error: { message: `No mock for ${req.method} ${path}` } });
  } catch (error) {
    send(res, 500, { error: { message: String(error) } });
  }
}).listen(port, "127.0.0.1", () => console.log(`cloudinary mock on ${port}`));
