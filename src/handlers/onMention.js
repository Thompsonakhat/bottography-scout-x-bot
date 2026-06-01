import { claimMention, completeMention, failMention, getCachedAnalysis, saveAnalysisCache } from "../lib/db.js";
import { safeErr } from "../lib/errors.js";
import { analyzeSignals } from "../services/analyzer.js";
import { collectInfluencerData } from "../services/collector.js";
import { parseMentionText } from "../services/parser.js";
import { generateReport } from "../services/report.js";
import { replyToTweet } from "../x/actions.js";

const inFlightByUser = new Set();
let globalInFlight = 0;
const CACHE_MS = 30 * 60 * 1000;

function instruction() {
  return "Mention me with a crypto influencer handle and I’ll run a Bottography check.";
}

export async function handleMention({ cfg, db, tweet, botUser, author }) {
  const mentionId = String(tweet?.id || "");
  const authorId = String(tweet?.author_id || "unknown");
  const authorUsername = String(author?.username || "");

  if (!mentionId) return;

  const claimed = await claimMention(db, {
    id: mentionId,
    authorId,
    authorUsername,
    text: tweet?.text || ""
  });

  if (!claimed) {
    console.log("[mention] skipped duplicate", { mentionId });
    return;
  }

  const parsed = parseMentionText(tweet?.text || "", {
    botUsername: botUser?.username || "",
    authorUsername
  });

  try {
    if (parsed.command === "help" || !parsed.targetUsername) {
      const response = await replyToTweet(cfg, mentionId, instruction());
      await completeMention(db, mentionId, {
        status: "completed",
        outcome: "instruction",
        replyId: response.json?.data?.id || ""
      });
      return;
    }

    if (parsed.candidateCount > 1) {
      const response = await replyToTweet(cfg, mentionId, "Send one influencer handle at a time and I’ll run a Bottography check.");
      await completeMention(db, mentionId, {
        status: "completed",
        outcome: "too_many_targets",
        replyId: response.json?.data?.id || ""
      });
      return;
    }

    const lockKey = authorId || mentionId;
    if (inFlightByUser.has(lockKey)) {
      const response = await replyToTweet(cfg, mentionId, "I’m working on your last request. Send the next Bottography check after it finishes.");
      await completeMention(db, mentionId, {
        status: "completed",
        outcome: "user_backpressure",
        targetUsername: parsed.targetUsername,
        replyId: response.json?.data?.id || ""
      });
      return;
    }

    const globalCap = Math.min(2, Math.max(1, Number(cfg.CONCURRENCY || 20)));
    if (globalInFlight >= globalCap) {
      const response = await replyToTweet(cfg, mentionId, "Bottography queue is full for a moment. Try again shortly.");
      await completeMention(db, mentionId, {
        status: "completed",
        outcome: "global_backpressure",
        targetUsername: parsed.targetUsername,
        replyId: response.json?.data?.id || ""
      });
      return;
    }

    inFlightByUser.add(lockKey);
    globalInFlight += 1;

    try {
      const cached = await getCachedAnalysis(db, parsed.targetUsername, CACHE_MS);
      if (cached?.reportText) {
        console.log("[mention] cache hit", { mentionId, targetUsername: parsed.targetUsername });
        const response = await replyToTweet(cfg, mentionId, cached.reportText);
        await completeMention(db, mentionId, {
          status: "completed",
          outcome: "cached_report",
          targetUsername: parsed.targetUsername,
          replyId: response.json?.data?.id || ""
        });
        return;
      }

      console.log("[mention] analysis start", {
        mentionId,
        targetUsername: parsed.targetUsername
      });

      const collected = await collectInfluencerData(cfg, parsed.targetUsername);
      if (!collected.ok) {
        const response = await replyToTweet(cfg, mentionId, `I couldn’t access enough public X data for @${parsed.targetUsername} to run a fair Bottography check.`);
        await completeMention(db, mentionId, {
          status: "completed",
          outcome: "target_unavailable",
          targetUsername: parsed.targetUsername,
          replyId: response.json?.data?.id || ""
        });
        return;
      }

      const analysis = analyzeSignals(collected);
      const reportText = await generateReport(cfg, parsed.targetUsername, analysis);
      await saveAnalysisCache(db, parsed.targetUsername, {
        reportText,
        analysis,
        sourceMentionId: mentionId
      });

      const response = await replyToTweet(cfg, mentionId, reportText);
      await completeMention(db, mentionId, {
        status: "completed",
        outcome: "analyzed",
        targetUsername: parsed.targetUsername,
        replyId: response.json?.data?.id || "",
        score: analysis.score
      });

      console.log("[mention] analysis complete", {
        mentionId,
        targetUsername: parsed.targetUsername,
        score: analysis.score
      });
    } finally {
      inFlightByUser.delete(lockKey);
      globalInFlight = Math.max(0, globalInFlight - 1);
    }
  } catch (err) {
    console.error("[mention] handler failure", {
      mentionId,
      targetUsername: parsed.targetUsername || null,
      error: safeErr(err)
    });
    await failMention(db, mentionId, err);
  }
}
