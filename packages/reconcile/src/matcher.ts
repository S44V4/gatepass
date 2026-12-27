import { indexBy, rowId, sorted, statement } from "./ledger";
import { checkedPaise, normalizeUtr, ValidationError } from "./reference";
import type {
  GroupProposal,
  MatchInput,
  MatchResult,
  Registration,
  RegistrationDecision,
  Review,
} from "./types";

const nameKey = (name: string) =>
  name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
const idsKey = (ids: readonly string[]) => JSON.stringify([...ids].sort());
const reviewKey = (r: Review) =>
  JSON.stringify([r.transactionId, idsKey(r.registrationIds)]);

function reviewIndex(reviews: readonly Review[]) {
  const byKey = new Map<string, Review>();
  for (const review of reviews) {
    if (
      !["APPROVE", "REJECT"].includes(review.action) ||
      !review.note.trim() ||
      !review.reviewerId.trim() ||
      byKey.has(reviewKey(review))
    )
      throw new ValidationError("INVALID_REVIEW");
    byKey.set(reviewKey(review), review);
  }
  return byKey;
}

export function match(input: MatchInput): MatchResult {
  const bank = statement(input);
  const regs = sorted(input.registrations, (r) => r.id);
  const byId = new Map(regs.map((r) => [r.id, r]));
  if (
    byId.size !== regs.length ||
    regs.some((r) => !r.id || r.eventId !== input.eventId)
  )
    throw new ValidationError("REGISTRATION_SCOPE");
  const previous = (input.prior ?? []).filter(
    (p) => p.eventId === input.eventId,
  );
  const priorById = new Map(previous.map((p) => [p.registrationId, p]));
  if (priorById.size !== previous.length)
    throw new ValidationError("PRIOR_CONFLICT");
  const priorByHash = indexBy(
    previous.filter((p) => p.matchedRrnHash),
    (p) => p.matchedRrnHash ?? "",
  );
  const reviews = reviewIndex(input.reviews ?? []);
  const result: MatchResult = {
    decisions: [],
    allocations: [],
    credits: [],
    groups: [],
    diagnostics: [],
  };
  const claims = new Map<string, string>();
  const blockers = new Map<string, string>();
  const reserved = new Set<string>();
  const byPrefix = indexBy(bank.incoming, (t) => t.rrn?.slice(0, 9) ?? "");
  const possible = new Map<string, string[]>();
  const choices = input.selections ?? [];
  const byMember = indexBy(
    choices.flatMap((g) => g.registrationIds.map((id) => ({ id, g }))),
    (entry) => entry.id,
  );
  const byRow = indexBy(choices, (g) => g.transactionId);

  for (const g of choices) {
    const row = bank.rows.get(g.transactionId);
    if (
      !row?.rrn ||
      row.state !== "POSTED" ||
      row.kind !== "PAYMENT" ||
      row.direction !== "CREDIT" ||
      new Set(g.registrationIds).size < 2 ||
      g.registrationIds.some((id) => !byId.has(id))
    )
      throw new ValidationError("INVALID_SELECTION");
    reserved.add(g.transactionId);
  }
  for (const reg of regs) {
    checkedPaise(reg.expectedPaise);
    const id = reg.id;
    const raw =
      input.corrections && Object.hasOwn(input.corrections, id)
        ? input.corrections[id]
        : reg.claimedUtr;
    const reference = normalizeUtr(raw);
    if (reference.kind === "prefix" && raw) {
      // A partial reference can reserve rows for inspection, never allocate them.
      const ids = (byPrefix.get(raw.replace(/[\s-]/g, "")) ?? []).map(rowId);
      possible.set(id, ids);
      for (const candidate of ids) reserved.add(candidate);
    }
    const entries = byMember.get(id) ?? [];
    const selected = entries.length === 1 ? entries[0]?.g : undefined;
    const chosen = selected && bank.rows.get(selected.transactionId)?.rrn;
    const prior = priorById.get(id);
    const priorRef =
      prior?.matchedRrnHash && bank.references.get(prior.matchedRrnHash);
    const rrn = reference.kind === "valid" ? reference.rrn : chosen || priorRef;
    if (rrn) claims.set(id, rrn);
    if (reference.kind === "blank" && !entries.length && !prior?.matchedRrnHash)
      continue;
    if (reference.kind !== "valid" && reference.kind !== "blank")
      blockers.set(id, reference.kind);
    else if (
      entries.length > 1 ||
      (selected && byRow.get(selected.transactionId)?.length !== 1) ||
      (chosen && chosen !== rrn)
    )
      blockers.set(id, "GROUP_CONFLICT");
    else if (
      !input.accountConfirmed ||
      !input.coverageConfirmed ||
      reg.feeUnconfirmed
    )
      blockers.set(id, "UNCONFIRMED");
    else if (reg.duplicatePerson || reg.receiptConflict || reg.declaredSplit)
      blockers.set(id, "CONFLICT");
    else if (prior?.matchedRrnHash && (prior.status !== "MATCHED" || !priorRef))
      blockers.set(id, "DISPUTED");
  }

  function decide(
    reg: Registration,
    status: RegistrationDecision["status"],
    reason: string,
    ids: string[],
    extra: Partial<RegistrationDecision> = {},
  ) {
    const old = priorById.get(reg.id);
    // Retain a disputed hash so the credit cannot be reused in a later import.
    const hold =
      status === "AMBIGUOUS" && old?.matchedRrnHash
        ? {
            matchedRrnHash: old.matchedRrnHash,
            amountReceivedPaise: old.amountReceivedPaise ?? 0,
          }
        : {};
    result.decisions.push({
      registrationId: reg.id,
      status,
      reasons: [reason],
      candidateRowIds: ids,
      ...hold,
      ...extra,
    });
  }
  for (const reg of regs.filter((r) => !claims.has(r.id))) {
    const reason = blockers.get(reg.id);
    decide(
      reg,
      reason ? "AMBIGUOUS" : "NO_UTR_PROVIDED",
      reason ?? "EMPTY",
      possible.get(reg.id) ?? [],
    );
  }

  // Resolve each full reference as a unit. Never use the first claimant as a winner.
  const batches = indexBy(
    regs.filter((r) => claims.has(r.id)),
    (r) => claims.get(r.id) ?? "",
  );
  const incompleteRows = indexBy(
    bank.incoming.filter((t) => !t.rrn && t.state === "POSTED"),
    (t) => String(t.amountPaise),
  );
  for (const [rrn, members] of batches) {
    const { credit, net, uncertain, ids } = bank.evidence(rrn);
    const hash = bank.hashes.get(rrn);
    const priorOwners = hash ? (priorByHash.get(hash) ?? []) : [];
    const selected = credit ? byRow.get(rowId(credit)) : undefined;
    const groupIds = members.map((r) => r.id);
    const selectionConflict =
      selected &&
      (selected.length !== 1 ||
        idsKey(selected[0]?.registrationIds ?? []) !== idsKey(groupIds));
    for (const id of ids) reserved.add(id);
    const oldTotal = priorOwners.reduce(
      (n, p) => n + (p.amountReceivedPaise ?? 0),
      0,
    );
    const active: Registration[] = [];
    for (const reg of members) {
      const prior = priorById.get(reg.id);
      const block = blockers.get(reg.id);
      if (
        block ||
        uncertain ||
        selectionConflict ||
        (prior?.matchedRrnHash &&
          (prior.matchedRrnHash !== hash ||
            oldTotal !== net ||
            prior.amountReceivedPaise !== reg.expectedPaise))
      ) {
        decide(reg, "AMBIGUOUS", block ?? "DISPUTED_EVIDENCE", ids);
      } else if (prior?.matchedRrnHash && prior.status === "MATCHED") {
        decide(reg, "MATCHED", "PREVIOUSLY_ALLOCATED", ids, {
          amountReceivedPaise: reg.expectedPaise,
          matchedRrnHash: prior.matchedRrnHash,
          ...(prior.overrideNote && { overrideNote: prior.overrideNote }),
        });
      } else active.push(reg);
    }
    if (!active.length) continue;
    const total = checkedPaise(
      members.reduce((sum, r) => sum + r.expectedPaise, 0),
    );
    const group = members.length > 1;
    const candidate = group && (selected || net === total);
    if (priorOwners.length || (group && !candidate)) {
      for (const reg of active)
        decide(reg, "DUPLICATE_UTR", "SHARED_OR_SPENT", ids);
      continue;
    }
    if (active.length !== members.length) {
      for (const reg of active) decide(reg, "AMBIGUOUS", "GROUP_CONFLICT", ids);
      continue;
    }
    const first = active[0];
    if (!first) continue;
    if (!credit || !hash) {
      const incomplete = (
        incompleteRows.get(String(first.expectedPaise)) ?? []
      ).map(rowId);
      for (const id of incomplete) reserved.add(id);
      decide(
        first,
        incomplete.length ? "AMBIGUOUS" : "UTR_NOT_FOUND",
        incomplete.length ? "MISSING_BANK_REFERENCE" : "ABSENT",
        incomplete,
      );
      continue;
    }
    const transactionId = rowId(credit);
    const shares = members.map((r) => ({
      registrationId: r.id,
      amountPaise: r.expectedPaise,
    }));
    const key = JSON.stringify([transactionId, idsKey(groupIds)]);
    const review = reviews.get(key);
    const warning =
      credit.payerName && nameKey(credit.payerName) !== nameKey(first.name);
    if (!group && net !== total) {
      decide(first, "AMOUNT_MISMATCH", net < total ? "SHORT" : "EXCESS", ids);
      continue;
    }
    if (group || warning) {
      const rejected = members.some((r) => {
        const old = priorById.get(r.id);
        return old?.status === "AMBIGUOUS" && old.overrideNote;
      });
      if (review) reviews.delete(key);
      if (review?.action === "REJECT" || (!review && rejected)) {
        for (const reg of members)
          decide(reg, "AMBIGUOUS", "REJECTED", ids, {
            overrideNote:
              review?.note ?? priorById.get(reg.id)?.overrideNote ?? "",
          });
        continue;
      }
      if (group && !review) {
        const proposal: GroupProposal = {
          registrationIds: groupIds,
          transactionId,
          shares,
          totalPaise: total,
          differencePaise: net - total,
          evidence: selected ? "SELECTED" : "SHARED_REFERENCE",
          explanation:
            (selected ? "Selected group" : "Shared reference") +
            " for " +
            members.length +
            " registrations. Expected " +
            total +
            " paise, difference " +
            (net - total) +
            " paise.",
        };
        result.groups.push(proposal);
        for (const reg of members)
          decide(reg, "GROUP_CANDIDATE", "MANUAL_GROUP", ids, { proposal });
        continue;
      }
      if (!review) {
        decide(first, "NAME_MISMATCH_WARNING", "PAYER_DIFFERS", ids);
        continue;
      }
      if (net !== total) throw new ValidationError("UNBALANCED_GROUP");
    }
    result.allocations.push({ transactionId, shares, matchedRrnHash: hash });
    for (const reg of members)
      decide(reg, "MATCHED", review ? "APPROVED" : "EXACT", ids, {
        amountReceivedPaise: reg.expectedPaise,
        matchedRrnHash: hash,
        ...(review && { overrideNote: review.note }),
      });
  }
  if (reviews.size) throw new ValidationError("STALE_REVIEW");
  for (const row of bank.incoming) {
    const transactionId = rowId(row);
    if (row.state !== "POSTED" || reserved.has(transactionId)) continue;
    if (row.rrn && priorByHash.has(bank.hashes.get(row.rrn) ?? "")) continue;
    if (!row.rrn || bank.evidence(row.rrn).uncertain) {
      result.diagnostics.push({ transactionId, code: "REVIEW_ROW" });
    } else
      result.credits.push({
        transactionId,
        status: "UNCLAIMED_CREDIT",
        reason: "NO_CLAIM",
      });
  }
  result.decisions = sorted(result.decisions, (d) => d.registrationId);
  result.groups = sorted(result.groups, (g) => g.transactionId);
  result.allocations = sorted(result.allocations, (a) => a.transactionId);
  return result;
}
