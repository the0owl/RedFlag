import { describe, it, expect } from "vitest";
import { parseCsv, parseSiteCsv } from "@/lib/admin/csv";

/** Excel's UTF-8 byte-order mark, escaped so it stays visible in this file. */
const BOM = "\uFEFF";

describe("parseCsv", () => {
  it("splits a simple file into records", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([
      { fields: ["a", "b"], line: 1 },
      { fields: ["1", "2"], line: 2 },
    ]);
  });

  it("keeps commas inside quoted fields", () => {
    expect(parseCsv('name,url\n"Acme, Inc.",acme.com')[1].fields).toEqual([
      "Acme, Inc.",
      "acme.com",
    ]);
  });

  it("unescapes a doubled quote inside a quoted field", () => {
    expect(parseCsv('a\n"say ""hi"""')[1].fields).toEqual(['say "hi"']);
  });

  it("keeps a newline inside a quoted field", () => {
    const rows = parseCsv('a,b\n"two\nlines",x\nnext,y');
    expect(rows[1].fields).toEqual(["two\nlines", "x"]);
    // The embedded newline still advances the line counter, so the row after a
    // multi-line cell is reported at its true position in the file.
    expect(rows[2].line).toBe(4);
  });

  it("handles CRLF line endings", () => {
    expect(parseCsv("a,b\r\n1,2\r\n")).toEqual([
      { fields: ["a", "b"], line: 1 },
      { fields: ["1", "2"], line: 2 },
    ]);
  });

  it("strips Excel's UTF-8 BOM from the first field", () => {
    expect(parseCsv(BOM + "name,url")[0].fields[0]).toBe("name");
  });

  it("drops blank lines but keeps line numbers accurate", () => {
    const rows = parseCsv("a\n\n\nb\n");
    expect(rows.map((r) => [r.fields[0], r.line])).toEqual([
      ["a", 1],
      ["b", 4],
    ]);
  });

  it("drops a row whose every field is whitespace", () => {
    expect(parseCsv("a,b\n  ,\t\nc,d").map((r) => r.fields[0])).toEqual([
      "a",
      "c",
    ]);
  });

  it("flushes a final record with no trailing newline", () => {
    expect(parseCsv("a,b\nlast,row")).toHaveLength(2);
  });

  it("returns no records for empty or whitespace-only input", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("\n \n")).toEqual([]);
  });

  it("treats a quote in the middle of a field as data", () => {
    expect(parseCsv('a\n5" nails')[1].fields).toEqual(['5" nails']);
  });

  it("preserves empty fields", () => {
    expect(parseCsv("a,b,c\n1,,3")[1].fields).toEqual(["1", "", "3"]);
  });
});

describe("parseSiteCsv", () => {
  it("reads the documented header spelling", () => {
    const csv = [
      "website name,website URL,website TOS URL",
      "Example,example.com,example.com/terms",
    ].join("\n");
    const result = parseSiteCsv(csv);
    expect(result).toEqual({
      ok: true,
      rows: [
        {
          name: "Example",
          siteUrl: "example.com",
          tosUrl: "example.com/terms",
          line: 2,
        },
      ],
    });
  });

  it("reads terse headers too", () => {
    const result = parseSiteCsv("name,url,tos\nExample,example.com,example.com/tos");
    expect(result.ok && result.rows[0].tosUrl).toBe("example.com/tos");
  });

  it("is insensitive to case, underscores, and trailing colons", () => {
    const result = parseSiteCsv(
      "Site_Name:,Site-URL:,TOS_URL:\nExample,example.com,example.com/terms",
    );
    expect(result.ok && result.rows[0].name).toBe("Example");
  });

  it("does not care about column order", () => {
    const result = parseSiteCsv(
      "tos url,name,url\nexample.com/terms,Example,example.com",
    );
    expect(result.ok && result.rows[0]).toMatchObject({
      name: "Example",
      siteUrl: "example.com",
      tosUrl: "example.com/terms",
    });
  });

  it("ignores columns it doesn't recognize", () => {
    const result = parseSiteCsv(
      "name,notes,url\nExample,added by hand,example.com",
    );
    expect(result.ok && result.rows[0]).toMatchObject({
      name: "Example",
      siteUrl: "example.com",
      tosUrl: "",
    });
  });

  it("treats the ToS column as optional", () => {
    const result = parseSiteCsv("name,url\nExample,example.com");
    expect(result.ok && result.rows[0].tosUrl).toBe("");
  });

  it("trims surrounding whitespace from every cell", () => {
    const result = parseSiteCsv("name,url\n  Example  ,  example.com  ");
    expect(result.ok && result.rows[0]).toMatchObject({
      name: "Example",
      siteUrl: "example.com",
    });
  });

  it("fills in a short row rather than dropping it", () => {
    // Spreadsheets omit trailing empty cells; the row is still importable.
    const result = parseSiteCsv("name,url,tos url\nExample,example.com");
    expect(result.ok && result.rows[0].tosUrl).toBe("");
  });

  it("rejects a file with no header row", () => {
    // Without headers the first site would be imported as column names.
    expect(parseSiteCsv("Example,example.com,example.com/terms")).toEqual({
      ok: false,
      problem: "missingColumns",
    });
  });

  it("rejects a file missing the URL column", () => {
    expect(parseSiteCsv("name,notes\nExample,hello")).toEqual({
      ok: false,
      problem: "missingColumns",
    });
  });

  it("reports an empty file", () => {
    expect(parseSiteCsv("   ")).toEqual({ ok: false, problem: "empty" });
  });

  it("reports a header-only file as empty", () => {
    expect(parseSiteCsv("name,url,tos url\n")).toEqual({
      ok: false,
      problem: "empty",
    });
  });

  it("reads a header row that arrived with a BOM", () => {
    const result = parseSiteCsv(BOM + "name,url\nExample,example.com");
    expect(result.ok).toBe(true);
  });
});
