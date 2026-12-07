// A tiny stand-in for Razorpay's Orders API, started by Playwright. The dev
// server under test points at it through RAZORPAY_API_BASE. POST /v1/orders
// echoes the order back with a random id; nothing else is implemented.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";

const port = Number(process.env.RAZORPAY_MOCK_PORT ?? 4010);

createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200).end("ok");
    return;
  }
  if (req.method !== "POST" || req.url !== "/v1/orders") {
    res.writeHead(404, { "Content-Type": "application/json" }).end("{}");
    return;
  }
  if (!req.headers.authorization?.startsWith("Basic ")) {
    res.writeHead(401, { "Content-Type": "application/json" }).end("{}");
    return;
  }
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    const { amount, currency, receipt } = JSON.parse(body || "{}");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id: `order_test_${randomBytes(6).toString("hex")}`, amount, currency, receipt }));
  });
}).listen(port, "127.0.0.1");
