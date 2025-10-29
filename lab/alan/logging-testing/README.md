# Logging Testing

This project contains scripts for testing logging to Loki and Datadog.

The scripts include:
- Sending test logs to Loki
- Sending test logs to Datadog

## Setup

1. Copy `.env.example` to `.env` in the root of the project:

```bash
cp .env.example .env
```

2. Update the `.env` file with your logging service credentials:

- `LOKI_URL`: The URL of the Loki instance to send logs to (e.g., `http://localhost:3100`)
- `DATADOG_API_KEY`: Your Datadog API key for authentication
- `DATADOG_SITE`: Your Datadog site (e.g., `datadoghq.com`, `datadoghq.eu`, `us5.datadoghq.com`)

3. Install dependencies:

```bash
npm install
```

## Usage

To run all logging tests, run the following command:

```bash
npm run test:log:all
```

This will run both Loki and Datadog logging tests.

To run a specific test, run one of the following commands:

```bash
npm run test:log:loki
npm run test:log:datadog
```

## Debugging

To enable debugging for a specific script, add the `--debug` flag to the command:

```bash
npm run test:log:loki -- --debug
npm run test:log:datadog -- --debug
```

The extra `--` is to separate npm arguments from script arguments and allows passing `--debug` as a script argument.

Debug mode will show:
- The configuration being used
- The full payload being sent
- Detailed error information if the request fails

## Environment Variables

### Loki
- `LOKI_URL` (required): The base URL of your Loki instance
  - Example: `http://localhost:3100`
  - The script will automatically append `/loki/api/v1/push` to this URL

### Datadog
- `DATADOG_API_KEY` (required): Your Datadog API key
  - Find this in your Datadog account under Organization Settings > API Keys
- `DATADOG_SITE` (optional): Your Datadog site domain
  - Default: `datadoghq.com`
  - Other options: `datadoghq.eu`, `us3.datadoghq.com`, `us5.datadoghq.com`, etc.

## Viewing Logs

### Loki
After successfully sending logs to Loki, you can view them in Grafana:
1. Open Grafana (usually at `http://localhost:3000`)
2. Go to Explore
3. Select your Loki datasource
4. Query for `{job="logging-testing"}`

### Datadog
After successfully sending logs to Datadog:
1. Log into your Datadog account
2. Go to Logs > Search
3. Search for `source:datadog-test-script` or `service:logging-testing`
4. Logs may take a few moments to appear

## Troubleshooting

### Loki Connection Failed
- Verify that Loki is running and accessible at the URL specified in `LOKI_URL`
- Check that there are no firewalls blocking the connection
- Try accessing `{LOKI_URL}/ready` in your browser to verify Loki is running

### Datadog API Failed
- Verify your `DATADOG_API_KEY` is correct
- Ensure your API key has permission to send logs
- Check that you're using the correct `DATADOG_SITE` for your account
- API keys can be found/created at: Organization Settings > API Keys
