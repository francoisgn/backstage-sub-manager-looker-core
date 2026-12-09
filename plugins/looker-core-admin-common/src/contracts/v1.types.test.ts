/**
 * Compile-only checks: the inferred contract types are exported and keep their shape. `yarn tsc` fails if a type
 * drifts; the runtime test only makes Jest count the file.
 */
import type {
  AccessRequestDto,
  ApproveRequestBody,
  CreateRequestBody,
  ErrorEnvelope,
  ListGroupsQuery,
  RejectRequestBody,
  ReplacementBody,
} from './v1';

type Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B
  ? 1
  : 2
  ? true
  : false;
const assert = <T extends true>(): T => true as T;

const checks = [
  assert<Equals<CreateRequestBody['requestType'], 'grant' | 'revoke'>>(),
  assert<Equals<RejectRequestBody, { reason: string }>>(),
  assert<Equals<ApproveRequestBody, { comment?: string | undefined }>>(),
  assert<Equals<ReplacementBody['outgoingUserEmail'], string>>(),
  assert<Equals<ListGroupsQuery['catalogEntityRef'], string | undefined>>(),
  assert<Equals<ErrorEnvelope['error']['code'], string>>(),
  assert<Equals<AccessRequestDto['id'], string>>(),
];

// @ts-expect-error a reject decision without a reason is not a RejectRequestBody
const missingReason: RejectRequestBody = {};

describe('contract types', () => {
  it('compile (checked by yarn tsc)', () => {
    expect(checks.every(Boolean)).toBe(true);
    expect(missingReason).toEqual({});
  });
});
