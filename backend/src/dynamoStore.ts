import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { Store } from './store.js';
import type { Ballot, Guest, GrantApplication, GrantReview, Gratitude, Profile, Step, Vision, Voter } from './types.js';

/**
 * Single-table design
 *
 *   PK            SK                         item
 *   USER#<id>     VISION#<visionId>          Vision
 *   USER#<id>     STEP#<visionId>#<stepId>   Step
 *   USER#<id>     GRATITUDE#<id>             Gratitude journal entry
 *   USER#<id>     PROFILE                    Settings (reminder frequency)
 *   USER#<id>     GRANT                      Business grant application (one per member)
 *   USER#<id>     GRANTREVIEW#<reviewerId>   A reviewer's scores for that application
 *   VOTERS        PHONE#<+234...>            Voters' list entry: the church group chat's numbers
 *   GUESTS        CODE#<code>                A dinner guest and their QR ticket (small list, so one partition is fine)
 *   BALLOT#<hash> BALLOT                     An anonymous awards ballot (hash = keyed hash of the phone number)
 *   RATE#<hash>   W#<window>                 Failed-guess counter for the public voting endpoints (expires by itself)
 *
 *   GSI1 (sparse)
 *   GSI1PK = "SHARED",   GSI1SK = <updatedAt>#<visionId>   -> Community feed (visions shared with the church)
 *   GSI1PK = "GRANTAPP", GSI1SK = <submittedAt>#<userId>   -> every submitted grant application
 *   GSI1PK = "ABALLOT",  GSI1SK = <hash>                   -> every (anonymous) awards ballot
 *
 * IDs are time-sortable, so a Query on a partition returns items oldest-first.
 */
const userPk = (userId: string) => `USER#${userId}`;
const visionSk = (visionId: string) => `VISION#${visionId}`;
const stepSk = (visionId: string, stepId: string) => `STEP#${visionId}#${stepId}`;

const gratitudeSk = (id: string) => `GRATITUDE#${id}`;
const PROFILE_SK = 'PROFILE';
const GRANT_SK = 'GRANT';
const VOTERS_PK = 'VOTERS';
const voterSk = (phone: string) => `PHONE#${phone}`;
const GUESTS_PK = 'GUESTS';
const guestSk = (code: string) => `CODE#${code}`;
const BALLOT_SK = 'BALLOT';
const ballotPk = (voterKey: string) => `BALLOT#${voterKey}`;
const RATE_TTL_SECONDS = 24 * 60 * 60;
const errName = (e: unknown) => (e as { name?: string }).name;
const grantReviewSk = (reviewerId: string) => `GRANTREVIEW#${reviewerId}`;

const KEY_FIELDS = ['PK', 'SK', 'GSI1PK', 'GSI1SK', 'entity'] as const;

function strip<T>(item: Record<string, unknown>): T {
  const copy = { ...item };
  for (const f of KEY_FIELDS) delete copy[f];
  return copy as T;
}

/** Visions written before `horizon` existed are long-term goals. */
const toVision = (item: Record<string, unknown>): Vision => {
  const v = strip<Partial<Vision>>(item);
  return { ...v, horizon: v.horizon ?? 'long' } as Vision;
};

export function createDynamoStore(tableName: string, client?: DynamoDBDocumentClient): Store {
  const doc =
    client ??
    DynamoDBDocumentClient.from(new DynamoDBClient({}), {
      marshallOptions: { removeUndefinedValues: true },
    });

  async function queryPartition(pk: string, skPrefix: string): Promise<Record<string, unknown>[]> {
    const items: Record<string, unknown>[] = [];
    let startKey: Record<string, unknown> | undefined;
    do {
      const res = await doc.send(
        new QueryCommand({
          TableName: tableName,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
          ExpressionAttributeValues: { ':pk': pk, ':sk': skPrefix },
          ExclusiveStartKey: startKey,
        }),
      );
      items.push(...((res.Items ?? []) as Record<string, unknown>[]));
      startKey = res.LastEvaluatedKey;
    } while (startKey);
    return items;
  }

  const queryAll = (userId: string, skPrefix: string) => queryPartition(userPk(userId), skPrefix);

  async function queryIndex(gsi1pk: string): Promise<Record<string, unknown>[]> {
    const items: Record<string, unknown>[] = [];
    let startKey: Record<string, unknown> | undefined;
    do {
      const res = await doc.send(
        new QueryCommand({
          TableName: tableName,
          IndexName: 'GSI1',
          KeyConditionExpression: 'GSI1PK = :pk',
          ExpressionAttributeValues: { ':pk': gsi1pk },
          ExclusiveStartKey: startKey,
        }),
      );
      items.push(...((res.Items ?? []) as Record<string, unknown>[]));
      startKey = res.LastEvaluatedKey;
    } while (startKey);
    return items;
  }

  async function getItem(pk: string, sk: string) {
    const res = await doc.send(new GetCommand({ TableName: tableName, Key: { PK: pk, SK: sk } }));
    return (res.Item as Record<string, unknown> | undefined) ?? null;
  }

  return {
    async listVisions(userId) {
      return (await queryAll(userId, 'VISION#')).map(toVision);
    },

    async getVision(userId, visionId) {
      const item = await getItem(userPk(userId), visionSk(visionId));
      return item ? toVision(item) : null;
    },

    async putVision(vision) {
      const item: Record<string, unknown> = {
        ...vision,
        PK: userPk(vision.userId),
        SK: visionSk(vision.id),
        entity: 'VISION',
      };
      // A full Put replaces the item, so dropping these attributes removes the
      // vision from the Community index when it goes back to private.
      if (vision.visibility === 'church') {
        item.GSI1PK = 'SHARED';
        item.GSI1SK = `${vision.updatedAt}#${vision.id}`;
      }
      await doc.send(new PutCommand({ TableName: tableName, Item: item }));
    },

    async deleteVision(userId, visionId) {
      const steps = await queryAll(userId, `STEP#${visionId}#`);
      const keys = steps.map((s) => ({ PK: s.PK as string, SK: s.SK as string }));
      for (let i = 0; i < keys.length; i += 25) {
        const chunk = keys.slice(i, i + 25);
        await doc.send(
          new BatchWriteCommand({
            RequestItems: { [tableName]: chunk.map((Key) => ({ DeleteRequest: { Key } })) },
          }),
        );
      }
      await doc.send(
        new DeleteCommand({ TableName: tableName, Key: { PK: userPk(userId), SK: visionSk(visionId) } }),
      );
    },

    async listSteps(userId, visionId) {
      return (await queryAll(userId, `STEP#${visionId}#`)).map((i) => strip<Step>(i));
    },

    async listAllSteps(userId) {
      return (await queryAll(userId, 'STEP#')).map((i) => strip<Step>(i));
    },

    async getStep(userId, visionId, stepId) {
      const item = await getItem(userPk(userId), stepSk(visionId, stepId));
      return item ? strip<Step>(item) : null;
    },

    async putStep(step) {
      await doc.send(
        new PutCommand({
          TableName: tableName,
          Item: { ...step, PK: userPk(step.userId), SK: stepSk(step.visionId, step.id), entity: 'STEP' },
        }),
      );
    },

    async deleteStep(userId, visionId, stepId) {
      await doc.send(
        new DeleteCommand({ TableName: tableName, Key: { PK: userPk(userId), SK: stepSk(visionId, stepId) } }),
      );
    },

    async getProfile(userId) {
      const item = await getItem(userPk(userId), PROFILE_SK);
      return item ? strip<Profile>(item) : null;
    },

    async putProfile(profile) {
      await doc.send(
        new PutCommand({
          TableName: tableName,
          Item: { ...profile, PK: userPk(profile.userId), SK: PROFILE_SK, entity: 'PROFILE' },
        }),
      );
    },

    async listGratitude(userId) {
      return (await queryAll(userId, 'GRATITUDE#')).map((i) => strip<Gratitude>(i));
    },

    async putGratitude(entry) {
      await doc.send(
        new PutCommand({
          TableName: tableName,
          Item: { ...entry, PK: userPk(entry.userId), SK: gratitudeSk(entry.id), entity: 'GRATITUDE' },
        }),
      );
    },

    async getGratitude(userId, id) {
      const item = await getItem(userPk(userId), gratitudeSk(id));
      return item ? strip<Gratitude>(item) : null;
    },

    async deleteGratitude(userId, id) {
      await doc.send(new DeleteCommand({ TableName: tableName, Key: { PK: userPk(userId), SK: gratitudeSk(id) } }));
    },

    async getGrant(userId) {
      const item = await getItem(userPk(userId), GRANT_SK);
      return item ? strip<GrantApplication>(item) : null;
    },

    async putGrant(app) {
      const item: Record<string, unknown> = { ...app, PK: userPk(app.userId), SK: GRANT_SK, entity: 'GRANT' };
      if (app.status !== 'draft') {
        item.GSI1PK = 'GRANTAPP';
        item.GSI1SK = `${app.submittedAt ?? app.updatedAt}#${app.userId}`;
      }
      await doc.send(new PutCommand({ TableName: tableName, Item: item }));
    },

    async listSubmittedGrants() {
      const items: Record<string, unknown>[] = [];
      let startKey: Record<string, unknown> | undefined;
      do {
        const res = await doc.send(
          new QueryCommand({
            TableName: tableName,
            IndexName: 'GSI1',
            KeyConditionExpression: 'GSI1PK = :pk',
            ExpressionAttributeValues: { ':pk': 'GRANTAPP' },
            ExclusiveStartKey: startKey,
          }),
        );
        items.push(...((res.Items ?? []) as Record<string, unknown>[]));
        startKey = res.LastEvaluatedKey;
      } while (startKey);
      return items.map((i) => strip<GrantApplication>(i));
    },

    async listGrantReviews(applicantId) {
      return (await queryAll(applicantId, 'GRANTREVIEW#')).map((i) => strip<GrantReview>(i));
    },

    async putGrantReview(review) {
      await doc.send(
        new PutCommand({
          TableName: tableName,
          Item: { ...review, PK: userPk(review.applicantId), SK: grantReviewSk(review.reviewerId), entity: 'GRANTREVIEW' },
        }),
      );
    },

    // ---------------------------------------------------------------- awards voting

    async importVoters(list) {
      let added = 0;
      let existing = 0;
      for (const v of list) {
        try {
          await doc.send(
            new PutCommand({
              TableName: tableName,
              Item: { PK: VOTERS_PK, SK: voterSk(v.phone), entity: 'VOTER', phone: v.phone, name: v.name, addedAt: new Date().toISOString() },
              ConditionExpression: 'attribute_not_exists(PK)',
            }),
          );
          added++;
        } catch (err) {
          if (errName(err) !== 'ConditionalCheckFailedException') throw err;
          existing++;
        }
      }
      return { added, existing };
    },

    async listVoters() {
      const items = await queryPartition(VOTERS_PK, 'PHONE#');
      return items.map((i) => strip<Voter>(i)).sort((a, b) => a.phone.localeCompare(b.phone));
    },

    async getVoter(phone) {
      const item = await getItem(VOTERS_PK, voterSk(phone));
      return item ? strip<Voter>(item) : null;
    },

    async deleteVoter(phone) {
      await doc.send(new DeleteCommand({ TableName: tableName, Key: { PK: VOTERS_PK, SK: voterSk(phone) } }));
    },

    async submitBallot(phone, voterKey, choices, votedAt) {
      try {
        await doc.send(
          new TransactWriteCommand({
            TransactItems: [
              {
                // The number must be on the list and unused. Marks it used...
                Update: {
                  TableName: tableName,
                  Key: { PK: VOTERS_PK, SK: voterSk(phone) },
                  UpdateExpression: 'SET votedAt = :t',
                  ConditionExpression: 'attribute_exists(PK) AND attribute_not_exists(votedAt)',
                  ExpressionAttributeValues: { ':t': votedAt },
                },
              },
              {
                // ...and stores the ballot with no phone number, account or time, in the same all-or-nothing step.
                Put: {
                  TableName: tableName,
                  Item: { PK: ballotPk(voterKey), SK: BALLOT_SK, entity: 'BALLOT', voterKey, choices, GSI1PK: 'ABALLOT', GSI1SK: voterKey },
                  ConditionExpression: 'attribute_not_exists(PK)',
                },
              },
            ],
          }),
        );
        return 'ok';
      } catch (err) {
        if (errName(err) !== 'TransactionCanceledException') throw err;
        return (await getItem(VOTERS_PK, voterSk(phone))) ? 'already-voted' : 'unknown';
      }
    },

    async listBallots() {
      return (await queryIndex('ABALLOT')).map((i) => strip<Ballot>(i));
    },

    async voidBallot(phone, voterKey) {
      const voter = await getItem(VOTERS_PK, voterSk(phone));
      if (!voter?.votedAt) return false;
      await doc.send(
        new TransactWriteCommand({
          TransactItems: [
            { Update: { TableName: tableName, Key: { PK: VOTERS_PK, SK: voterSk(phone) }, UpdateExpression: 'REMOVE votedAt' } },
            { Delete: { TableName: tableName, Key: { PK: ballotPk(voterKey), SK: BALLOT_SK } } },
          ],
        }),
      );
      return true;
    },

    // ---------------------------------------------------------------- dinner tickets and door check-in

    async putGuest(guest) {
      await doc.send(new PutCommand({ TableName: tableName, Item: { ...guest, PK: GUESTS_PK, SK: guestSk(guest.code), entity: 'GUEST' } }));
    },

    async getGuest(code) {
      const item = await getItem(GUESTS_PK, guestSk(code));
      return item ? strip<Guest>(item) : null;
    },

    async listGuests() {
      const items = await queryPartition(GUESTS_PK, 'CODE#');
      return items.map((i) => strip<Guest>(i)).sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.name.localeCompare(b.name));
    },

    async deleteGuest(code) {
      await doc.send(new DeleteCommand({ TableName: tableName, Key: { PK: GUESTS_PK, SK: guestSk(code) } }));
    },

    async checkInGuest(code, at, by, gate) {
      try {
        await doc.send(
          new UpdateCommand({
            TableName: tableName,
            Key: { PK: GUESTS_PK, SK: guestSk(code) },
            // Only the first scan wins; a second scanner racing it gets ConditionalCheckFailed.
            UpdateExpression: 'SET checkedInAt = :t, checkedInBy = :b, checkedInGate = :g',
            ConditionExpression: 'attribute_exists(PK) AND attribute_not_exists(checkedInAt)',
            ExpressionAttributeValues: { ':t': at, ':b': by, ':g': gate },
          }),
        );
        return 'ok';
      } catch (err) {
        if (errName(err) !== 'ConditionalCheckFailedException') throw err;
        return (await getItem(GUESTS_PK, guestSk(code))) ? 'already' : 'unknown';
      }
    },

    async undoCheckIn(code) {
      try {
        await doc.send(
          new UpdateCommand({
            TableName: tableName,
            Key: { PK: GUESTS_PK, SK: guestSk(code) },
            UpdateExpression: 'REMOVE checkedInAt, checkedInBy, checkedInGate',
            ConditionExpression: 'attribute_exists(checkedInAt)',
          }),
        );
        return true;
      } catch (err) {
        if (errName(err) !== 'ConditionalCheckFailedException') throw err;
        return false;
      }
    },

    async countAttempts(key, windowId) {
      const item = await getItem(`RATE#${key}`, `W#${windowId}`);
      return item ? Number(item.attempts ?? 0) : 0;
    },

    async addAttempt(key, windowId) {
      await doc.send(
        new UpdateCommand({
          TableName: tableName,
          Key: { PK: `RATE#${key}`, SK: `W#${windowId}` },
          UpdateExpression: 'ADD attempts :one SET #ttl = :ttl',
          ExpressionAttributeNames: { '#ttl': 'ttl' },
          ExpressionAttributeValues: { ':one': 1, ':ttl': Math.floor(Date.now() / 1000) + RATE_TTL_SECONDS },
        }),
      );
    },

    async listShared(limit) {
      const res = await doc.send(
        new QueryCommand({
          TableName: tableName,
          IndexName: 'GSI1',
          KeyConditionExpression: 'GSI1PK = :pk',
          ExpressionAttributeValues: { ':pk': 'SHARED' },
          ScanIndexForward: false,
          Limit: limit,
        }),
      );
      return ((res.Items ?? []) as Record<string, unknown>[]).map(toVision);
    },
  };
}
