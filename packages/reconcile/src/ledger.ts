import { checkedPaise, ValidationError } from "./reference";
import type { MatchInput, Transaction } from "./types";
import { dateText } from "./table";

export const rowId = (t: Transaction) => `${t.sourceId}:${t.row}`;
export const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const sorted = <T>(items: readonly T[], key: (item: T) => string) =>
  [...items].sort((a, b) => compare(key(a), key(b)));
export function indexBy<T>(items: readonly T[], key: (item: T) => string) {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const bucket = out.get(k);
    if (bucket) bucket.push(item);
    else out.set(k, [item]);
  }
  return out;
}

export function statement(input: MatchInput) {
  const { start, end } = input.window;
  if (
    !input.eventId ||
    dateText(start, "YMD", 0) !== start ||
    dateText(end, "YMD", 0) !== end ||
    start > end
  )
    throw new ValidationError("EVENT_WINDOW");
  const rows = new Map<string, Transaction>();
  const hashes = new Map<string, string>();
  const references = new Map<string, string>();
  const adjustments = new Map<string, Transaction[]>();
  const unresolved = new Set<string>();
  for (const t of input.transactions) {
    checkedPaise(t.amountPaise);
    if (
      !t.sourceId ||
      !Number.isSafeInteger(t.row) ||
      t.row < 1 ||
      dateText(t.bookingDate, "YMD", t.row) !== t.bookingDate ||
      (t.valueDate && dateText(t.valueDate, "YMD", t.row) !== t.valueDate) ||
      [t.rrn, t.originalRrn].some(
        (ref) => ref !== undefined && !/^\d{12}$/.test(ref),
      )
    )
      throw new ValidationError("INVALID_ROW", t.row);
    const id = rowId(t);
    const prior = rows.get(id);
    // Only identical source+row identities prove an overlap.
    if (prior) {
      const keys = new Set([
        ...Object.keys(prior),
        ...Object.keys(t),
      ] as (keyof Transaction)[]);
      if ([...keys].some((k) => prior[k] !== t[k]))
        throw new ValidationError("ROW_CONFLICT", t.row);
      continue;
    }
    rows.set(id, t);
    if (t.state === "FAILED") continue;
    if (t.kind === "REFUND" || t.kind === "REVERSAL") {
      const linked = input.adjustmentLinks?.[id] ?? t.originalRrn;
      if (linked && t.direction === "DEBIT" && t.state === "POSTED") {
        const previous = adjustments.get(linked) ?? [];
        previous.push(t);
        adjustments.set(linked, previous);
      } else if (linked || t.rrn) unresolved.add(linked || t.rrn || "");
    }
    if (
      !t.rrn ||
      t.direction !== "CREDIT" ||
      t.kind !== "PAYMENT" ||
      t.state !== "POSTED"
    )
      continue;
    const hash = input.fingerprints[id];
    if (!hash || !/^[a-f0-9]{64}$/.test(hash))
      throw new ValidationError("FINGERPRINT", t.row);
    if (
      (hashes.has(t.rrn) && hashes.get(t.rrn) !== hash) ||
      (references.has(hash) && references.get(hash) !== t.rrn)
    )
      throw new ValidationError("HASH_CONFLICT", t.row);
    hashes.set(t.rrn, hash);
    references.set(hash, t.rrn);
  }
  const incoming = sorted(
    [...rows.values()].filter(
      (t) =>
        t.direction === "CREDIT" &&
        t.kind === "PAYMENT" &&
        t.state !== "FAILED",
    ),
    rowId,
  );
  const payments = indexBy(incoming, (t) => t.rrn ?? "");
  function evidence(rrn: string) {
    const candidates = payments.get(rrn) ?? [];
    const [credit] = candidates;
    const deductions = adjustments.get(rrn) ?? [];
    const net =
      (credit?.amountPaise ?? 0) -
      deductions.reduce((sum, t) => sum + t.amountPaise, 0);
    const uncertain =
      candidates.length > 1 ||
      credit?.state === "PENDING" ||
      unresolved.has(rrn) ||
      net < 0 ||
      (credit &&
        [credit.bookingDate, credit.valueDate].some(
          (d) => d && (d < start || d > end),
        ));
    return {
      credit,
      net,
      uncertain,
      ids: [...candidates, ...deductions].map(rowId).sort(),
    };
  }
  return { rows, incoming, hashes, references, evidence };
}
