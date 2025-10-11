const redis = require('redis');
require('dotenv').config();

async function main() {
    const debug = process.argv.includes('--debug');
    const client = redis.createClient({
        url: process.env.REDIS_URL
    });

    try {
        await client.connect();

        await client.ping();

        console.log('✓ Redis connection successful');

        if (debug) {
            const info = await client.info('server');
            const version = info.match(/redis_version:([^\r\n]+)/)?.[1];
            console.log(`  Version: ${version}`);
        }
    } catch (error) {
        console.error('❌ Redis connection failed:', error.message);
        process.exit(1);
    } finally {
        await client.quit();
    }
}

main();