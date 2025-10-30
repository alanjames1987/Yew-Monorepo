const { Client } = require("pg");

require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");
  const client = new Client({
    connectionString: process.env.POSTGRES_URL,
  });

  try {
    await client.connect();

    const result = await client.query("SELECT version(), NOW()");

    console.log("✅ PostgreSQL connection successful");

    if (debug) {
      console.log(
        `  Version: ${result.rows[0].version.split(" ")[0]} ${
          result.rows[0].version.split(" ")[1]
        }`,
      );
      console.log(`  Server time: ${result.rows[0].now}`);
    }
  } catch (error) {
    console.error("❌ PostgreSQL connection failed:", error.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
