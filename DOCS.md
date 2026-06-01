# Bottography Scout

## What it does
Bottography Scout is an X-only bot that monitors mentions and replies with a concise crypto influencer engagement audit. A user mentions the bot with one influencer handle, and the bot checks recent public profile, post, metric, and reply samples through the CookMyBots X Proxy.

The report uses deterministic signals plus CookMyBots AI summarization. It avoids unsupported certainty and frames results as public engagement signals.

## Public mention commands
These are used inside X mentions, not slash commands.

### audit
Usage: @YourBot audit @InfluencerHandle

Runs a Bottography-style engagement analysis.

### check
Usage: @YourBot check @InfluencerHandle

Alias for audit.

### scan
Usage: @YourBot scan @InfluencerHandle

Alias for audit.

### score
Usage: @YourBot score @InfluencerHandle

Returns a fresh or recently cached authenticity score and report.

### help
Usage: @YourBot help

Replies with a short instruction for requesting an audit.

## Report sections
Every audit report uses these sections:

1) Engagement Quality
2) Suspicious Reply Patterns
3) Community Authenticity Score
4) Red Flags
5) Final Verdict

## Environment variables
Required:

1) MONGODB_URI
MongoDB connection string for polling state, processed mentions, and analysis cache.

2) COOKMYBOTS_X_ENDPOINT
Base endpoint for the CookMyBots X Proxy.

3) COOKMYBOTS_X_KEY
Secret key for the CookMyBots X Proxy.

4) COOKMYBOTS_AI_ENDPOINT
Base endpoint for the CookMyBots AI Gateway, for example https://api.cookmybots.com/api/ai.

5) COOKMYBOTS_AI_KEY
Secret key for the CookMyBots AI Gateway.

Optional with safe defaults:

1) POLL_INTERVAL_MS
Mention polling interval. Defaults to 300000 and is clamped to at least 300000.

2) AI_TIMEOUT_MS
AI request timeout. Defaults to 600000.

3) AI_MAX_RETRIES
AI retry count. Defaults to 2.

4) CONCURRENCY
Raw concurrency setting. The bot caps AI jobs conservatively to protect memory.

5) X_DEBUG
Set to 1 for safe X proxy diagnostics.

6) X_LOG_BODY
Set to 1 to log small failed-response snippets only. Never logs secrets.

## Database collections
1) pollState
Stores mention polling cursor.

2) processedMentions
Stores processed mention IDs and lifecycle status to prevent duplicate replies.

3) analysisCache
Stores recent target analysis metadata and generated reports for bounded reuse.

The bot never overwrites createdAt during updates or upserts.

## Setup
1) Install dependencies with npm install.
2) Copy .env.sample values into your environment.
3) Connect X in CookMyBots.
4) Run npm run dev locally or npm start in production.

## Deployment
Use one Node.js service on Render or a similar host.

Build command: npm run build
Start command: npm start

Do not run a second worker or queue process.

## Troubleshooting
If the bot exits on boot, check that all required env vars are set. Startup logs only print boolean presence checks.

If mentions are not processed, confirm the connected X account is the bot account and watch logs for poll cycle starts, cursor updates, rate limits, and X proxy failures.

If reports fail, check AI gateway logs for start, success, or failure entries. The bot replies with a short fallback when possible.
