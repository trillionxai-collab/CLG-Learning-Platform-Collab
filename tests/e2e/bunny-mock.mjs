// A tiny stand-in for the Bunny Stream API, started by Playwright. The dev
// server under test points at it through BUNNY_API_BASE. It keeps per-video
// state: POST /library/:lib/videos creates a video (encodeProgress 0, length 0),
// GET reads it, DELETE removes it. Tests steer it through a control endpoint:
//   POST /__control/:videoId   {"encodeProgress": 100, "length": 765}
//                              {"delayMs": 8000} makes its GET answer late
//   GET  /__control/:videoId   -> {"exists": bool, "deleted": bool, ...state}
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const port = Number(process.env.BUNNY_MOCK_PORT ?? 4011);
const videos = new Map();
const deleted = new Set();

const send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const parts = url.pathname.split("/").filter(Boolean);

  if (req.method === "GET" && url.pathname === "/health") {
    res.writeHead(200).end("ok");
    return;
  }

  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    const json = body ? JSON.parse(body) : {};

    if (parts[0] === "__control" && parts[1]) {
      const id = parts[1];
      if (req.method === "POST") {
        const video = videos.get(id);
        if (!video) return send(res, 404, { message: "unknown video" });
        Object.assign(video, json);
        return send(res, 200, video);
      }
      return send(res, 200, { exists: videos.has(id), deleted: deleted.has(id), ...(videos.get(id) ?? {}) });
    }

    // Everything else is the Stream API and needs the AccessKey.
    if (!req.headers.accesskey) return send(res, 401, { message: "missing AccessKey" });
    if (parts[0] !== "library" || parts[2] !== "videos") return send(res, 404, {});

    if (req.method === "POST" && parts.length === 3) {
      const guid = randomUUID();
      videos.set(guid, { guid, title: json.title ?? "", encodeProgress: 0, length: 0 });
      return send(res, 200, videos.get(guid));
    }
    const video = videos.get(parts[3]);
    if (!video) return send(res, 404, { message: "not found" });
    if (req.method === "GET") {
      // `delayMs` is a test control, not part of Bunny's answer.
      const { delayMs = 0, ...answer } = video;
      setTimeout(() => send(res, 200, answer), delayMs);
      return;
    }
    if (req.method === "DELETE") {
      videos.delete(parts[3]);
      deleted.add(parts[3]);
      return send(res, 200, { success: true });
    }
    return send(res, 405, {});
  });
}).listen(port, "127.0.0.1");
