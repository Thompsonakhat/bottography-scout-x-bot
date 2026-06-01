import { xFetch } from "../lib/xApi.js";

function mapUsers(includes) {
  const users = new Map();
  for (const user of includes?.users || []) {
    users.set(String(user.id), user);
  }
  return users;
}

export async function collectInfluencerData(cfg, username) {
  const target = String(username || "").replace(/^@/, "").toLowerCase();
  const profileRes = await xFetch(cfg, `/2/users/by/username/${encodeURIComponent(target)}`, {
    method: "GET",
    operation: "users.byUsername",
    query: {
      "user.fields": "created_at,description,public_metrics,verified,verified_type"
    }
  });

  if (!profileRes.ok || !profileRes.json?.data?.id) {
    return {
      ok: false,
      targetUsername: target,
      error: profileRes.error || "TARGET_NOT_FOUND",
      status: profileRes.status
    };
  }

  const profile = profileRes.json.data;
  const postsRes = await xFetch(cfg, `/2/users/${encodeURIComponent(profile.id)}/tweets`, {
    method: "GET",
    operation: "users.tweets",
    query: {
      max_results: 5,
      exclude: "retweets,replies",
      "tweet.fields": "created_at,public_metrics,conversation_id,text"
    }
  });

  const posts = postsRes.ok && Array.isArray(postsRes.json?.data) ? postsRes.json.data.slice(0, 5) : [];
  const replies = [];
  const replyPosts = posts.slice(0, 3);

  for (const post of replyPosts) {
    const query = `conversation_id:${post.id} -from:${target}`;
    const replyRes = await xFetch(cfg, "/2/tweets/search/recent", {
      method: "GET",
      operation: "tweets.searchRecent.replies",
      query: {
        query,
        max_results: 10,
        "tweet.fields": "created_at,public_metrics,author_id,conversation_id,text",
        expansions: "author_id",
        "user.fields": "created_at,description,public_metrics,verified,verified_type"
      }
    });

    if (!replyRes.ok) continue;
    const users = mapUsers(replyRes.json?.includes || {});
    const rows = Array.isArray(replyRes.json?.data) ? replyRes.json.data : [];
    for (const reply of rows) {
      replies.push({
        ...reply,
        parentPostId: post.id,
        parentPostCreatedAt: post.created_at || "",
        author: users.get(String(reply.author_id)) || null
      });
    }
  }

  return {
    ok: true,
    targetUsername: target,
    profile,
    posts,
    replies,
    quality: {
      postsAvailable: posts.length,
      repliesAvailable: replies.length,
      partialReplies: replies.length === 0 && posts.length > 0
    }
  };
}
