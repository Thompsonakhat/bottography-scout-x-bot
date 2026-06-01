const HANDLE_RE = /@([A-Za-z0-9_]{1,15})/g;
const URL_RE = /(?:https?:\/\/)?(?:www\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})(?:\b|\/)/gi;

function norm(value) {
  return String(value || "").replace(/^@/, "").trim().toLowerCase();
}

export function parseMentionText(text, { botUsername = "", authorUsername = "" } = {}) {
  const raw = String(text || "");
  const ignored = new Set([norm(botUsername), norm(authorUsername), "i", "me"]);
  const candidates = [];

  for (const match of raw.matchAll(URL_RE)) {
    const handle = norm(match[1]);
    if (handle && !ignored.has(handle)) candidates.push(handle);
  }

  for (const match of raw.matchAll(HANDLE_RE)) {
    const handle = norm(match[1]);
    if (handle && !ignored.has(handle)) candidates.push(handle);
  }

  const unique = [...new Set(candidates)].filter(Boolean);
  const wantsHelp = /\b(help|how\s+to|usage)\b/i.test(raw);
  const command = (raw.match(/\b(audit|check|scan|score|help)\b/i)?.[1] || "audit").toLowerCase();

  return {
    command: wantsHelp ? "help" : command,
    targetUsername: unique[0] || "",
    candidateCount: unique.length,
    candidates: unique
  };
}
