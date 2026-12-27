import { test, expect } from "vitest";
import fc from "fast-check";
import {
  match,
  rowId,
  type MatchInput,
  type Registration,
  type Transaction,
  type Review,
} from "./index";

const rrn = "001234567890",
  hash = "a".repeat(64);
const payment: Transaction = {
  sourceId: "demo",
  row: 2,
  kind: "PAYMENT",
  direction: "CREDIT",
  state: "POSTED",
  amountPaise: 20000,
  bookingDate: "2026-06-01",
  rrn,
  narration: "",
};
const person: Registration = {
  id: "a",
  name: "Demo",
  eventId: "e",
  claimedUtr: rrn,
  expectedPaise: 20000,
};
const input: MatchInput = {
  eventId: "e",
  registrations: [person],
  transactions: [payment],
  fingerprints: { "demo:2": hash },
  accountConfirmed: true,
  coverageConfirmed: true,
  dateConvention: "DMY",
  window: { start: "2026-06-01", end: "2026-06-30" },
};
const group = { transactionId: "demo:2", registrationIds: ["b", "a"] };
const approval: Review = {
  ...group,
  action: "APPROVE",
  reviewerId: "owner",
  note: "Confirmed seats",
};
const pair = {
  ...input,
  registrations: [person, { ...person, id: "b", claimedUtr: "" }],
  transactions: [{ ...payment, amountPaise: 40000 }],
  selections: [group],
};
const prior = {
  eventId: "e",
  registrationId: "a",
  status: "MATCHED",
  matchedRrnHash: hash,
  amountReceivedPaise: 20000,
} as const;
const status = (opts: Partial<MatchInput>) =>
  match({ ...input, ...opts }).decisions.map((d) => d.status);

test("selected group needs explicit review, even without one member reference", () => {
  expect(status(pair)).toEqual(["GROUP_CANDIDATE", "GROUP_CANDIDATE"]);
  expect(match(pair).allocations).toHaveLength(0);
  const accepted = match({ ...pair, reviews: [approval] });
  expect(accepted.decisions.map((d) => d.status)).toEqual([
    "MATCHED",
    "MATCHED",
  ]);
  expect(accepted.allocations).toHaveLength(1);
  const replay = match({
    ...pair,
    prior: accepted.decisions.map((d) => ({ ...d, eventId: "e" })),
    selections: [],
  });
  expect(replay.allocations).toHaveLength(0);
  expect(replay.decisions.map((d) => d.status)).toEqual(["MATCHED", "MATCHED"]);
  const rejected = match({
    ...pair,
    reviews: [{ ...approval, action: "REJECT" }],
  });
  expect(rejected.decisions.map((d) => d.status)).toEqual([
    "AMBIGUOUS",
    "AMBIGUOUS",
  ]);
  expect(
    status({
      ...pair,
      prior: rejected.decisions.map((d) => ({ ...d, eventId: "e" })),
    }),
  ).toEqual(["AMBIGUOUS", "AMBIGUOUS"]);
});
test("unbalanced selections, stale reviews and blank notes cannot allocate", () => {
  expect(() =>
    match({ ...pair, transactions: [payment], reviews: [approval] }),
  ).toThrow("UNBALANCED_GROUP");
  expect(() => match({ ...input, reviews: [approval] })).toThrow(
    "STALE_REVIEW",
  );
  for (const action of ["APPROVE", "REJECT"] as const)
    expect(() =>
      match({ ...pair, reviews: [{ ...approval, action, note: "   " }] }),
    ).toThrow("INVALID_REVIEW");
  expect(() => match({ ...input, selections: [group] })).toThrow(
    "INVALID_SELECTION",
  );
  expect(status({ ...pair, selections: [group, group] })).toEqual([
    "AMBIGUOUS",
    "AMBIGUOUS",
  ]);
  expect(
    status({
      ...pair,
      registrations: [person, { ...person, id: "b", receiptConflict: true }],
    }),
  ).toEqual(["AMBIGUOUS", "AMBIGUOUS"]);
});
test("prior ownership survives reuse across imports", () => {
  expect(
    status({ prior: [prior], registrations: [person, { ...person, id: "b" }] }),
  ).toEqual(["MATCHED", "DUPLICATE_UTR"]);
  expect(
    status({
      prior: [{ ...prior, eventId: "elsewhere", registrationId: "b" }],
    }),
  ).toEqual(["MATCHED"]);
  expect(
    match({ ...input, prior: [prior], registrations: [] }).credits,
  ).toEqual([]);
  expect(status({ prior: [{ ...prior, status: "AMBIGUOUS" }] })).toEqual([
    "AMBIGUOUS",
  ]);
});
test("override payer warning with named approval, fee disagreement wins", () => {
  const gift = { ...payment, payerName: "Other" };
  expect(
    status({
      transactions: [gift],
      reviews: [{ ...approval, registrationIds: ["a"] }],
    }),
  ).toEqual(["MATCHED"]);
  expect(status({ transactions: [{ ...gift, amountPaise: 50000 }] })).toEqual([
    "AMOUNT_MISMATCH",
  ]);
  expect(status({ transactions: [{ ...gift, payerName: " DeMo " }] })).toEqual([
    "MATCHED",
  ]);
  expect(status({ corrections: { a: "ABC" } })).toEqual(["AMBIGUOUS"]);
  expect(status({ registrations: [{ ...person, claimedUtr: "" }] })).toEqual([
    "NO_UTR_PROVIDED",
  ]);
});
test("confirmed adjustment links change the net, unrelated debits do not", () => {
  const refund: Transaction = {
    ...payment,
    row: 3,
    kind: "REFUND",
    direction: "DEBIT",
  };
  const transactions = [payment, refund];
  expect(status({ transactions })).toEqual(["AMBIGUOUS"]);
  expect(status({ transactions, adjustmentLinks: { "demo:3": rrn } })).toEqual([
    "AMOUNT_MISMATCH",
  ]);
  expect(status({ transactions: [{ ...payment, state: "FAILED" }] })).toEqual([
    "UTR_NOT_FOUND",
  ]);
  const { rrn: _, ...incomplete } = payment;
  expect(
    match({ ...input, transactions: [incomplete], registrations: [] })
      .diagnostics,
  ).toHaveLength(1);
});
test("blocks invalid inputs before allocating", () => {
  const bad: [Partial<MatchInput>, string][] = [
    [{ window: { start: "2026-07-01", end: "2026-06-30" } }, "EVENT_WINDOW"],
    [{ registrations: [person, person] }, "REGISTRATION_SCOPE"],
    [{ transactions: [{ ...payment, rrn: "123" }] }, "INVALID_ROW"],
    [
      { transactions: [payment, { ...payment, amountPaise: 20001 }] },
      "ROW_CONFLICT",
    ],
    [{ transactions: [{ ...payment, amountPaise: 0 }] }, "INVALID_PAISE"],
    [{ prior: [prior, prior] }, "PRIOR_CONFLICT"],
    [{ fingerprints: {} }, "FINGERPRINT"],
    [
      {
        transactions: [payment, { ...payment, row: 3 }],
        fingerprints: { "demo:2": hash, "demo:3": "b".repeat(64) },
      },
      "HASH_CONFLICT",
    ],
  ];
  for (const [opts, code] of bad)
    expect(() => match({ ...input, ...opts })).toThrow(code);
});
test("permutation, uniqueness, conservation and disjoint credit invariants", () => {
  const spec = fc.array(
    fc.record({
      claim: fc.integer({ min: 0, max: 10 }),
      paid: fc.integer({ min: 0, max: 10 }),
      amount: fc.integer({ min: 1, max: 3 }),
      debit: fc.boolean(),
      pending: fc.boolean(),
      order: fc.integer(),
    }),
    { maxLength: 32 },
  );
  fc.assert(
    fc.property(spec, (rows) => {
      const code = (i: number) => String(i).padStart(12, "0");
      const registrations = rows.map((r, i) =>
        Object.freeze({ ...person, id: String(i), claimedUtr: code(r.claim) }),
      );
      const transactions = rows.map(
        (r, i): Transaction =>
          Object.freeze({
            ...payment,
            row: i + 1,
            rrn: code(r.paid),
            amountPaise: r.amount * 20000,
            state: r.pending ? "PENDING" : "POSTED",
            direction: r.debit ? "DEBIT" : "CREDIT",
          }),
      );
      const fingerprints = Object.fromEntries(
        transactions.map((t) => [rowId(t), t.rrn?.padStart(64, "0") ?? ""]),
      );
      const batch = {
        ...input,
        registrations: Object.freeze(registrations),
        transactions: Object.freeze(transactions),
        fingerprints,
      };
      const out = match(batch);
      const order = (i: number) => rows[i]?.order ?? 0;
      const shuffled = {
        ...batch,
        registrations: [...registrations].sort(
          (a, b) => order(+a.id) - order(+b.id),
        ),
        transactions: [...transactions].reverse(),
      };
      expect(match(shuffled)).toEqual(out);
      expect(out.decisions.map((d) => d.registrationId)).toEqual(
        registrations.map((r) => r.id).sort(),
      );
      const used = new Set(out.allocations.map((a) => a.transactionId));
      expect(used.size).toBe(out.allocations.length);
      expect(out.credits.every((c) => !used.has(c.transactionId))).toBe(true);
      expect(out.allocations.length).toBe(
        out.decisions.filter((d) => d.status === "MATCHED").length,
      );
      for (const a of out.allocations) {
        const t = transactions.find((r) => rowId(r) === a.transactionId);
        expect(t).toMatchObject({
          state: "POSTED",
          direction: "CREDIT",
          amountPaise: a.shares[0]?.amountPaise,
        });
        expect(a.shares.length).toBe(1);
      }
    }),
    { seed: 20261226, numRuns: 300 },
  );
});
test("approved groups conserve every paise across permutations", () => {
  fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 1, max: 100000 }), {
        minLength: 2,
        maxLength: 12,
      }),
      (fees) => {
        const registrations = fees.map((expectedPaise, i) => ({
          ...person,
          id: String(i),
          expectedPaise,
        }));
        const total = fees.reduce((a, b) => a + b, 0);
        const data = {
          ...input,
          registrations,
          transactions: [{ ...payment, amountPaise: total }],
        };
        expect(match(data).allocations).toHaveLength(0);
        const [only] = match({
          ...data,
          reviews: [
            {
              ...approval,
              registrationIds: registrations.map((r) => r.id).reverse(),
            },
          ],
        }).allocations;
        expect(only?.shares.reduce((n, s) => n + s.amountPaise, 0)).toBe(total);
      },
    ),
    { seed: 20261227, numRuns: 100 },
  );
});
