# Bull Queue Testing Scripts

Test scripts for Bull queue with Redis, demonstrating producer/consumer patterns for job processing.

## Prerequisites

- Redis server running (required by Bull)
- `.env` file with `REDIS_URL` configured

## Setup

```bash
cd lab/alan/testing-queuing
npm install
```

## Environment Variables

Create a `.env` file or use the parent project's `.env`:

```env
REDIS_URL=redis://localhost:6379
```

## Scripts

### 1. Producer Only

Sends jobs to the queue without consuming them. Useful for testing with separate consumer processes.

```bash
# Add 5 jobs (default)
npm run test:producer

# Add 20 jobs
node producer.js --count=20

# Debug mode (verbose output)
node producer.js --debug --count=10
```

### 2. Consumer Only

Listens for jobs and processes them. Runs continuously until stopped with Ctrl+C.

```bash
# Start consumer
npm run test:consumer

# Debug mode
node consumer.js --debug
```

**Tip:** Run multiple consumers in separate terminals to see distributed processing:
```bash
# Terminal 1
node consumer.js

# Terminal 2
node consumer.js

# Terminal 3
node producer.js --count=50
```

### 3. Combined Test

Adds jobs and processes them in a single script. Good for quick testing and demonstrations.

```bash
# Run with 10 jobs (default)
npm run test:combined

# Run with 25 jobs
node combined.js --count=25

# Debug mode
node combined.js --debug --count=15
```

## What This Demonstrates

### Bull Queue Features

- ✅ **Job queueing** - Add jobs to Redis-backed queue
- ✅ **Multiple consumers** - Scale processing with multiple workers
- ✅ **Retry logic** - Automatic retries with exponential backoff
- ✅ **Job persistence** - Jobs survive process crashes (stored in Redis)
- ✅ **Job acknowledgment** - Jobs marked complete/failed
- ✅ **Event handling** - Listen to job lifecycle events
- ✅ **Queue statistics** - Monitor queue health

### Simulated Behaviors

- **Work duration**: 500-2000ms per job (simulates API calls)
- **Failure rate**: 5-10% (simulates network errors, auth failures)
- **Retry attempts**: 3 attempts with exponential backoff
- **Job data**: Mimics integration polling (Gmail, Slack, FTP)

## Testing Scenarios

### Scenario 1: High Throughput
```bash
# Producer: Add 100 jobs
node producer.js --count=100

# Consumer 1-3: Start 3 workers
node consumer.js &
node consumer.js &
node consumer.js &
```

### Scenario 2: Failure Handling
Watch the consumer logs to see:
- Failed jobs
- Retry attempts
- Eventual success or permanent failure

### Scenario 3: Queue Persistence
```bash
# Add jobs
node producer.js --count=20

# Start consumer, then stop it (Ctrl+C) before completion
node consumer.js

# Restart consumer - jobs resume from where they left off
node consumer.js
```

## Output Examples

### Producer
```
📤 Sending 5 jobs to the queue...
✅ Successfully added 5 jobs to the queue

📊 Queue statistics:
  Waiting: 5
  Active: 0
  Completed: 0
  Failed: 0
```

### Consumer
```
👂 Consumer listening for jobs...
   Press Ctrl+C to stop

✅ Job 1 completed
✅ Job 2 completed
❌ Job 3 failed: Simulated failure for job 3
✅ Job 3 completed

📊 Queue statistics:
  Processed: 3
  Failed: 1
  Waiting: 0
  Active: 0
```

### Combined
```
🚀 Bull Queue Test - Producer & Consumer
========================================

📤 Adding 10 jobs to queue...
✅ Added 10 jobs

⏳ Processing jobs...

✅ Completed job 1 (892ms)
✅ Completed job 2 (1247ms)
❌ Failed job 3: Simulated failure for job 3
   ⏳ Will retry (attempt 2/3)
...

📊 Final Statistics:
====================
  Total jobs: 10
  ✅ Completed: 9
  ❌ Failed: 1
  Success rate: 90.0%
```

## Next Steps

This demonstrates Bull queue basics. For production use in the main backend:

1. **Install in main project**: `npm install bull @nestjs/bull`
2. **Create queue module**: Use `@nestjs/bull` decorators
3. **Add processors**: Implement integration-specific job processors
4. **Add monitoring**: Integrate Bull Board for queue dashboard
5. **Configure Redis**: Use production Redis cluster
