import { GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const UPLOAD_RULES = {
  maxBytes: 25 * 1024 * 1024,
  /** content-type -> human label */
  types: {
    'application/pdf': 'PDF',
    'application/msword': 'Word',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
    'application/vnd.ms-excel': 'Excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
    'text/csv': 'CSV',
    'image/png': 'Image',
    'image/jpeg': 'Image',
  } as Record<string, string>,
} as const;

export interface UploadTicket {
  url: string;
  fields: Record<string, string>;
}

/** Private file storage. S3 in production; an in-memory stand-in for local development and tests. */
export interface Files {
  /** A short-lived form the browser POSTs the file to directly (S3 enforces the size and type limits). */
  createUpload(a: { key: string; contentType: string; maxBytes: number }): Promise<UploadTicket>;
  /** A short-lived link that downloads the file with the given name. */
  createDownload(key: string, filename: string): Promise<string>;
  exists(key: string): Promise<boolean>;
}

export function createS3Files(bucket: string): Files {
  const s3 = new S3Client({});
  return {
    async createUpload({ key, contentType, maxBytes }) {
      const { url, fields } = await createPresignedPost(s3, {
        Bucket: bucket,
        Key: key,
        Conditions: [['content-length-range', 1, maxBytes], ['eq', '$Content-Type', contentType]],
        Fields: { 'Content-Type': contentType },
        Expires: 600,
      });
      return { url, fields };
    },
    createDownload(key, filename) {
      const safe = filename.replace(/[^\w.\- ]+/g, '_').slice(0, 120);
      return getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: bucket, Key: key, ResponseContentDisposition: `attachment; filename="${safe}"` }),
        { expiresIn: 600 },
      );
    },
    async exists(key) {
      try {
        await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return true;
      } catch (err) {
        const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status === 404 || (err as { name?: string }).name === 'NotFound') return false;
        throw err;
      }
    },
  };
}
