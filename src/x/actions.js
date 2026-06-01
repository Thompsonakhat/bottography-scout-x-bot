import { safeErr } from "../lib/errors.js";
import { xFetch } from "../lib/xApi.js";

export function fitTweet(text) {
  const clean = String(text || "").replace(/\s+\n/g, "\n").trim();
  if (clean.length <= 275) return clean;
  return `${clean.slice(0, 271).trim()}…`;
}

export async function replyToTweet(cfg, tweetId, text) {
  const finalText = fitTweet(text);
  console.log("[x] reply post start", {
    replyToId: String(tweetId || ""),
    chars: finalText.length
  });

  try {
    const result = await xFetch(cfg, "/2/tweets", {
      method: "POST",
      operation: "tweets.create.reply",
      body: {
        text: finalText,
        reply: { in_reply_to_tweet_id: String(tweetId) }
      }
    });

    if (!result.ok) {
      console.warn("[x] reply post failure", {
        replyToId: String(tweetId || ""),
        status: result.status,
        error: result.error
      });
      return result;
    }

    console.log("[x] reply post success", {
      replyToId: String(tweetId || ""),
      responseId: result.json?.data?.id || null
    });
    return result;
  } catch (err) {
    console.error("[x] reply post exception", {
      replyToId: String(tweetId || ""),
      error: safeErr(err)
    });
    throw err;
  }
}
