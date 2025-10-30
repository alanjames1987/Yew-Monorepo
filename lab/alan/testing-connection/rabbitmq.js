const amqp = require("amqplib");

require("dotenv").config();

async function main() {
  const debug = process.argv.includes("--debug");

  try {
    const connection = await amqp.connect(process.env.RABBITMQ_URL);

    const channel = await connection.createChannel();

    console.log("✅ RabbitMQ connection successful");

    if (debug) {
      console.log(
        `  Connection: ${connection.connection.stream.remoteAddress}:${connection.connection.stream.remotePort}`,
      );
    }

    await channel.close();
    await connection.close();
  } catch (error) {
    console.error("❌ RabbitMQ connection failed:", error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
