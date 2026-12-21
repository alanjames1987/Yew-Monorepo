import { AwsClient } from 'aws4fetch';
import { XMLParser } from 'fast-xml-parser';

import { ApiError, toApiError } from '../../_base/http';
import { FileServerUnavailableError } from '../../_base/file-server';

const REQUEST_TIMEOUT_MS = 2 * 60 * 1000;
// Answers that mean the login or the bucket is wrong, not one object
const ACCOUNT_ERRORS = new Set([
  'AccessDenied',
  'AllAccessDisabled',
  'InvalidAccessKeyId',
  'NoSuchBucket',
  'SignatureDoesNotMatch',
]);

export interface S3Settings {
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  endpoint?: string; // Not set for AWS
}

export interface S3Object {
  key: string;
  size: number;
  lastModified: Date;
}

export interface S3Listing {
  prefixes: string[]; // "Folders": keys up to the next slash
  objects: S3Object[];
}

const xml = new XMLParser({
  // Lists with one item are still lists
  isArray: (name) => {
    return ['Contents', 'CommonPrefixes'].includes(name);
  },
  parseTagValue: false,
});

export class S3Client {
  private readonly settings: S3Settings;
  private aws: AwsClient | null = null;
  private bucketUrl: string | null = null;

  constructor(settings: S3Settings) {
    this.settings = settings;
  }

  /** Every key under a prefix, one level deep. */
  async list(prefix: string): Promise<S3Listing> {
    const listing: S3Listing = { prefixes: [], objects: [] };
    let token: string | undefined;
    do {
      const query = new URLSearchParams({
        'list-type': '2',
        delimiter: '/',
        prefix,
        ...(token ? { 'continuation-token': token } : {}),
      });
      const response = await this.send(`?${query}`, { method: 'GET' });
      const result = xml.parse(await response.text()).ListBucketResult ?? {};
      for (const item of result.CommonPrefixes ?? []) {
        listing.prefixes.push(String(item.Prefix));
      }
      for (const item of result.Contents ?? []) {
        listing.objects.push({
          key: String(item.Key),
          size: Number(item.Size),
          lastModified: new Date(String(item.LastModified)),
        });
      }
      token =
        String(result.IsTruncated) === 'true'
          ? String(result.NextContinuationToken)
          : undefined;
    } while (token);
    return listing;
  }

  /** An object's bytes, or null when it's larger than maxBytes. */
  async download(
    key: string,
    maxBytes: number,
  ): Promise<{ bytes: Buffer; lastModified?: Date } | null> {
    const response = await this.send(encodeKey(key), { method: 'GET' });
    const size = Number(response.headers.get('content-length'));
    if (size > maxBytes) {
      await response.body?.cancel();
      return null;
    }
    const lastModified = response.headers.get('last-modified');
    return {
      bytes: Buffer.from(await response.arrayBuffer()),
      lastModified: lastModified ? new Date(lastModified) : undefined,
    };
  }

  private async send(path: string, init: RequestInit): Promise<Response> {
    const { aws, bucketUrl } = await this.connect();
    let response: Response;
    try {
      response = await aws.fetch(`${bucketUrl}/${path.replace(/^\//, '')}`, {
        ...init,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new FileServerUnavailableError(`S3 can't be reached: ${reason}`);
    }
    if (!response.ok) {
      const error = await toApiError('S3', response);
      throw ACCOUNT_ERRORS.has(errorCode(error)) || response.status === 401
        ? new FileServerUnavailableError(error.message)
        : error;
    }
    return response;
  }

  /** Works out the bucket's address, and its region on AWS. */
  private async connect(): Promise<{ aws: AwsClient; bucketUrl: string }> {
    if (this.aws) {
      return { aws: this.aws, bucketUrl: this.bucketUrl };
    }
    const { bucket, accessKeyId, secretAccessKey, endpoint } = this.settings;
    const region = this.settings.region || (await this.findRegion());
    this.aws = new AwsClient({
      accessKeyId,
      secretAccessKey,
      region,
      service: 's3',
    });
    if (endpoint) {
      this.bucketUrl = `${endpoint.replace(/\/+$/, '')}/${bucket}`;
    } else if (bucket.includes('.')) {
      // A dot would break the certificate of bucket.s3.amazonaws.com
      this.bucketUrl = `https://s3.${region}.amazonaws.com/${bucket}`;
    } else {
      this.bucketUrl = `https://${bucket}.s3.${region}.amazonaws.com`;
    }
    return { aws: this.aws, bucketUrl: this.bucketUrl };
  }

  /** AWS says where a bucket is, even to a request it refuses. */
  private async findRegion(): Promise<string> {
    if (this.settings.endpoint) {
      return 'us-east-1';
    }
    try {
      const response = await fetch(
        `https://s3.amazonaws.com/${encodeURIComponent(this.settings.bucket)}`,
        { method: 'HEAD', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      );
      return response.headers.get('x-amz-bucket-region') || 'us-east-1';
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new FileServerUnavailableError(`S3 can't be reached: ${reason}`);
    }
  }
}

function encodeKey(key: string): string {
  return key.split('/').map(encodeURIComponent).join('/');
}

function errorCode(error: ApiError): string {
  const body = String(error.message);
  return /<Code>([^<]+)<\/Code>/.exec(body)?.[1] ?? '';
}
