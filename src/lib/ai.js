import { safeErr } from "./errors.js";

export function buildBotProfile() {
  return [
    "Bot Profile: Bottography Scout is an X crypto engagement analyst.",
    "Public feature: mention-based influencer analysis on X. Users mention the bot with one crypto influencer handle to receive a short Bottography engagement report.",
    "Rules: only respond to valid X mentions; use CookMyBots X proxy data; produce short professional Bottography reports; avoid unsupported claims beyond the available public data."
  ].join(" ");
}

function withTimeout(ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return {
    signal: controller.signal,
    clear: () => clearTimeout(timer)
  };
}

async function postJson(cfg, path, body, feature) {
  const base = String(cfg.COOKMYBOTS_AI_ENDPOINT || "").replace(/\/+$/, "");
  const key = String(cfg.COOKMYBOTS_AI_KEY || "");
  const timeoutMs = Number(cfg.AI_TIMEOUT_MS || 600000);
  const retries = Number(cfg.AI_MAX_RETRIES || 2);

  if (!base || !key) {
    throw new Error("AI gateway is not configured.");
  }

  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const started = Date.now();
    const timeout = withTimeout(timeoutMs);
    try {
      console.log("[ai] call start", { feature, path, attempt });
      const response = await fetch(`${base}${path}`, {
        method: "POST",
        signal: timeout.signal,
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body || {})
      });

      const text = await response.text().catch(() => "");
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }

      if (!response.ok) {
        const err = new Error(json?.error || json?.message || `AI HTTP ${response.status}`);
        err.response = { data: json };
        err.status = response.status;
        throw err;
      }

      console.log("[ai] call success", {
        feature,
        path,
        attempt,
        status: response.status,
        ms: Date.now() - started
      });
      return json;
    } catch (err) {
      lastErr = err;
      console.warn("[ai] call failure", {
        feature,
        path,
        attempt,
        error: safeErr(err),
        ms: Date.now() - started
      });

      const status = Number(err?.status || 0);
      const retriable = status === 429 || status >= 500 || status === 0;
      if (!retriable || attempt >= retries) break;
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    } finally {
      timeout.clear();
    }
  }

  throw lastErr || new Error("AI request failed.");
}

export async function aiChat(cfg, messages, { feature = "chat", meta = {} } = {}) {
  const safeMessages = Array.isArray(messages) ? messages : [{ role: "user", content: String(messages || "") }];
  const payload = {
    messages: [
      { role: "system", content: buildBotProfile() },
      ...safeMessages.map((message) => ({
        role: message.role === "system" ? "system" : message.role === "assistant" ? "assistant" : "user",
        content: String(message.content || "").slice(0, 12000)
      }))
    ],
    meta: {
      platform: "x",
      feature,
      ...meta
    }
  };

  const json = await postJson(cfg, "/chat", payload, feature);
  const content = json?.output?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("AI response did not include output.content.");
  }
  return content.trim();
}
