/**
 * REST contract of `/api/looker-core-admin/v1` (SUITE.md §5: Zod on every payload, error envelope
 * `{ error: { code, message, details? } }`).
 *
 * Request bodies are strict: an unknown field is refused, so a typo never passes silently. Response
 * schemas are loose: a client built against this version keeps parsing the answers of a later
 * server that added fields (persistence rule, CONVENTIONS.md).
 */
import { z } from 'zod';
import { normalizeEmail } from '../model/types';

/** Minimum length of a free-text justification (spec §4.1 "justification required"). */
export const MIN_JUSTIFICATION_LENGTH = 10;

const email = z
  .string()
  .transform(normalizeEmail)
  .pipe(z.email({ message: 'Invalid e-mail address' }));

const nonBlank = (max: number) =>
  z.string().trim().min(1, { message: 'Required' }).max(max);

/** @public */
export const requestTypeSchema = z.enum(['grant', 'revoke']);

/** Body of `POST /v1/requests`. `targetEmail` defaults to the signed-in user server-side. @public */
export const createRequestBodySchema = z.strictObject({
  requestType: requestTypeSchema,
  groupId: nonBlank(320),
  targetEmail: email.optional(),
  justification: z
    .string()
    .trim()
    .min(MIN_JUSTIFICATION_LENGTH, {
      message: `At least ${MIN_JUSTIFICATION_LENGTH} characters`,
    })
    .max(2000),
  ticketRef: nonBlank(200).optional(),
});
/** @public */
export type CreateRequestBody = z.infer<typeof createRequestBodySchema>;

/** Body of `POST /v1/requests/{id}/approve`. @public */
export const approveRequestBodySchema = z.strictObject({
  comment: nonBlank(2000).optional(),
});
/** @public */
export type ApproveRequestBody = z.infer<typeof approveRequestBodySchema>;

/** Body of `POST /v1/requests/{id}/reject`: a reason is required. @public */
export const rejectRequestBodySchema = z.strictObject({
  reason: nonBlank(2000),
});
/** @public */
export type RejectRequestBody = z.infer<typeof rejectRequestBodySchema>;

/** Body of `POST /v1/replacements` (spec §4.3). @public */
export const replacementBodySchema = z
  .strictObject({
    groupId: nonBlank(320),
    outgoingUserEmail: email,
    incomingUserEmail: email,
    reason: nonBlank(2000),
    ticketRef: nonBlank(200).optional(),
  })
  .refine(b => b.outgoingUserEmail !== b.incomingUserEmail, {
    message: 'The incoming user must differ from the outgoing user',
    path: ['incomingUserEmail'],
  });
/** @public */
export type ReplacementBody = z.infer<typeof replacementBodySchema>;

/** Query of `GET /v1/groups`. @public */
export const listGroupsQuerySchema = z.strictObject({
  env: nonBlank(64).optional(),
  domain: nonBlank(200).optional(),
});
/** @public */
export type ListGroupsQuery = z.infer<typeof listGroupsQuerySchema>;

const knownRequestStatuses = [
  'pending_approval',
  'queued',
  'approved',
  'rejected',
  'provisioned',
  'revoked',
] as const;

/** An access request as returned by the API (tolerant). @public */
export const accessRequestSchema = z.looseObject({
  id: z.string(),
  requestType: z.string(),
  requesterEmail: email,
  targetEmail: email,
  groupId: z.string(),
  justification: z.string().optional(),
  // A later server may add a status: keep it as a string rather than fail the whole page.
  status: z.union([z.enum(knownRequestStatuses), z.string()]),
  queuePosition: z.number().int().positive().nullish(),
  createdAt: z.string(),
  decidedAt: z.string().nullish(),
  decidedBy: z.string().nullish(),
  reason: z.string().nullish(),
});
/** @public */
export type AccessRequestDto = z.infer<typeof accessRequestSchema>;

/** One entry of `details` in the error envelope: a key path, never a submitted value. @public */
export const errorDetailSchema = z.looseObject({
  path: z.string(),
  message: z.string(),
});
/** @public */
export type ErrorDetail = z.infer<typeof errorDetailSchema>;

/** Error envelope of the suite (SUITE.md §5). @public */
export const errorEnvelopeSchema = z.looseObject({
  error: z.looseObject({
    code: z.string(),
    message: z.string(),
    details: z.array(errorDetailSchema).optional(),
  }),
});
/** @public */
export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;

/** Builds the error envelope. @public */
export function errorBody(
  code: string,
  message: string,
  details?: ErrorDetail[],
): ErrorEnvelope {
  return details === undefined
    ? { error: { code, message } }
    : { error: { code, message, details } };
}

/**
 * Turns a Zod error into envelope details: the dotted key path and the message only. The input
 * value is never echoed, so a mistyped secret or e-mail does not land in a response or a log.
 *
 * @public
 */
export function zodErrorDetails(error: z.ZodError): ErrorDetail[] {
  return error.issues.flatMap(issue => {
    if (issue.code === 'unrecognized_keys') {
      return [{ path: issue.path.join('.'), message: 'Unknown field' }];
    }
    return [{ path: issue.path.join('.'), message: issue.message }];
  });
}
