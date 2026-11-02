const { Client } = require("pg");
const { Client: OpenSearchClient } = require("@opensearch-project/opensearch");
const redis = require("redis");

require("dotenv").config();

async function resetPostgres(debug) {
  const client = new Client({ connectionString: process.env.POSTGRES_URL });

  try {
    await client.connect();

    const { rows } = await client.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    const targets = rows.map((row) => row.tablename);

    if (debug) {
      console.log(`  Found ${targets.length} tables, dropping all of them`);
    }

    // Sequential, not parallel - DROP ... CASCADE on one table can also
    // drop a dependent table that's still waiting its turn in this list.
    // A later attempt to drop that already-cascaded table would otherwise
    // fail with "does not exist" (42P01), which is expected here, not an
    // error - swallow that one specific case and keep going.
    let droppedCount = 0;
    for (const table of targets) {
      try {
        await client.query(`DROP TABLE IF EXISTS "${table}" CASCADE;`);
        droppedCount++;
        if (debug) {
          console.log(`  Dropped "${table}"`);
        }
      } catch (error) {
        if (error.code !== "42P01") {
          throw error;
        }
      }
    }

    // Tables aren't the whole schema - custom types (enums, in this
    // codebase) live independently of any table and DROP TABLE never
    // touches them, even CASCADE. Left behind, a later CREATE TYPE with
    // the same name collides exactly like a leftover table would - found
    // by hitting this for real against yew-dev/yew-prod (2026-10-30).
    const { rows: typeRows } = await client.query(
      `SELECT t.typname FROM pg_type t
       JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE n.nspname = 'public' AND t.typtype IN ('e', 'c', 'd')`,
    );
    const typeTargets = typeRows.map((row) => row.typname);

    if (debug) {
      console.log(`  Found ${typeTargets.length} custom types, dropping all of them`);
    }

    for (const typeName of typeTargets) {
      try {
        await client.query(`DROP TYPE IF EXISTS "${typeName}" CASCADE;`);
        if (debug) {
          console.log(`  Dropped type "${typeName}"`);
        }
      } catch (error) {
        if (error.code !== "42704") {
          throw error;
        }
      }
    }

    console.log(
      `✅ PostgreSQL reset to empty (${droppedCount} tables, ${typeTargets.length} types dropped)`,
    );
  } finally {
    await client.end();
  }
}

async function resetOpenSearch(debug) {
  const client = new OpenSearchClient({ node: process.env.OPENSEARCH_URL });

  // cat.indices with no pattern already excludes OpenSearch's own
  // hidden/system indices (.kibana, .security, etc.) by default - those
  // are cluster infrastructure, not application data, on any tenant of
  // this shared instance, so there's nothing to filter by hand here.
  // Everything else returned is a real index and gets dropped entirely -
  // no name-based scoping to "Yew's" indices specifically, since whatever
  // OPENSEARCH_URL points at is trusted to be the right target, same
  // as POSTGRES_URL already is. The OpenSearch client wraps every
  // response in {body, statusCode, headers} - unlike the Elasticsearch
  // 8.x client this replaced, which returned the body directly.
  const { body: catResult } = await client.cat.indices({ format: "json" });
  const targets = catResult.map((entry) => entry.index);

  if (debug) {
    console.log(`  Found ${targets.length} indices, deleting all of them`);
  }

  await Promise.all(
    targets.map((index) => client.indices.delete({ index })),
  );

  console.log(`✅ OpenSearch reset to empty (${targets.length} indices deleted)`);
}

async function resetRedis(debug) {
  // REDIS_URL carries the target DB index in its path (e.g.
  // redis://host:6379/0) - dev and prod share one Redis container,
  // separated only by DB index, so FLUSHDB (this DB only) is used
  // deliberately instead of FLUSHALL (every DB on the container).
  const client = redis.createClient({ url: process.env.REDIS_URL });

  try {
    await client.connect();

    if (debug) {
      const dbIndex = new URL(process.env.REDIS_URL).pathname.replace("/", "") || "0";
      console.log(`  Flushing Redis DB ${dbIndex} only`);
    }

    await client.flushDb();

    console.log("✅ Redis data deleted");
  } finally {
    await client.quit();
  }
}

async function main() {
  const debug = process.argv.includes("--debug");
  let failed = false;

  for (const [name, reset] of [
    ["PostgreSQL", resetPostgres],
    ["OpenSearch", resetOpenSearch],
    ["Redis", resetRedis],
  ]) {
    try {
      await reset(debug);
    } catch (error) {
      console.error(`❌ ${name} reset failed:`, error.message);
      failed = true;
    }
  }

  if (failed) {
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main, resetPostgres, resetOpenSearch, resetRedis };
