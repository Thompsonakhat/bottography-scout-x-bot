const REQUIRED = [
  "MONGODB_URI",
  "COOKMYBOTS_X_ENDPOINT",
  "COOKMYBOTS_X_KEY",
  "COOKMYBOTS_AI_ENDPOINT",
  "COOKMYBOTS_AI_KEY"
];

function trimSlash(value) {
  let out = String(value || "").trim();
  while (out.endsWith("/")) out = out.slice(0, -1);
  return out;
}

function numberEnv(key, fallback) {
  const raw = Number(process.env[key] || fallback);
  return Number.isFinite(raw) ? raw : fallback;
}

export function loadConfig() {
  const cfg = {
    MONGODB_URI: process.env.MONGODB_URI || "",
    COOKMYBOTS_X_ENDPOINT: trimSlash(process.env.COOKMYBOTS_X_ENDPOINT || ""),
    COOKMYBOTS_X_KEY: process.env.COOKMYBOTS_X_KEY || "",
    COOKMYBOTS_AI_ENDPOINT: trimSlash(process.env.COOKMYBOTS_AI_ENDPOINT || ""),
    COOKMYBOTS_AI_KEY: process.env.COOKMYBOTS_AI_KEY || "",
    POLL_INTERVAL_MS: Math.max(300000, numberEnv("POLL_INTERVAL_MS", 300000)),
    AI_TIMEOUT_MS: Math.max(60000, numberEnv("AI_TIMEOUT_MS", 600000)),
    AI_MAX_RETRIES: Math.max(0, Math.min(5, numberEnv("AI_MAX_RETRIES", 2))),
    CONCURRENCY: Math.max(1, numberEnv("CONCURRENCY", 20)),
    X_DEBUG: String(process.env.X_DEBUG || "1") === "1",
    X_LOG_BODY: String(process.env.X_LOG_BODY || "0") === "1"
  };

  const missing = REQUIRED.filter((key) => !cfg[key]);
  if (missing.length) {
    console.error("[config] missing required environment variables", {
      missing,
      guidance: "Set the required values in the CookMyBots Config tab or your deployment environment."
    });
    process.exit(1);
  }

  return cfg;
}

export function logEnvSanity(cfg) {
  console.log("[config] env sanity", {
    MONGODB_URI_set: Boolean(cfg.MONGODB_URI),
    COOKMYBOTS_X_ENDPOINT_set: Boolean(cfg.COOKMYBOTS_X_ENDPOINT),
    COOKMYBOTS_X_KEY_set: Boolean(cfg.COOKMYBOTS_X_KEY),
    COOKMYBOTS_AI_ENDPOINT_set: Boolean(cfg.COOKMYBOTS_AI_ENDPOINT),
    COOKMYBOTS_AI_KEY_set: Boolean(cfg.COOKMYBOTS_AI_KEY),
    POLL_INTERVAL_MS: cfg.POLL_INTERVAL_MS,
    AI_TIMEOUT_MS: cfg.AI_TIMEOUT_MS,
    AI_MAX_RETRIES: cfg.AI_MAX_RETRIES,
    X_DEBUG: cfg.X_DEBUG
  });
}
