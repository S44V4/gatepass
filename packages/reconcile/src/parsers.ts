import { normalizeUtr, parseNarration, ValidationError } from "./reference";
import {
  dateText,
  payment,
  readTable,
  type Columns,
  type StatementFile,
  type Lookup,
} from "./table";
import type { Transaction } from "./types";

export interface StatementParser {
  readonly id: string;
  detect(file: StatementFile): 0 | 0.5 | 1;
  parse(file: StatementFile): Transaction[];
}

const sbi: Columns = {
  date: "Txn Date",
  valueDate: "Value Date",
  narration: "Description",
  reference: "Ref No./Cheque No.",
  debit: "Debit",
  credit: "Credit",
};
const hdfc: Columns = {
  date: "Date",
  narration: "Narration",
  reference: "Chq./Ref.No.",
  valueDate: "Value Dt",
  debit: "Withdrawal Amt.",
  credit: "Deposit Amt.",
};
const federal = {
  date: "Transaction Date",
  narration: "Particulars",
  reference: "Reference",
};
const normal = (s: string) => s.trim().toLowerCase().replace(/[\s.]/g, "");

function locate(
  rows: string[][],
  mappings: readonly Columns[],
  headerRow?: number,
) {
  let match: { i: number; keys: string[]; mapping: Columns } | undefined;
  for (const [i, header] of rows.entries()) {
    if (headerRow !== undefined && i + 1 !== headerRow) continue;
    const keys = header.map(normal);
    for (const mapping of mappings) {
      const wanted = Object.values(mapping).map(normal);
      if (
        wanted.length !== new Set(wanted).size ||
        wanted.some(
          (k) =>
            !k ||
            keys.indexOf(k) < 0 ||
            keys.lastIndexOf(k) !== keys.indexOf(k),
        )
      )
        continue;
      if (match) throw new ValidationError("MAPPING");
      match = { i, keys, mapping };
    }
  }
  return match;
}
function validMap(m: Columns) {
  if (!m.date || !(m.reference || m.narration)) return false;
  if (m.amount) return !m.credit && !m.debit;
  return Boolean(m.debit && m.credit && !m.direction);
}

function parseRow(get: Lookup, file: StatementFile, row: number): Transaction {
  const date = (s: string) => dateText(s, file.dateConvention, row);
  const narration = get("narration");
  const parsed = parseNarration(narration);
  const reference = normalizeUtr(get("reference"));
  if (reference.kind !== "valid" && reference.kind !== "blank" && !parsed.rrn)
    throw new ValidationError("REFERENCE", row);
  if (reference.kind === "valid" && parsed.rrn && parsed.rrn !== reference.rrn)
    throw new ValidationError("CONFLICTING_RRN", row);
  const rrn = reference.kind === "valid" ? reference.rrn : parsed.rrn;
  const payerName = get("payer") || parsed.payerName;
  const vpa = get("vpa") || parsed.vpa;
  const originalRrn = get("originalRrn");
  if (originalRrn && !/^\d{12}$/.test(originalRrn))
    throw new ValidationError("ORIGINAL_RRN", row);
  const value = get("valueDate");
  const time = get("time");
  if (time && !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time))
    throw new ValidationError("TIME", row);
  const state = get("state").toUpperCase() || "POSTED";
  if (state !== "POSTED" && state !== "PENDING" && state !== "FAILED")
    throw new ValidationError("STATE", row);
  const kind =
    get("kind").toUpperCase() ||
    (/\b(?:REVERSAL|REVERSED|REV)\b/i.test(narration)
      ? "REVERSAL"
      : /\bREFUND\b/i.test(narration)
        ? "REFUND"
        : rrn || /\bUPI\b/i.test(narration)
          ? "PAYMENT"
          : "OTHER");
  if (
    kind !== "PAYMENT" &&
    kind !== "REVERSAL" &&
    kind !== "REFUND" &&
    kind !== "OTHER"
  )
    throw new ValidationError("KIND", row);
  const transfer = payment(get, row);
  const marker = /\bUPI[/-](CR|DR)[/-]/i.exec(narration)?.[1]?.toUpperCase();
  if (marker && (marker === "CR") !== (transfer.direction === "CREDIT"))
    throw new ValidationError("DIRECTION", row);
  return {
    sourceId: file.sourceId,
    row,
    bookingDate: date(get("date")),
    narration,
    kind,
    state,
    ...transfer,
    ...(value && { valueDate: date(value) }),
    ...(time && { time }),
    ...(rrn && { rrn }),
    ...(payerName && { payerName }),
    ...(vpa && { vpa }),
    ...(originalRrn && { originalRrn }),
  };
}

function parseRows(
  file: StatementFile,
  rows: string[][],
  layouts: Columns[],
): Transaction[] {
  const found = locate(rows, layouts, file.headerRow);
  if (!found) throw new ValidationError("MAPPING");
  const { keys, i, mapping } = found;
  const transactions: Transaction[] = [];
  for (let n = i + 1; n < rows.length; n++) {
    const cells = rows[n];
    if (!cells?.some((s) => s.trim())) continue;
    if (cells.length !== keys.length) throw new ValidationError("WIDTH", n + 1);
    const get: Lookup = (key) =>
      mapping[key]
        ? (cells[keys.indexOf(normal(mapping[key]))]?.trim() ?? "")
        : "";
    if (mapping.direction && !get("direction"))
      throw new ValidationError("DIRECTION", n + 1);
    transactions.push(parseRow(get, file, n + 1));
  }
  if (!transactions.length) throw new ValidationError("EMPTY");
  return transactions;
}

function profile(id: string, layouts: Columns[]): StatementParser {
  const mappings = (f: StatementFile) =>
    id === "generic"
      ? f.mapping && validMap(f.mapping)
        ? [f.mapping]
        : []
      : layouts;
  return {
    id,
    detect(file) {
      try {
        const rows = readTable(file);
        const choices = mappings(file);
        if (locate(rows, choices, file.headerRow)) return 1;
        const hints = choices
          .flatMap((m) => [m.date, m.narration ?? ""])
          .map(normal);
        return rows.some((row) =>
          row.some((s) => s.trim() && hints.includes(normal(s))),
        )
          ? 0.5
          : 0;
      } catch {
        return 0;
      }
    },
    parse(file) {
      return parseRows(file, readTable(file), mappings(file));
    },
  };
}

export const genericParser = profile("generic", []);
export const sbiParser = profile("sbi", [sbi]);
export const hdfcParser = profile("hdfc", [hdfc]);
const federalLayouts = [
  { ...federal, amount: "Amount", direction: "CR/DR" },
  { ...federal, debit: "Withdrawal", credit: "Deposit" },
];
export const federalParser = profile("federal", federalLayouts);
export function parseStatement(file: StatementFile) {
  if (file.mapping) return genericParser.parse(file);
  return parseRows(file, readTable(file), [sbi, hdfc, ...federalLayouts]);
}
