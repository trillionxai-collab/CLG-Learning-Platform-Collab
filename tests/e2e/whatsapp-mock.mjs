// A tiny stand-in for the client's n8n WhatsApp webhook, started by
// Playwright. The dev server under test points at it through
// WHATSAPP_OTP_WEBHOOK_URL. POST /webhook/sent-otp keeps the last code per
// phone; GET /codes/<phone> returns { otp, count } so tests can read it.
import { createServer } from "node:http";

const port = Number(process.env.WHATSAPP_MOCK_PORT ?? 4012);
const codes = new Map(); // phone -> { otp, count }

createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200).end("ok");
    return;
  }
  if (req.method === "GET" && req.url?.startsWith("/codes/")) {
    const phone = decodeURIComponent(req.url.slice("/codes/".length));
    const entry = codes.get(phone);
    res.writeHead(entry ? 200 : 404, { "Content-Type": "application/json" });
    res.end(JSON.stringify(entry ?? {}));
    return;
  }
  if (req.method !== "POST" || req.url !== "/webhook/sent-otp") {
    res.writeHead(404, { "Content-Type": "application/json" }).end("{}");
    return;
  }
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    const { phone, otp } = JSON.parse(body || "{}");
    codes.set(phone, { otp, count: (codes.get(phone)?.count ?? 0) + 1 });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end('{"message":"Workflow was started"}');
  });
}).listen(port, "127.0.0.1");
