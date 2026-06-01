import { aiChat } from "../lib/ai.js";
import { safeErr } from "../lib/errors.js";
import { fitTweet } from "../x/actions.js";

function stripMarkdown(text) {
  return String(text || "")
    .replace(/[*_`#>]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function fallbackReport(targetUsername, analysis) {
  const flags = analysis.redFlags.slice(0, 2).join(", ");
  return fitTweet([
    `Engagement Quality: ${analysis.band}.`,
    `Suspicious Reply Patterns: ${flags}.`,
    `Community Authenticity Score: ${analysis.score}/100.`,
    `Red Flags: ${flags}.`,
    `Final Verdict: Signals are based on public samples for @${targetUsername}; ${analysis.score < 45 ? "high caution" : "mixed but not conclusive"}.`
  ].join("\n"));
}

export async function generateReport(cfg, targetUsername, analysis) {
  const prompt = [
    "Write a concise Bottography-style suspicious engagement report for X.",
    "Tone: bold, sharp, professional, audit-like, but not defamatory.",
    "Avoid unsupported certainty. Use signal-based language only.",
    "Keep under 275 characters if possible.",
    "Use exactly these section names: Engagement Quality, Suspicious Reply Patterns, Community Authenticity Score, Red Flags, Final Verdict.",
    "No markdown, no bullets, no emojis.",
    "Target: @" + targetUsername,
    "Deterministic analysis JSON:",
    JSON.stringify(analysis).slice(0, 5000)
  ].join("\n");

  try {
    const report = await aiChat(cfg, [
      {
        role: "system",
        content: "You produce compact public X reports. Keep every claim tied to the provided data."
      },
      { role: "user", content: prompt }
    ], {
      feature: "bottography_report",
      meta: { targetUsername }
    });

    const cleaned = stripMarkdown(report);
    if (!cleaned) return fallbackReport(targetUsername, analysis);
    return fitTweet(cleaned);
  } catch (err) {
    console.warn("[report] ai report failed, using fallback", {
      targetUsername,
      error: safeErr(err)
    });
    return fallbackReport(targetUsername, analysis);
  }
}
