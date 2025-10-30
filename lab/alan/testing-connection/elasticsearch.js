const { Client } = require("@elastic/elasticsearch");

require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");

  try {
    const client = new Client({ node: process.env.ELASTICSEARCH_URL });

    const info = await client.info();

    console.log("✅ Elasticsearch connection successful");

    if (debug) {
      console.log(`  Cluster name: ${info.cluster_name}`);
      console.log(`  Version: ${info.version.number}`);
    }
  } catch (error) {
    console.error("❌ Elasticsearch connection failed:", error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
