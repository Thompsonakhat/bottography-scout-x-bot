import { safeErr } from "./errors.js";

async function readBody(response) {
  const text = await response.text().catch(() => "");
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { text, json };
}

function withTimeout(ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return {
    signal: controller.signal,
    clear: () => clearTimeout(timer)
  };
}

export async function xFetch(cfg, path, opts = {}) {
  const endpoint = String(cfg?.COOKMYBOTS_X_ENDPOINT || "").replace(/\/+$/, "");
  const key = String(cfg?.COOKMYBOTS_X_KEY || "");
  const method = String(opts.method || "GET").toUpperCase();
  const operation = String(opts.operation || path || "x.request");
  const finalPath = String(path || "").startsWith("/2/") ? String(path) : `/2/${String(path || "").replace(/^\/+/, "")}`;

  if (!endpoint || !key) {
    console.error("[x] not configured", {
      operation,
      COOKMYBOTS_X_ENDPOINT_set: Boolean(endpoint),
      COOKMYBOTS_X_KEY_set: Boolean(key)
    });
    return { ok: false, status: 412, json: null, text: "", headers: {}, error: "X_NOT_CONFIGURED" };
  }

  const started = Date.now();
  if (cfg.X_DEBUG) {
    console.log("[x] call start", { operation, method, path: finalPath });
  }

  const timeout = withTimeout(120000);
  try {
    const response = await fetch(`${endpoint}/proxy`, {
      method: "POST",
      signal: timeout.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        path: finalPath,
        method,
        query: opts.query || undefined,
        body: method === "GET" || method === "HEAD" ? undefined : opts.body,
        headers: opts.headers || undefined
      })
    });

    const { text, json } = await readBody(response);
    const proxyStatus = Number(json?.status || response.status);
    const out = {
      ok: response.ok && json?.ok !== false && proxyStatus < 400,
      status: proxyStatus,
      json: json?.data ?? json,
      text,
      headers: json?.headers || {},
      error: json?.error || json?.message || null
    };

    const meta = {
      operation,
      status: out.status,
      ms: Date.now() - started,
      retryAfter: out.headers?.retryAfter || out.headers?.["retry-after"] || null,
      rateLimitReset: out.headers?.rateLimitReset || out.headers?.["x-rate-limit-reset"] || null,
      error: out.error || null
    };

    if (out.ok) {
      if (cfg.X_DEBUG) console.log("[x] call success", meta);
    } else {
      console.warn("[x] call failure", {
        ...meta,
        bodySnippet: cfg.X_LOG_BODY ? String(text || "").slice(0, 300) : undefined
      });
    }

    return out;
  } catch (err) {
    console.error("[x] call exception", {
      operation,
      method,
      path: finalPath,
      ms: Date.now() - started,
      error: safeErr(err)
    });
    return { ok: false, status: 0, json: null, text: "", headers: {}, error: safeErr(err) };
  } finally {
    timeout.clear();
  }
}
