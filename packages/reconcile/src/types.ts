export interface Transaction {
  readonly sourceId: string;
  readonly row: number;
  readonly bookingDate: string;
  readonly valueDate?: string;
  readonly time?: string;
  readonly direction: "CREDIT" | "DEBIT";
  readonly amountPaise: number;
  readonly kind: "PAYMENT" | "REFUND" | "REVERSAL" | "OTHER";
  readonly state: "POSTED" | "PENDING" | "FAILED";
  readonly rrn?: string;
  readonly originalRrn?: string;
  readonly payerName?: string;
  readonly vpa?: string;
  readonly narration: string;
}

export interface Registration {
  readonly id: string;
  readonly eventId: string;
  readonly name: string;
  readonly claimedUtr?: string;
  readonly expectedPaise: number;
  readonly duplicatePerson?: boolean;
  readonly receiptConflict?: boolean;
  readonly declaredSplit?: boolean;
  readonly feeUnconfirmed?: boolean;
}

export const Status = {
  NO_UTR_PROVIDED: "NO_UTR_PROVIDED",
  AMBIGUOUS: "AMBIGUOUS",
  GROUP_CANDIDATE: "GROUP_CANDIDATE",
  DUPLICATE_UTR: "DUPLICATE_UTR",
  UTR_NOT_FOUND: "UTR_NOT_FOUND",
  AMOUNT_MISMATCH: "AMOUNT_MISMATCH",
  NAME_MISMATCH_WARNING: "NAME_MISMATCH_WARNING",
  MATCHED: "MATCHED",
  UNCLAIMED_CREDIT: "UNCLAIMED_CREDIT",
} as const;
export type MatchStatus = keyof typeof Status;

export interface Share {
  registrationId: string;
  amountPaise: number;
}
export interface Allocation {
  transactionId: string;
  shares: Share[];
  matchedRrnHash: string;
}
export interface GroupProposal {
  registrationIds: string[];
  transactionId: string;
  shares: Share[];
  totalPaise: number;
  differencePaise: number;
  evidence: "SELECTED" | "SHARED_REFERENCE";
  explanation: string;
}
export interface RegistrationDecision {
  registrationId: string;
  status: Exclude<MatchStatus, "UNCLAIMED_CREDIT">;
  reasons: string[];
  candidateRowIds: string[];
  proposal?: GroupProposal;
  amountReceivedPaise?: number;
  matchedRrnHash?: string;
  overrideNote?: string;
}
export interface CreditFinding {
  transactionId: string;
  status: "UNCLAIMED_CREDIT";
  reason: string;
}
export interface MatchResult {
  decisions: RegistrationDecision[];
  credits: CreditFinding[];
  groups: GroupProposal[];
  allocations: Allocation[];
  diagnostics: { transactionId: string; code: string }[];
}
export type MatchBatch = MatchResult;

export interface GroupSelection {
  readonly transactionId: string;
  readonly registrationIds: readonly string[];
}
export interface Review extends GroupSelection {
  readonly action: "APPROVE" | "REJECT";
  readonly reviewerId: string;
  readonly note: string;
}

export type DateConvention = "DMY" | "MDY" | "YMD";
export interface MatchInput {
  readonly eventId: string;
  readonly registrations: readonly Registration[];
  readonly transactions: readonly Transaction[];
  readonly fingerprints: Readonly<Record<string, string>>;
  readonly accountConfirmed: boolean;
  readonly coverageConfirmed: boolean;
  readonly window: { start: string; end: string };
  readonly dateConvention: DateConvention;
  readonly prior?: readonly (Pick<
    RegistrationDecision,
    | "registrationId"
    | "matchedRrnHash"
    | "amountReceivedPaise"
    | "status"
    | "overrideNote"
  > & { eventId: string })[];
  readonly selections?: readonly GroupSelection[];
  readonly reviews?: readonly Review[];
  readonly corrections?: Readonly<Record<string, string>>;
  readonly adjustmentLinks?: Readonly<Record<string, string>>;
}
