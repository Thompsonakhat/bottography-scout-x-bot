import "dotenv/config";

function bootErr(err) {
  return err?.response?.data?.error?.message || err?.response?.data?.message || err?.message || String(err);
}

process.on("unhandledRejection", (err) => {
  console.error("[fatal] unhandledRejection", { error: bootErr(err) });
  process.exit(1);
});

process.on("uncaughtException", (err) => {
  console.error("[fatal] uncaughtException", { error: bootErr(err) });
  process.exit(1);
});

async function boot() {
  try {
    console.log("[boot] Bottography Scout starting");

    const { loadConfig, logEnvSanity } = await import("./lib/config.js");
    const { connectDb, closeDb } = await import("./lib/db.js");
    const { xFetch } = await import("./lib/xApi.js");
    const { startMentionsPoller } = await import("./pollers/mentions.js");
    const { handleMention } = await import("./handlers/onMention.js");

    const cfg = loadConfig();
    logEnvSanity(cfg);

    const db = await connectDb(cfg);

    console.log("[boot] x health check start");
    const me = await xFetch(cfg, "/2/users/me", {
      method: "GET",
      operation: "users.me"
    });

    if (!me.ok) {
      console.error("[boot] X health check failed. Connect X in CookMyBots and verify COOKMYBOTS_X_* env vars.", {
        status: me.status,
        error: me.error
      });
      process.exit(1);
    }

    const botUser = me.json?.data || null;
    if (!botUser?.id) {
      console.error("[boot] X health check returned no user id.");
      process.exit(1);
    }

    console.log("[boot] x connected", {
      botIdSet: Boolean(botUser.id),
      botUsernameSet: Boolean(botUser.username)
    });

    const shutdown = async (signal) => {
      console.log("[boot] shutdown requested", { signal });
      await closeDb();
      process.exit(0);
    };

    process.once("SIGINT", () => void shutdown("SIGINT"));
    process.once("SIGTERM", () => void shutdown("SIGTERM"));

    void startMentionsPoller({
      cfg,
      db,
      botUser,
      onMention: handleMention
    });

    console.log("[boot] polling started", {
      stream: "mentions",
      intervalMs: cfg.POLL_INTERVAL_MS
    });
  } catch (err) {
    console.error("[boot] failed", {
      error: bootErr(err),
      hint: "Check package install, env vars, MongoDB access, and relative imports."
    });
    process.exit(1);
  }
}

void boot();
