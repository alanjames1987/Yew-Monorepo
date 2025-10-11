# Connection Testing

This project contains scripts for testing the connection to remotely running services.

The scripts include:
Connecting to Elasticsearch, MongoDB, Postgres, RabbitMQ, and Redis.

## Setup

1. Copy `.env.example` to `.env` in the root of the project:

```bash
cp .env.example .env
```

2. Update the `.env` file with your connection URLs:

- `ELASTICSEARCH_URL`: The URL of the Elasticsearch instance to connect to.
- `MONGODB_URL`: The URL of the MongoDB instance to connect to.
- `POSTGRES_URL`: The URL of the Postgres instance to connect to.
- `RABBITMQ_URL`: The URL of the RabbitMQ instance to connect to.
- `REDIS_URL`: The URL of the Redis instance to connect to.

3. Install dependencies:

```bash
npm install
```

# Usage

To run the scripts, run the following command:

```bash
npm run test:connection:all
```

This will run all the scripts in the `scripts` directory.

To run a specific script, run the following command:

```bash
npm run test:connection:<script-name>
```

Replace `<script-name>` with the name of the script you want to run.

# Debugging

To enable debugging for a specific script, add the `--debug` flag to the command:

```bash
npm run test:connection:<script-name> -- --debug
```

The extra `--` is to separate npm arguments from script arguments and allows passing `--debug` as a script argument.

Replace `<script-name>` with the name of the script you want to run.