import { BoundedIdCache } from "../lib/boundedCache.js";
import { getPollCursor, setPollCursor } from "../lib/db.js";
import { safeErr } from "../lib/errors.js";
import { xFetch } from "../lib/xApi.js";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clampBackoff(ms) {
  return Math.max(60000, Math.min(ms, 15 * 60 * 1000));
}

function computeBackoffMs(result, previous) {
  if (result?.status === 429) {
    const retryAfter = Number(result.headers?.retryAfter || result.headers?.["retry-after"] || 0);
    if (Number.isFinite(retryAfter) && retryAfter > 0) return clampBackoff(retryAfter * 1000);

    const reset = Number(result.headers?.rateLimitReset || result.headers?.["x-rate-limit-reset"] || 0);
    if (Number.isFinite(reset) && reset > 0) {
      const wait = reset * 1000 - Date.now() + 2000;
      return clampBackoff(wait);
    }

    return clampBackoff(previous ? previous * 2 : 60000);
  }

  if (result?.status === 402 || result?.error === "X_GATEWAY_DAILY_LIMITED" || result?.error === "X_GATEWAY_RATE_LIMITED") {
    return clampBackoff(10 * 60 * 1000);
  }

  return clampBackoff(previous ? previous * 2 : 60000);
}

function authorFor(tweet, includes) {
  const users = Array.isArray(includes?.users) ? includes.users : [];
  return users.find((user) => String(user.id) === String(tweet?.author_id)) || null;
}

function logMemoryIfDue(state) {
  const now = Date.now();
  if (now - state.lastMemLogAt < 60000) return;
  state.lastMemLogAt = now;
  const m = process.memoryUsage();
  console.log("[mem]", {
    rssMB: Math.round(m.rss / 1e6),
    heapUsedMB: Math.round(m.heapUsed / 1e6)
  });
}

export async function startMentionsPoller({ cfg, db, botUser, onMention }) {
  const stream = "mentions";
  const processedCache = new BoundedIdCache(5000);
  const state = { lastMemLogAt: 0 };
  let cursor = await getPollCursor(db, stream);
  let backoffMs = 0;

  console.log("[poll] mentions loop start", {
    botIdSet: Boolean(botUser?.id),
    cursorSet: Boolean(cursor),
    intervalMs: cfg.POLL_INTERVAL_MS,
    nonOverlap: true
  });

  await sleep(2000 + Math.floor(Math.random() * 3000));

  while (true) {
    const started = Date.now();
    logMemoryIfDue(state);

    if (backoffMs > 0) {
      console.log("[poll] mentions backoff", { backoffMs });
      await sleep(backoffMs);
    }

    try {
      console.log("[poll] mentions cycle start", { cursorSet: Boolean(cursor) });
      const result = await xFetch(cfg, `/2/users/${encodeURIComponent(botUser.id)}/mentions`, {
        method: "GET",
        operation: "users.mentions",
        query: {
          max_results: 10,
          since_id: cursor || undefined,
          "tweet.fields": "id,text,author_id,created_at,conversation_id,entities",
          expansions: "author_id",
          "user.fields": "username"
        }
      });

      if (!result.ok) {
        console.warn("[poll] mentions request failed", {
          status: result.status,
          error: result.error,
          headers: result.headers,
          bodySnippet: String(result.text || "").slice(0, 300)
        });
        backoffMs = computeBackoffMs(result, backoffMs);
        console.log("[poll] mentions cycle end", { ms: Date.now() - started, failed: true });
        await sleep(cfg.POLL_INTERVAL_MS);
        continue;
      }

      const rows = Array.isArray(result.json?.data) ? result.json.data : [];
      if (!rows.length) {
        console.log("[poll] mentions no new items");
        backoffMs = 0;
        console.log("[poll] mentions cycle end", { ms: Date.now() - started, count: 0 });
        await sleep(cfg.POLL_INTERVAL_MS);
        continue;
      }

      const newest = rows[0]?.id ? String(rows[0].id) : "";
      if (!cursor) {
        if (newest) {
          cursor = newest;
          await setPollCursor(db, stream, cursor);
          console.log("[poll] mentions first sync complete; backlog skipped", { cursor });
        }
        backoffMs = 0;
        console.log("[poll] mentions cycle end", { ms: Date.now() - started, skippedBacklog: true });
        await sleep(cfg.POLL_INTERVAL_MS);
        continue;
      }

      const items = rows.slice().reverse();
      for (const tweet of items) {
        if (!tweet?.id) continue;
        if (processedCache.has(tweet.id)) {
          console.log("[poll] mentions skipped in-memory duplicate", { mentionId: tweet.id });
          continue;
        }
        processedCache.add(tweet.id);
        await onMention({
          cfg,
          db,
          tweet,
          botUser,
          author: authorFor(tweet, result.json?.includes || {})
        });
      }

      if (newest) {
        cursor = newest;
        await setPollCursor(db, stream, cursor);
        console.log("[poll] mentions cursor updated", { cursor });
      }

      backoffMs = 0;
      console.log("[poll] mentions cycle end", {
        ms: Date.now() - started,
        count: items.length
      });
    } catch (err) {
      console.error("[poll] mentions cycle failure", { error: safeErr(err) });
      backoffMs = clampBackoff(backoffMs ? backoffMs * 2 : 60000);
      console.log("[poll] mentions cycle end", { ms: Date.now() - started, failed: true });
    }

    await sleep(cfg.POLL_INTERVAL_MS);
  }
}
