const { Client } = require("@opensearch-project/opensearch");

require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");

  try {
    const client = new Client({ node: process.env.OPENSEARCH_URL });

    // The OpenSearch client wraps every response in {body, statusCode,
    // headers} - unlike the Elasticsearch 8.x client this replaced, which
    // returned the body directly.
    const { body: info } = await client.info();

    console.log("✅ OpenSearch connection successful");

    if (debug) {
      console.log(`  Cluster name: ${info.cluster_name}`);
      console.log(`  Version: ${info.version.number}`);
    }
  } catch (error) {
    console.error("❌ OpenSearch connection failed:", error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
