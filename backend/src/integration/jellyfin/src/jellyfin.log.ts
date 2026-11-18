import { createLogs } from '../../../common/logger/create-logs.helper';

export const jellyfinLogs = createLogs('jellyfinLogs', {
  authenticationValidated: 'Authentication validated against $SERVER_URL',
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  runTaskReceived: 'Run task received: $TASK_TYPE',
  runTaskUnknownType: 'Run task received unknown type: $TASK_TYPE',
  listItemsStarted: 'Listing items at offset $START_INDEX (page size $LIMIT)',
  listItemsPageComplete:
    'Fetched $ITEM_COUNT items at offset $START_INDEX of $TOTAL; enqueued $DOWNLOAD_COUNT subtitle downloads, $DELETE_COUNT deletes, next-page=$HAS_NEXT',
  errorListingItems: 'Error listing items with error: $ERROR',
  downloadSubtitleStarted: 'Downloading subtitle $SUBTITLE_ID',
  downloadedSubtitle:
    'Downloaded subtitle $SUBTITLE_ID ($CHAR_COUNT characters)',
  subtitleExtractFailed:
    'Subtitle extraction returned HTTP $STATUS for $SUBTITLE_ID',
  errorDownloadingSubtitle: 'Error downloading subtitle with error: $ERROR',
  imageSubtitleSkipped:
    'Skipped image subtitle - OCR/convert failed for "$ITEM" (language=$LANGUAGE, codec=$CODEC, track=$STREAM_INDEX, id=$SUBTITLE_ID), continuing sync: $ERROR',
});
