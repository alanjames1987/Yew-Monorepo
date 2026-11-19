import { createLogs } from '../../../common/logger/create-logs.helper';

export const jellyfinLogs = createLogs('jellyfinLogs', {
  authenticationValidated: 'Authentication validated against $SERVER_URL',
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  runTaskReceived: 'Run task received: $TASK_TYPE',
  runTaskUnknownType: 'Run task received unknown type: $TASK_TYPE',
  listItemsStarted: 'Listing items at offset $START_INDEX (page size $LIMIT)',
  listItemsPageComplete:
    'Fetched $ITEM_COUNT items at offset $START_INDEX of $TOTAL; enqueued $DOWNLOAD_COUNT subtitle downloads, $DELETE_COUNT deletes, skipped $UNCHANGED_COUNT unchanged + $IMAGE_DISABLED_COUNT image tracks (OCR off), next-page=$HAS_NEXT',
  downloadQueued: 'Queued subtitle download $SUBTITLE_ID ($REASON)',
  downloadSubtitleInvalidPayload:
    'Skipped subtitle download - task payload is missing itemId/mediaSourceId/streamIndex',
  errorListingItems: 'Error listing items with error: $ERROR',
  detectRemovedItemsComplete:
    'Removed-item check: $CURRENT_COUNT video items in Jellyfin, $KNOWN_COUNT known in Yew, $REMOVED_COUNT removed ($DELETE_COUNT subtitle deletes)',
  detectRemovedItemsSkippedEmpty:
    'Removed-item check skipped: Jellyfin returned no video items (server or library unavailable?) - nothing deleted',
  detectRemovedItemsGuardTripped:
    'Removed-item check aborted: $REMOVED_COUNT of $KNOWN_COUNT known items ($PERCENT%) would be removed, above the $LIMIT% safety limit - nothing deleted',
  errorDetectingRemovedItems:
    'Removed-item check failed with error: $ERROR - nothing deleted',
  downloadSubtitleStarted: 'Downloading subtitle $SUBTITLE_ID',
  downloadedSubtitle:
    'Downloaded subtitle $SUBTITLE_ID ($CHAR_COUNT characters)',
  subtitleExtractFailed:
    'Subtitle extraction returned HTTP $STATUS for $SUBTITLE_ID',
  errorDownloadingSubtitle: 'Error downloading subtitle with error: $ERROR',
  imageSubtitleSkipped:
    'Skipped image subtitle - OCR/convert failed for "$ITEM" (language=$LANGUAGE, codec=$CODEC, track=$STREAM_INDEX, id=$SUBTITLE_ID), continuing sync: $ERROR',
});
