import { readFileSync } from "node:fs";
import { test, expect } from "vitest";
import {
  genericParser,
  sbiParser,
  hdfcParser,
  federalParser,
  parseStatement,
  match,
  ValidationError,
  type MatchInput,
  type StatementFile,
  type Transaction,
} from "./index";
import expected from "../fixtures/synthetic/expected-results.json";
import cases from "../fixtures/synthetic/scenarios.json";

const read = (file: string) =>
  readFileSync(new URL(`../fixtures/synthetic/${file}`, import.meta.url));
interface Golden {
  options: Omit<StatementFile, "bytes">;
  confidence: number;
  error?: string;
  row?: number;
  transactions?: Transaction[];
}

for (const parser of [genericParser, sbiParser, hdfcParser, federalParser]) {
  for (const extension of parser === genericParser
    ? ["csv", "xlsx"]
    : ["csv"]) {
    for (const example of ["leading-zero", "bad-amount"]) {
      const file = `${parser.id}/${example}.${extension}`;
      test(file, () => {
        const golden: Golden = JSON.parse(
          read(`${file}.expected.json`).toString(),
        );
        const statement = {
          ...golden.options,
          bytes: new Uint8Array(read(file)),
        };
        expect(parser.detect(statement)).toBe(golden.confidence);
        if (golden.error) {
          expect(() => parser.parse(statement)).toThrow(
            expect.objectContaining({ code: golden.error, row: golden.row }),
          );
        } else {
          expect(parser.parse(statement)).toEqual(golden.transactions);
          expect(parseStatement(statement)).toEqual(golden.transactions);
        }
      });
    }
  }
}

test("detector ties require an explicit mapping", () => {
  const header = ["sbi", "hdfc"]
    .map((p) => read(`${p}/leading-zero.csv`).toString().split(/\r?\n/)[0])
    .join(",");
  const bytes = new TextEncoder().encode(header);
  const file = { sourceId: "tie", bytes, format: "csv" as const };
  expect(sbiParser.detect(file)).toBe(1);
  expect(hdfcParser.detect(file)).toBe(1);
  expect(() => parseStatement(file)).toThrow("MAPPING");
  expect(() =>
    parseStatement({ ...file, bytes: read("generic/leading-zero.csv") }),
  ).toThrow(ValidationError);
});

test("all thirty Stage 1 examples have independently specified expectations", () => {
  expect(Object.keys(cases)).toEqual(Object.keys(expected));
  expect(Object.keys(cases).map((label) => Number(label.slice(0, 2)))).toEqual(
    Array.from({ length: 30 }, (_, i) => i + 1),
  );
});

test.each(Object.keys(cases) as (keyof typeof cases)[])(
  "Stage 1 %s",
  (label) => {
    const input = cases[label] as MatchInput;
    const out = match(input);
    expect([...out.decisions, ...out.credits].map((d) => d.status)).toEqual(
      expected[label],
    );
    expect(out.decisions).toHaveLength(input.registrations.length);
    expect(
      match({
        ...input,
        registrations: [...input.registrations].reverse(),
        transactions: [...input.transactions].reverse(),
      }),
    ).toEqual(out);
    if (label === "25 remapped bank") {
      const data: Golden = JSON.parse(
        read("generic/leading-zero.csv.expected.json").toString(),
      );
      const transactions = parseStatement({
        ...data.options,
        bytes: read("generic/leading-zero.csv"),
      });
      expect(match({ ...input, transactions })).toEqual(out);
    }
  },
);
