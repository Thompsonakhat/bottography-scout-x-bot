import { MongoClient } from "mongodb";
import { safeErr } from "./errors.js";

let client = null;
let db = null;

export async function connectDb(cfg) {
  if (db) return db;

  try {
    console.log("[db] connect start", { MONGODB_URI_set: Boolean(cfg.MONGODB_URI) });
    client = new MongoClient(cfg.MONGODB_URI, {
      maxPoolSize: 5,
      ignoreUndefined: true
    });
    await client.connect();
    db = client.db();
    await ensureIndexes(db);
    console.log("[db] connect success");
    return db;
  } catch (err) {
    console.error("[db] connect failure", { error: safeErr(err) });
    throw err;
  }
}

export async function closeDb() {
  if (!client) return;
  await client.close();
  client = null;
  db = null;
}

async function ensureIndexes(database) {
  try {
    await database.collection("pollState").createIndex({ stream: 1 }, { unique: true });
    await database.collection("processedMentions").createIndex({ targetUsername: 1, updatedAt: -1 });
    await database.collection("processedMentions").createIndex({ status: 1, updatedAt: -1 });
    await database.collection("analysisCache").createIndex({ targetUsername: 1 }, { unique: true });
    await database.collection("analysisCache").createIndex({ updatedAt: -1 });
    console.log("[db] indexes ensured");
  } catch (err) {
    console.error("[db] critical write failure", {
      collection: "indexes",
      operation: "ensureIndexes",
      error: safeErr(err)
    });
    throw err;
  }
}

export async function getPollCursor(database, stream) {
  try {
    const row = await database.collection("pollState").findOne({ stream: String(stream) });
    return row?.cursor || "";
  } catch (err) {
    console.error("[db] critical read failure", {
      collection: "pollState",
      operation: "findOne",
      error: safeErr(err)
    });
    throw err;
  }
}

export async function setPollCursor(database, stream, cursor) {
  try {
    await database.collection("pollState").updateOne(
      { stream: String(stream) },
      {
        $setOnInsert: { createdAt: new Date() },
        $set: {
          stream: String(stream),
          cursor: String(cursor || ""),
          updatedAt: new Date()
        }
      },
      { upsert: true }
    );
  } catch (err) {
    console.error("[db] critical write failure", {
      collection: "pollState",
      operation: "updateOne",
      error: safeErr(err)
    });
    throw err;
  }
}

export async function claimMention(database, mention) {
  try {
    await database.collection("processedMentions").insertOne({
      _id: String(mention.id),
      mentionId: String(mention.id),
      authorId: String(mention.authorId || ""),
      authorUsername: String(mention.authorUsername || ""),
      text: String(mention.text || "").slice(0, 1000),
      status: "processing",
      attempts: 1,
      updatedAt: new Date()
    });
    return true;
  } catch (err) {
    if (err?.code === 11000) return false;
    console.error("[db] critical write failure", {
      collection: "processedMentions",
      operation: "insertOne",
      error: safeErr(err)
    });
    throw err;
  }
}

export async function completeMention(database, mentionId, update = {}) {
  const mutable = { ...update };
  delete mutable._id;
  delete mutable.createdAt;

  try {
    await database.collection("processedMentions").updateOne(
      { _id: String(mentionId) },
      {
        $set: {
          ...mutable,
          status: mutable.status || "completed",
          completedAt: new Date(),
          updatedAt: new Date()
        }
      }
    );
  } catch (err) {
    console.error("[db] critical write failure", {
      collection: "processedMentions",
      operation: "updateOne",
      error: safeErr(err)
    });
    throw err;
  }
}

export async function failMention(database, mentionId, err) {
  try {
    await database.collection("processedMentions").updateOne(
      { _id: String(mentionId) },
      {
        $set: {
          status: "failed",
          lastError: safeErr(err).slice(0, 500),
          updatedAt: new Date()
        },
        $inc: { attempts: 1 }
      }
    );
  } catch (dbErr) {
    console.error("[db] critical write failure", {
      collection: "processedMentions",
      operation: "failMention.updateOne",
      error: safeErr(dbErr)
    });
  }
}

export async function getCachedAnalysis(database, targetUsername, freshnessMs) {
  try {
    const minDate = new Date(Date.now() - freshnessMs);
    return await database.collection("analysisCache").findOne({
      targetUsername: String(targetUsername || "").toLowerCase(),
      updatedAt: { $gte: minDate }
    });
  } catch (err) {
    console.error("[db] critical read failure", {
      collection: "analysisCache",
      operation: "findOne",
      error: safeErr(err)
    });
    return null;
  }
}

export async function saveAnalysisCache(database, targetUsername, result) {
  const mutable = { ...result };
  delete mutable._id;
  delete mutable.createdAt;

  try {
    await database.collection("analysisCache").updateOne(
      { targetUsername: String(targetUsername || "").toLowerCase() },
      {
        $setOnInsert: { },
        $set: {
          ...mutable,
          targetUsername: String(targetUsername || "").toLowerCase(),
          updatedAt: new Date()
        }
      },
      { upsert: true }
    );
  } catch (err) {
    console.error("[db] critical write failure", {
      collection: "analysisCache",
      operation: "updateOne",
      error: safeErr(err)
    });
  }
}
