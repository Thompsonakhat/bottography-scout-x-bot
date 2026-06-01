const GENERIC_PHRASES = [
  "gm",
  "gn",
  "lfg",
  "wagmi",
  "bullish",
  "send it",
  "to the moon",
  "moon",
  "based",
  "100x",
  "gem",
  "ape in",
  "diamond hands",
  "sir",
  "lets go",
  "let's go"
];

function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "")
    .replace(/@[a-z0-9_]{1,15}/gi, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function minutesBetween(a, b) {
  const left = Date.parse(a || "");
  const right = Date.parse(b || "");
  if (!Number.isFinite(left) || !Number.isFinite(right)) return null;
  return Math.abs(left - right) / 60000;
}

function pct(count, total) {
  if (!total) return 0;
  return Math.round((count / total) * 100);
}

function scoreBand(score) {
  if (score >= 80) return "Strong organic signals";
  if (score >= 65) return "Mostly healthy with minor noise";
  if (score >= 45) return "Mixed quality; caution warranted";
  if (score >= 25) return "Suspicious engagement patterns";
  return "High bot-noise risk";
}

export function analyzeSignals(data) {
  const posts = Array.isArray(data.posts) ? data.posts : [];
  const replies = Array.isArray(data.replies) ? data.replies : [];
  const normalized = replies.map((reply) => normalizeText(reply.text));
  const counts = new Map();
  for (const text of normalized) {
    if (!text) continue;
    counts.set(text, (counts.get(text) || 0) + 1);
  }

  const duplicateReplies = normalized.filter((text) => text && counts.get(text) > 1).length;
  const genericReplies = normalized.filter((text) => GENERIC_PHRASES.some((phrase) => text === phrase || text.includes(phrase))).length;
  const lowContextReplies = normalized.filter((text) => text.length > 0 && text.length < 22).length;
  const emojiSpamReplies = replies.filter((reply) => /[🚀🌕💎🔥]+/u.test(String(reply.text || ""))).length;
  const fastReplies = replies.filter((reply) => {
    const mins = minutesBetween(reply.created_at, reply.parentPostCreatedAt);
    return mins !== null && mins <= 10;
  }).length;
  const thinAccounts = replies.filter((reply) => {
    const metrics = reply.author?.public_metrics || {};
    const followers = Number(metrics.followers_count || 0);
    const following = Number(metrics.following_count || 0);
    const desc = String(reply.author?.description || "").trim();
    return followers < 50 || following > Math.max(500, followers * 10) || desc.length < 8;
  }).length;

  const totalLikes = posts.reduce((sum, post) => sum + Number(post.public_metrics?.like_count || 0), 0);
  const totalRepliesMetric = posts.reduce((sum, post) => sum + Number(post.public_metrics?.reply_count || 0), 0);
  const substanceMismatch = totalLikes >= 500 && replies.length > 0 && pct(lowContextReplies + genericReplies, replies.length) >= 55;

  let score = 85;
  score -= Math.min(25, pct(genericReplies, replies.length) / 2);
  score -= Math.min(20, pct(duplicateReplies, replies.length) / 2);
  score -= Math.min(18, pct(lowContextReplies, replies.length) / 3);
  score -= Math.min(12, pct(emojiSpamReplies, replies.length) / 4);
  score -= Math.min(15, pct(thinAccounts, replies.length) / 3);
  score -= Math.min(10, pct(fastReplies, replies.length) / 5);
  if (substanceMismatch) score -= 10;
  if (replies.length < 8) score -= 8;
  score = Math.max(0, Math.min(100, Math.round(score)));

  const redFlags = [];
  if (pct(genericReplies, replies.length) >= 25) redFlags.push("generic hype replies");
  if (pct(duplicateReplies, replies.length) >= 15) redFlags.push("repeated comment language");
  if (pct(lowContextReplies, replies.length) >= 35) redFlags.push("low-context engagement");
  if (pct(thinAccounts, replies.length) >= 30) redFlags.push("thin or suspiciously similar reply accounts");
  if (pct(fastReplies, replies.length) >= 40) redFlags.push("tight reply timing clusters");
  if (substanceMismatch) redFlags.push("engagement-to-substance mismatch");
  if (!redFlags.length) redFlags.push("no dominant manipulation signal in the available sample");

  return {
    targetUsername: data.targetUsername,
    score,
    band: scoreBand(score),
    confidence: replies.length >= 20 ? "medium" : replies.length >= 8 ? "low-medium" : "low",
    stats: {
      postsAnalyzed: posts.length,
      repliesAnalyzed: replies.length,
      genericReplyPct: pct(genericReplies, replies.length),
      duplicateReplyPct: pct(duplicateReplies, replies.length),
      lowContextPct: pct(lowContextReplies, replies.length),
      emojiSpamPct: pct(emojiSpamReplies, replies.length),
      thinAccountPct: pct(thinAccounts, replies.length),
      fastReplyPct: pct(fastReplies, replies.length),
      totalLikes,
      totalRepliesMetric
    },
    redFlags,
    limitations: replies.length < 8 ? "Small public reply sample; treat as directional." : "Based on bounded recent public samples."
  };
}
