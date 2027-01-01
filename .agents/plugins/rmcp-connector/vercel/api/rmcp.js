// Zero-dependency Vercel Serverless Function for RMCP web relay (send/receive/ack/health).
// Note: In-memory queue is ephemeral per serverless instance; pair with Drive/KV for persistence.
const crypto = require("crypto");

const ALLOWLISTED_OPS = new Set([
  "status_probe",
  "rforge_sync_notice",
  "readback_request",
  "device_ping",
]);
const SECRET_RE =
  /(-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z\-_]{20,})/;

const INBOX = [];
const ACKS = [];

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function authorized(req) {
  const token = process.env.RMCP_RELAY_TOKEN;
  if (!token) return false;
  return req.headers.authorization === `Bearer ${token}`;
}

module.exports = (req, res) => {
  setCors(res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }

  const url = new URL(req.url || "/", "https://localhost");
  const action = url.searchParams.get("action") || "health";

  if (req.method === "GET" && (action === "health" || url.pathname.endsWith("/health"))) {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({
        ok: true,
        service: "rmcp-vercel-relay",
        queue_depth: INBOX.length,
        acks_count: ACKS.length,
        simulated: false,
        signature_state: "unsigned",
        timestamp: new Date().toISOString(),
      })
    );
  }

  if (!authorized(req)) {
    res.statusCode = 401;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ ok: false, error: "Unauthorized (set RMCP_RELAY_TOKEN)" }));
  }

  if (req.method === "GET" && action === "pull") {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ ok: true, queue_depth: INBOX.length, inbox: INBOX, acks: ACKS }));
  }

  if (req.method === "POST") {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) req.destroy();
    });
    req.on("end", () => {
      try {
        if (SECRET_RE.test(raw)) {
          res.statusCode = 400;
          return res.end(JSON.stringify({ ok: false, error: "Secret pattern rejected" }));
        }
        const body = JSON.parse(raw || "{}");
        if (action === "send") {
          if (!ALLOWLISTED_OPS.has(body.op)) {
            res.statusCode = 400;
            return res.end(JSON.stringify({ ok: false, error: "Operation not allowlisted" }));
          }
          const digest = crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex");
          const entry = { ...body, relay_sha256: digest, received_at: new Date().toISOString() };
          INBOX.push(entry);
          res.statusCode = 201;
          return res.end(JSON.stringify({ ok: true, queue_depth: INBOX.length, entry }));
        }
        if (action === "ack") {
          const ack = {
            ack_line: `RWEB-ACK-OK-${body.parcel_id || "unknown"}`,
            parcel_id: body.parcel_id,
            origin_seat: body.origin_seat,
            target_seat: body.target_seat,
            simulated: false,
            execution_mode: "live",
            signature_state: "unsigned",
            queue_depth: INBOX.length,
            created: new Date().toISOString(),
          };
          ACKS.push(ack);
          res.statusCode = 201;
          return res.end(JSON.stringify({ ok: true, ack }));
        }
        res.statusCode = 400;
        return res.end(JSON.stringify({ ok: false, error: "Unknown action" }));
      } catch {
        res.statusCode = 400;
        return res.end(JSON.stringify({ ok: false, error: "Invalid JSON" }));
      }
    });
    return;
  }

  res.statusCode = 404;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify({ ok: false, error: "Not found" }));
};
