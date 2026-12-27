import { read, utils } from "xlsx";
import { ValidationError } from "./reference";
import type { DateConvention } from "./types";

export interface Columns {
  date: string;
  valueDate?: string;
  time?: string;
  narration?: string;
  reference?: string;
  payer?: string;
  vpa?: string;
  originalRrn?: string;
  credit?: string;
  debit?: string;
  amount?: string;
  direction?: string;
  state?: string;
  kind?: string;
}
export interface StatementFile {
  readonly sourceId: string;
  readonly bytes: Uint8Array;
  readonly format: "csv" | "xlsx";
  readonly worksheet?: string;
  readonly mapping?: Readonly<Columns>;
  readonly dateConvention?: DateConvention;
  readonly delimiter?: "," | ";" | "\t";
  readonly headerRow?: number;
}

// One logical row per record, including quoted multiline fields.
function csv(bytes: Uint8Array, separator: string): string[][] {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ValidationError("ENCODING");
  }
  if (text.startsWith("%PDF") || text.includes("\0"))
    throw new ValidationError("FORMAT");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let state: "plain" | "quoted" | "closed" = "plain";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (state === "quoted") {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else state = "closed";
    } else if (ch === separator || ch === "\r" || ch === "\n") {
      row.push(field);
      state = "plain";
      field = "";
      if (ch !== separator) {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        rows.push(row);
        row = [];
      }
    } else if (state === "closed" || (ch === '"' && field)) {
      throw new ValidationError("CSV_QUOTE", rows.length + 1, row.length + 1);
    } else if (ch === '"') state = "quoted";
    else field += ch;
  }
  if (state === "quoted")
    throw new ValidationError("CSV_QUOTE", rows.length + 1, row.length + 1);
  if (row.length || field || state === "closed") rows.push([...row, field]);
  return rows;
}

function workbook(file: StatementFile): string[][] {
  if (file.bytes[0] !== 80 || file.bytes[1] !== 75)
    throw new ValidationError("FORMAT");
  const book = read(file.bytes, {
    type: "array",
    cellFormula: true,
    cellText: false,
  });
  const name =
    file.worksheet ??
    (book.SheetNames.length === 1 ? book.SheetNames[0] : undefined);
  const sheet = name ? book.Sheets[name] : undefined;
  if (!sheet?.["!ref"]) throw new ValidationError("WORKSHEET");
  const { e } = utils.decode_range(sheet["!ref"]);
  if ((e.c + 1) * (e.r + 1) > 1000000) throw new ValidationError("SHEET_SIZE");
  return Array.from({ length: e.r + 1 }, (_, r) =>
    Array.from({ length: e.c + 1 }, (_, c) => {
      const cell = sheet[utils.encode_cell({ r, c })];
      if (cell?.f || cell?.F || cell?.t === "e")
        throw new ValidationError("UNSAFE_CELL", r + 1, c + 1);
      return String(cell?.v ?? "");
    }),
  );
}

export function readTable(file: StatementFile): string[][] {
  if (!file.sourceId.trim()) throw new ValidationError("SOURCE_ID");
  if (file.format === "csv") return csv(file.bytes, file.delimiter ?? ",");
  if (file.format !== "xlsx") throw new ValidationError("FORMAT");
  try {
    return workbook(file);
  } catch (e) {
    if (e instanceof ValidationError) throw e;
    throw new ValidationError("WORKBOOK");
  }
}

export function dateText(
  raw: string,
  format: DateConvention | undefined,
  row: number,
): string {
  const parts = /^(\d{1,4})([-/.])(\d{1,2})\2(\d{1,4})$/.exec(raw);
  if (!parts) throw new ValidationError("DATE", row);
  const [, first, , middle, last] = parts;
  const order = first?.length === 4 ? "YMD" : format;
  if (!order) throw new ValidationError("DATE_ORDER", row);
  const year = Number(order === "YMD" ? first : last);
  const month = Number(order === "MDY" ? first : middle);
  const day = Number(order === "YMD" ? last : order === "MDY" ? middle : first);
  const max =
    month === 2
      ? year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
        ? 29
        : 28
      : [4, 6, 9, 11].includes(month)
        ? 30
        : 31;
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > max)
    throw new ValidationError("DATE", row);
  return [
    year,
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
}

// Decimal digits are joined before conversion. No rupee arithmetic in binary floats.
function money(raw: string, row: number) {
  if (!raw) return 0;
  const m =
    /^(\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(
      raw,
    );
  if (!m) throw new ValidationError("MONEY", row);
  const amount = Number(
    m[1]?.replaceAll(",", "") + (m[2] ?? "").padEnd(2, "0"),
  );
  if (!Number.isSafeInteger(amount)) throw new ValidationError("MONEY", row);
  return amount;
}

export type Lookup = (key: keyof Columns) => string;
export function payment(get: Lookup, row: number) {
  const raw = get("amount");
  const marker = get("direction").toUpperCase();
  const debit = money(get("debit"), row);
  const credit = money(get("credit"), row);
  const amountPaise = raw
    ? money(raw.replace(/^[+-]/, ""), row)
    : credit || debit;
  const outgoing =
    debit > 0 || raw.startsWith("-") || ["DR", "DEBIT"].includes(marker);
  const incoming =
    credit > 0 || raw.startsWith("+") || ["CR", "CREDIT"].includes(marker);
  if (
    !amountPaise ||
    (outgoing && incoming) ||
    (marker && !["DR", "DEBIT", "CR", "CREDIT"].includes(marker))
  )
    throw new ValidationError("DIRECTION", row);
  const direction = outgoing ? ("DEBIT" as const) : ("CREDIT" as const);
  return { direction, amountPaise };
}
