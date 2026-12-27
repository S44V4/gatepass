// Synthetic only. Expected statuses and bank rows are defined here, never by
// calling the engine being tested. Run from the workspace root with Node 24.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import type {
  MatchInput,
  MatchStatus,
  Registration,
  Transaction,
} from "../packages/reconcile/src/types";

const root = "packages/reconcile/fixtures/synthetic";
const requireReconcile = createRequire(
  new URL("../packages/reconcile/package.json", import.meta.url),
);
const xlsx = requireReconcile("xlsx");
let seed = Number(process.argv[2] ?? 260617);
if (!Number.isSafeInteger(seed)) throw Error("Pass an integer seed");
function random(n: number) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed % n;
}
const rrn = `0${String(random(1000000000)).padStart(9, "0")}11`;
const other = `${rrn.slice(0, -2)}12`;
const name =
  ["Asha Demo", "Nila Sample", "Arun Example"][random(3)] ?? "Student Example";
const vpa = `student${random(500)}@example`;
const day = "2026-07-01";
const reg: Registration = {
  id: "r1",
  eventId: "club",
  name,
  claimedUtr: rrn,
  expectedPaise: 20000,
};
const credit: Transaction = {
  sourceId: "demo",
  row: 2,
  bookingDate: day,
  direction: "CREDIT",
  amountPaise: 20000,
  kind: "PAYMENT",
  state: "POSTED",
  rrn,
  payerName: name,
  vpa,
  narration: ["UPI", "CR", rrn, name, "DEMO", vpa].join("/"),
};
const second: Transaction = {
  ...credit,
  row: 3,
  rrn: other,
  narration: credit.narration.replace(rrn, other),
};
const refund: Transaction = {
  ...second,
  direction: "DEBIT",
  kind: "REFUND",
  originalRrn: rrn,
  narration: "UPI REFUND",
  amountPaise: 5000,
};
const another = { ...reg, id: "r2", name: "Beena Sample" };
const hash = (s: string) =>
  createHash("sha256").update(Buffer.alloc(32, 7)).update(s).digest("hex");
const scenarios: Record<string, MatchInput> = {};
const expected: Record<string, MatchStatus[]> = {};
function sample(
  label: string,
  out: MatchStatus[],
  opts: Partial<MatchInput> = {},
) {
  const transactions = opts.transactions ?? [credit];
  const fingerprints = Object.fromEntries(
    transactions.map((t) => [`${t.sourceId}:${t.row}`, hash(t.rrn ?? "")]),
  );
  scenarios[label] = {
    eventId: "club",
    window: { start: day, end: "2026-07-31" },
    dateConvention: "DMY",
    accountConfirmed: true,
    coverageConfirmed: true,
    registrations: [reg],
    transactions,
    fingerprints,
    ...opts,
  };
  expected[label] = out;
}
const ambiguous: MatchStatus[] = ["AMBIGUOUS"];
const wrong: MatchStatus[] = ["AMOUNT_MISMATCH"];
const yes: MatchStatus[] = ["MATCHED"];
const none: MatchStatus[] = ["UTR_NOT_FOUND"];
sample("01 duplicate UTR", ["DUPLICATE_UTR", "DUPLICATE_UTR"], {
  registrations: [reg, another],
});
sample("02 possible correction", ambiguous, {
  registrations: [{ ...reg, duplicatePerson: true }],
});
sample("03 separated digits", yes, {
  registrations: [
    {
      ...reg,
      claimedUtr: [rrn.slice(0, 4), rrn.slice(4, 8), rrn.slice(8)].join(" "),
    },
  ],
});
sample("04 prefix", ambiguous, {
  registrations: [{ ...reg, claimedUtr: rrn.slice(0, 9) }],
});
sample("05 missing claim", ["NO_UTR_PROVIDED", "UNCLAIMED_CREDIT"], {
  registrations: [{ ...reg, claimedUtr: "" }],
});
sample("06 family payment", ["NAME_MISMATCH_WARNING"], {
  registrations: [{ ...reg, name: "Friend Example" }],
});
const twins = [reg, { ...reg, id: "r2", claimedUtr: other }];
sample("07 same name", ["MATCHED", "MATCHED"], {
  registrations: twins,
  transactions: [credit, second],
});
sample("08 screenshot without receipt", none, { transactions: [] });
sample("09 disputed receipt", ambiguous, {
  registrations: [{ ...reg, receiptConflict: true }],
});
sample("10 partial", wrong, {
  transactions: [{ ...credit, amountPaise: 15000 }],
});
sample("11 excess", wrong, {
  transactions: [{ ...credit, amountPaise: 25000 }],
});
sample("12 split", ["AMOUNT_MISMATCH", "UNCLAIMED_CREDIT"], {
  transactions: [credit, second].map((t) => ({ ...t, amountPaise: 10000 })),
});
sample("13 group", ["GROUP_CANDIDATE", "GROUP_CANDIDATE", "GROUP_CANDIDATE"], {
  transactions: [{ ...credit, amountPaise: 60000 }],
  registrations: [reg, another, { ...reg, id: "r3", name: "Dev Sample" }],
});
sample("14 paid twice", ["MATCHED", "UNCLAIMED_CREDIT"], {
  transactions: [credit, second],
});
sample("15 seconds apart", ["MATCHED", "MATCHED"], {
  transactions: [
    { ...credit, time: "11:00:00" },
    { ...second, time: "11:00:02" },
  ],
  registrations: twins,
});
sample("16 concession", yes, {
  registrations: [{ ...reg, expectedPaise: 12000 }],
  transactions: [{ ...credit, amountPaise: 12000 }],
});
sample("17 missing payment", none, { transactions: [] });
sample("18 unregistered", ["UNCLAIMED_CREDIT"], { registrations: [] });
sample("19 partial refund", wrong, { transactions: [credit, refund] });
sample("20 unrelated debit", yes, {
  transactions: [credit, { ...second, direction: "DEBIT" }],
});
sample("21 previous day", ambiguous, {
  transactions: [{ ...credit, bookingDate: "2026-06-30" }],
  coverageConfirmed: false,
});
sample("22 value date boundary", ambiguous, {
  transactions: [{ ...credit, valueDate: "2026-06-30", time: "00:01" }],
});
sample("23 pending", ambiguous, {
  transactions: [{ ...credit, state: "PENDING" }],
});
sample("24 wrong account", ambiguous, { accountConfirmed: false });
sample("25 remapped bank", yes, {
  transactions: [{ ...credit, sourceId: "generic" }],
});
const { rrn: omitted, ...truncated } = credit;
sample("26 truncated", ambiguous, {
  transactions: [{ ...truncated, narration: `UPI/CR/${omitted?.slice(0, 9)}` }],
});
sample("27 overlap", yes, { transactions: [credit, { ...credit }] });
sample("28 competing rows", ambiguous, {
  transactions: [credit, { ...credit, row: 3 }],
});
sample("29 incomplete range", ambiguous, {
  coverageConfirmed: false,
  transactions: [],
});
sample("30 later reversal", ambiguous, {
  transactions: [credit, { ...refund, kind: "REVERSAL", amountPaise: 20000 }],
  prior: [
    {
      registrationId: reg.id,
      eventId: "club",
      status: "MATCHED",
      matchedRrnHash: hash(rrn),
      amountReceivedPaise: 20000,
    },
  ],
});

const json = (file: string, value: unknown) =>
  writeFileSync(join(root, file), `${JSON.stringify(value, null, 2)}\n`);
mkdirSync(root, { recursive: true });
json("scenarios.json", scenarios);
json("expected-results.json", expected);

const mapping = {
  date: "Posted",
  narration: "Details",
  amount: "Amount",
  reference: "Reference",
  direction: "Side",
};
const profiles = {
  generic: {
    header: ["Posted", "Details", "Amount", "Reference", "Side"],
    cells: [day, credit.narration, "200.00", rrn, "CR"],
  },
  sbi: {
    header: [
      "Txn Date",
      "Value Date",
      "Description",
      "Ref No./Cheque No.",
      "Debit",
      "Credit",
      "Balance",
    ],
    cells: [
      "01/07/2026",
      "01/07/2026",
      credit.narration,
      rrn,
      "",
      "200.00",
      "1,00,200.00",
    ],
  },
  hdfc: {
    header: [
      "Date",
      "Narration",
      "Chq./Ref.No.",
      "Value Dt",
      "Withdrawal Amt.",
      "Deposit Amt.",
    ],
    cells: [
      "01/07/2026",
      ["UPI", name, vpa, "HDFC0000", rrn, "FEE"].join("-"),
      rrn,
      "01/07/2026",
      "",
      "200.00",
    ],
  },
  federal: {
    header: ["Transaction Date", "Particulars", "Reference", "Amount", "CR/DR"],
    cells: [day, ["UPI", "P2A", rrn, name, vpa].join("/"), rrn, "200.00", "CR"],
  },
};
for (const [id, { header, cells }] of Object.entries(profiles)) {
  mkdirSync(join(root, id), { recursive: true });
  for (const format of id === "generic" ? ["csv", "xlsx"] : ["csv"]) {
    for (const invalid of [false, true]) {
      const base = `${id}/${invalid ? "bad-amount" : "leading-zero"}.${format}`;
      const data = [
        header,
        cells.map((x) => (invalid && x === "200.00" ? "200.009" : x)),
      ];
      if (format === "csv") {
        const rows = data.map((row) =>
          row.map((s) => (s.includes(",") ? `"${s}"` : s)).join(","),
        );
        writeFileSync(join(root, base), `${rows.join("\n")}\n`);
      } else {
        const book = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(
          book,
          xlsx.utils.aoa_to_sheet(data),
          "Credits",
        );
        writeFileSync(
          join(root, base),
          xlsx.write(book, { bookType: "xlsx", type: "buffer" }),
        );
      }
      const options = {
        sourceId: id,
        format,
        dateConvention: "DMY",
        ...(id === "generic" && { mapping }),
        ...(format === "xlsx" && { worksheet: "Credits" }),
      };
      const canonical = {
        ...credit,
        sourceId: id,
        narration: cells[id === "sbi" ? 2 : 1],
        ...((id === "sbi" || id === "hdfc") && { valueDate: day }),
      };
      json(`${base}.expected.json`, {
        options,
        confidence: 1,
        ...(invalid
          ? { error: "MONEY", row: 2 }
          : { transactions: [canonical] }),
      });
    }
  }
}
