const { MongoClient } = require("mongodb");

require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");
  const client = new MongoClient(process.env.MONGODB_URL);

  try {
    await client.connect();

    await client.db().admin().ping();

    console.log("✅ MongoDB connection successful");

    if (debug) {
      const admin = client.db().admin();
      const serverInfo = await admin.serverInfo();
      console.log(`  Version: ${serverInfo.version}`);
    }
  } catch (error) {
    console.error("❌ MongoDB connection failed:", error.message);
    process.exit(1);
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
