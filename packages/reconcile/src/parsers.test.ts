import { test, expect } from "vitest";
import { utils, write } from "xlsx";
import { genericParser, parseStatement, sbiParser } from "./parsers";
import { ValidationError } from "./reference";

test("blocks conflicting UPI debit and credit markers", () => {
  expect(() => parse("2026-01-01,200,UPI/DR/012345678901")).toThrow(
    "DIRECTION",
  );
});
test("a Federal export cannot match two amount layouts", () => {
  const text =
    "Transaction Date,Particulars,Reference,Amount,CR/DR,Withdrawal,Deposit\n";
  expect(() =>
    parseStatement({
      sourceId: "test",
      format: "csv",
      bytes: new TextEncoder().encode(text),
    }),
  ).toThrow("MAPPING");
});
test("a custom mapping with a non-comma delimiter handles pending and reversed rows", () => {
  const file = csv(
    "D;Ref;Net;Status;Type;Original;Clock;Payer;VPA\n2026-04-01;012345678901;-200;pending;reversal;123456789012;12:01;Demo;demo@example",
  );
  expect(
    parseStatement({
      ...file,
      delimiter: ";",
      mapping: {
        date: "D",
        amount: "Net",
        reference: "Ref",
        state: "Status",
        kind: "Type",
        originalRrn: "Original",
        time: "Clock",
        payer: "Payer",
        vpa: "VPA",
      },
    })[0],
  ).toMatchObject({
    state: "PENDING",
    direction: "DEBIT",
    kind: "REVERSAL",
    rrn: "012345678901",
    originalRrn: "123456789012",
    time: "12:01",
    payerName: "Demo",
    vpa: "demo@example",
  });
});
import type { StatementFile } from "./table";

const csv = (s: string): StatementFile => ({
  format: "csv",
  sourceId: "local",
  bytes: new TextEncoder().encode(s),
  mapping: { date: "Date", amount: "Amount", narration: "Note" },
});
const head = "Date,Amount,Note\n";
const day = "2026-02-28";
const good = `${day},1,UPI/CR/012345678901`;
const parse = (s: string, opts: Partial<StatementFile> = {}) =>
  parseStatement({ ...csv(head + s), ...opts });
test("BOM, embedded newline, Indian grouping, escaped quotes, header offsets", () => {
  const f = csv(
    '\ufeffExcerpt\r\nDate,Amount,Note\r\n\r\n2024-02-29,"1,20,000.51","two ""lines""\nmore"\r\n',
  );
  expect(parseStatement({ ...f, headerRow: 2 })[0]).toMatchObject({
    amountPaise: 12000051,
    row: 4,
    narration: 'two "lines"\nmore',
    kind: "OTHER",
  });
});
test.each([
  ["bad", "WIDTH"],
  [`${day},2,"oops`, "CSV_QUOTE"],
  [`${day},2,b"`, "CSV_QUOTE"],
  ["2025-02-29,2,test", "DATE"],
  ["01/02/2025,2,test", "DATE_ORDER"],
  [`${day},.25,x`, "MONEY"],
  [`${day},900719925474099.00,x`, "MONEY"],
  [`${day},0.123,x`, "MONEY"],
  [`${day},0,x`, "DIRECTION"],
  ["", "EMPTY"],
])("rejects whole import %s", (s, code) => {
  expect(() => parse(s ? `${good}\n${s}` : s)).toThrowError(code);
});
test("mapping required for unknown layouts and malformed maps", () => {
  const file = csv(head + good);
  expect(genericParser.detect(file)).toBe(1);
  expect(sbiParser.detect(csv("Txn Date,Description\n"))).toBe(0.5);
  expect(sbiParser.detect(file)).toBe(0);
  expect(() =>
    parseStatement({ sourceId: "a", format: "csv", bytes: file.bytes }),
  ).toThrow("MAPPING");
  expect(() =>
    parse(good, { mapping: { date: "Date", amount: "Amount" } }),
  ).toThrow("MAPPING");
  expect(() =>
    parse(good, {
      mapping: { date: "Date", credit: "Amount", narration: "Note" },
    }),
  ).toThrow("MAPPING");
  expect(() =>
    parse(good, {
      mapping: {
        date: "Date",
        amount: "Amount",
        narration: "Note",
        credit: "Note",
      },
    }),
  ).toThrow("MAPPING");
  expect(() => parse(good, { sourceId: " " })).toThrow("SOURCE_ID");
});
test("handles signed amounts and independent date conventions", () => {
  expect(
    parse("12/31/2025,-0.01,refund", { dateConvention: "MDY" })[0],
  ).toMatchObject({
    direction: "DEBIT",
    kind: "REFUND",
    bookingDate: "2025-12-31",
    amountPaise: 1,
  });
  expect(
    parse("30.04.2026,+100,reversal", { dateConvention: "DMY" })[0],
  ).toMatchObject({ kind: "REVERSAL" });
});
test("never echoes private fields on encoding or format failures", () => {
  for (const bytes of [
    Uint8Array.of(255),
    new TextEncoder().encode("%PDF-private"),
  ]) {
    const f = { ...csv(""), bytes };
    expect(genericParser.detect(f)).toBe(0);
    expect(() => genericParser.parse(f)).toThrow(ValidationError);
  }
});
const book = (formula: boolean): StatementFile => {
  const b = utils.book_new(),
    s = utils.aoa_to_sheet([
      ["Date", "Amount", "Note"],
      [day, 200, "Line"],
    ]);
  if (formula) s.B2.f = "100+100";
  utils.book_append_sheet(b, s, "Data");
  return {
    ...csv(""),
    format: "xlsx",
    bytes: new Uint8Array(write(b, { bookType: "xlsx", type: "array" })),
  };
};
test("SheetJS uses only selected data and rejects formula cells and invalid containers", () => {
  expect(() => parseStatement(book(true))).toThrow("UNSAFE_CELL");
  expect(() => parseStatement({ ...book(false), worksheet: "Other" })).toThrow(
    "WORKSHEET",
  );
  expect(() => parse(good, { format: "xlsx" })).toThrow("FORMAT");
  expect(() =>
    parse(good, { format: "xlsx", bytes: Uint8Array.of(80, 75, 3, 4) }),
  ).toThrow(ValidationError);
});
test.each([
  ["Time", "29:00", "TIME"],
  ["State", "unsure", "STATE"],
  ["Kind", "???", "KIND"],
  ["OriginalRrn", "123", "ORIGINAL_RRN"],
  ["Direction", "", "DIRECTION"],
  ["Direction", "OUT", "DIRECTION"],
  ["Reference", "123456789012", "CONFLICTING_RRN"],
])("validates %s", (key, value, code) => {
  const column = key.charAt(0).toLowerCase() + key.slice(1);
  const file = csv(`Date,Amount,Note,${key}\n${good},${value}`);
  expect(() =>
    parseStatement({
      ...file,
      mapping: {
        date: "Date",
        amount: "Amount",
        narration: "Note",
        [column]: key,
      },
    }),
  ).toThrow(code);
});
test("rejects damaged bank references and duplicate headers", () => {
  const file = csv("Date,Amount,Ref\n2026-01-01,100,123456789");
  expect(() =>
    parseStatement({
      ...file,
      mapping: { date: "Date", amount: "Amount", reference: "Ref" },
    }),
  ).toThrow("REFERENCE");
  expect(() =>
    parseStatement(csv(`Date,Amount,Note,Note\n${good},yes`)),
  ).toThrow("MAPPING");
});
