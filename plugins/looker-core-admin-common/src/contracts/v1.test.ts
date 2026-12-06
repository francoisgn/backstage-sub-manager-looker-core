import {
  accessRequestSchema,
  approveRequestBodySchema,
  createRequestBodySchema,
  errorBody,
  errorEnvelopeSchema,
  listGroupsQuerySchema,
  rejectRequestBodySchema,
  replacementBodySchema,
  zodErrorDetails,
} from './v1';
import type { z } from 'zod';

/** Key paths of the refusal, or `undefined` when the body is accepted. */
function refusedPaths(schema: z.ZodType, body: unknown): string[] | undefined {
  const r = schema.safeParse(body);
  return r.success ? undefined : zodErrorDetails(r.error).map(d => d.path);
}

describe('createRequestBodySchema', () => {
  it('accepts a grant with a justification and normalises the target e-mail', () => {
    expect(
      createRequestBodySchema.parse({
        requestType: 'grant',
        groupId: 'env-a:looker-alpha-viewers@example.com',
        targetEmail: ' User-001@Example.com ',
        justification: 'Quarterly finance dashboards',
      }),
    ).toEqual({
      requestType: 'grant',
      groupId: 'env-a:looker-alpha-viewers@example.com',
      targetEmail: 'user-001@example.com',
      justification: 'Quarterly finance dashboards',
    });
  });

  it.each([
    [
      'no justification',
      { requestType: 'grant', groupId: 'g' },
      'justification',
    ],
    [
      'justification too short',
      { requestType: 'grant', groupId: 'g', justification: 'pls' },
      'justification',
    ],
    [
      'not an e-mail',
      {
        requestType: 'grant',
        groupId: 'g',
        justification: 'long enough text',
        targetEmail: 'nope',
      },
      'targetEmail',
    ],
    [
      'unknown request type',
      {
        requestType: 'replace',
        groupId: 'g',
        justification: 'long enough text',
      },
      'requestType',
    ],
    [
      'unknown field (strict)',
      {
        requestType: 'grant',
        groupId: 'g',
        justification: 'long enough text',
        extra: 1,
      },
      '',
    ],
  ])('refuses %s', (_name, body, field) => {
    expect(refusedPaths(createRequestBodySchema, body)).toContain(field);
  });
});

describe('decision bodies', () => {
  it('requires a reason to reject', () => {
    expect(rejectRequestBodySchema.safeParse({}).success).toBe(false);
    expect(rejectRequestBodySchema.safeParse({ reason: '  ' }).success).toBe(
      false,
    );
    expect(
      rejectRequestBodySchema.parse({ reason: 'No budget this quarter' }),
    ).toEqual({ reason: 'No budget this quarter' });
  });

  it('accepts an approval with or without a comment', () => {
    expect(approveRequestBodySchema.parse({})).toEqual({});
    expect(approveRequestBodySchema.parse({ comment: 'ok' })).toEqual({
      comment: 'ok',
    });
  });
});

describe('replacementBodySchema', () => {
  const body = {
    groupId: 'g',
    outgoingUserEmail: 'user-001@example.com',
    incomingUserEmail: 'user-002@example.com',
    reason: 'Team change in March',
  };

  it('accepts a replacement', () => {
    expect(replacementBodySchema.parse(body)).toEqual(body);
  });

  it('refuses the same person on both sides, case-insensitively', () => {
    expect(
      refusedPaths(replacementBodySchema, {
        ...body,
        incomingUserEmail: 'USER-001@example.com',
      }),
    ).toEqual(['incomingUserEmail']);
  });
});

describe('listGroupsQuerySchema', () => {
  it('accepts the optional filters only', () => {
    expect(listGroupsQuerySchema.parse({ env: 'env-a' })).toEqual({
      env: 'env-a',
    });
    expect(listGroupsQuerySchema.safeParse({ env: ['a', 'b'] }).success).toBe(
      false,
    );
  });
});

describe('responses are tolerant (forward compatible)', () => {
  it('keeps parsing an access request with an unknown field', () => {
    const parsed = accessRequestSchema.parse({
      id: 'r1',
      requestType: 'grant',
      requesterEmail: 'user-001@example.com',
      targetEmail: 'user-001@example.com',
      groupId: 'g',
      justification: 'long enough text',
      status: 'queued',
      queuePosition: 2,
      createdAt: '2026-01-01T00:00:00.000Z',
      newFieldFromLaterVersion: true,
    });
    expect(parsed.status).toBe('queued');
  });
});

describe('error envelope', () => {
  it('builds the suite envelope', () => {
    const body = errorBody('INVALID_REQUEST', 'Invalid request body', [
      { path: 'reason', message: 'Required' },
    ]);
    expect(body).toEqual({
      error: {
        code: 'INVALID_REQUEST',
        message: 'Invalid request body',
        details: [{ path: 'reason', message: 'Required' }],
      },
    });
    expect(errorEnvelopeSchema.parse(body)).toEqual(body);
    expect(errorBody('NOT_FOUND', 'No such request')).toEqual({
      error: { code: 'NOT_FOUND', message: 'No such request' },
    });
  });
});
