import { createLogs } from '../../../common/logger/create-logs.helper';

export const crawlerLogs = createLogs('crawlerLogs', {
  constructorCalled: 'Constructor called',
  initializeCalled: 'Initialize called',
  initializeComplete: 'Initialize complete',
  validateAuthenticationCalled: 'Validate authentication called',
  validateAuthenticationSucceeded: 'Validate authentication succeeded',
  validateAuthenticationFailed:
    'Validate authentication failed with error: $ERROR',
  runTaskReceived: 'Run task received: $TASK_TYPE',
  runTaskRoutedStart: 'Run task routed to start',
  runTaskRoutedCrawlPage: 'Run task routed to crawlPage',
  runTaskUnknownType: 'Run task received unknown type: $TASK_TYPE',
  startMissingSeedUrl: 'Start task skipped because seed URL is missing',
  crawlPageStarted:
    'Crawl page started for $CURRENT_URL at depth $DEPTH (seed $SEED_URL)',
  crawlSkippedMissingUrl:
    'Crawl page skipped because seed URL or current URL is missing',
  crawlSkippedDisallowedProtocol:
    'Crawl page skipped because protocol is not allowed: $PROTOCOL',
  crawlSkippedDisallowedHost:
    'Crawl page skipped because host does not match seed host: $CURRENT_HOST vs $SEED_HOST',
  crawlSkippedAlreadyFetched:
    'Crawl page skipped because normalized URL was already handled: $NORMALIZED_URL',
  crawlSkippedByRefreshPolicy:
    'Crawl page skipped because refresh policy prevented refetch: $NORMALIZED_URL',
  renderRequestStarted:
    'Render request started for $TARGET_URL via headless crawler',
  renderRequestComplete:
    'Render request complete for $TARGET_URL with status $STATUS_CODE',
  renderRequestFailed:
    'Render request failed for $TARGET_URL with error: $ERROR',
  crawlOutputCreated:
    'Crawl output created for $CANONICAL_URL with status $STATUS_CODE',
  crawlCandidateLinksCollected:
    'Collected $CANDIDATE_COUNT candidate links from $CURRENT_URL',
  crawlCandidateLinksFiltered:
    'Filtered candidate links to $UNSEEN_COUNT unseen URLs from $CANDIDATE_COUNT candidates',
  crawlTasksCreated:
    'Created $TASK_COUNT crawl follow-up tasks for $CURRENT_URL',
  crawlNoTraversal:
    'Crawl page did not traverse child links for $CANONICAL_URL (status $STATUS_CODE, contentType $CONTENT_TYPE, depth $DEPTH, maxDepth $MAX_DEPTH)',
  crawlPageComplete:
    'Crawl page complete for $CANONICAL_URL with $OUTPUT_COUNT outputs and $TASK_COUNT tasks',
  crawlDeleteDetected:
    'Detected previously-known page now returning not-found: $NORMALIZED_URL (status $STATUS_CODE)',
  crawlRetryableStatus:
    'Crawl page $CURRENT_URL returned status $STATUS_CODE; rotating proxy identity and retrying',
  proxyIdentityRotated: 'Proxy identity rotated after status $STATUS_CODE',
  proxyIdentityRotateSkipped:
    'Proxy identity not rotated after status $STATUS_CODE: no rotate URL configured',
  proxyIdentityRotateFailed:
    'Proxy identity rotation failed with error: $ERROR',
});
