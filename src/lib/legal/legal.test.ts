import { describe, expect, it } from "vitest";

import { FREE_CREDITS_DEFAULT, PRO_PRICE_DISPLAY } from "@/lib/env";
import {
  LEGAL_CONTACT,
  LEGAL_EMAILS,
  LEGAL_UPDATED,
  LEGAL_UPDATED_ISO,
  LIABILITY_CAP,
} from "@/lib/legal/config";
import { LEGAL_DOC_ORDER, LEGAL_DOC_PATHS, allLegalDocs, getLegalDoc } from "@/lib/legal";
import type { LegalDoc } from "@/lib/legal/types";
import type { Locale } from "@/lib/types";

/**
 * Structural invariants for the legal documents.
 *
 * These are not style tests. Each one guards a defect that would be visible on
 * a published legal page: a dead anchor, a document that says a price we don't
 * charge, an unreachable contact address, or a cross-reference to a section
 * number that moved.
 */

const DOCS = allLegalDocs();

/** Every string a reader can see, in reading order. */
function proseOf(doc: LegalDoc): string[] {
  const out: string[] = [doc.title, doc.summary, doc.updated];
  for (const section of doc.sections) {
    out.push(section.title);
    for (const block of section.blocks) {
      switch (block.kind) {
        case "p":
        case "subheading":
          out.push(block.text);
          break;
        case "list":
          out.push(...block.items);
          break;
        case "callout":
          out.push(block.title, block.text);
          break;
        case "table":
          out.push(...block.head, ...block.rows.flat());
          break;
      }
    }
  }
  return out;
}

function describeDoc(doc: LegalDoc, locale: Locale): string {
  return `${doc.id}.${locale}`;
}

describe("legal docs — registry", () => {
  it("exposes exactly the three documents, in display order", () => {
    expect(LEGAL_DOC_ORDER).toEqual(["terms", "privacy", "refunds"]);
    expect(Object.keys(LEGAL_DOC_PATHS).sort()).toEqual([...LEGAL_DOC_ORDER].sort());
  });

  it("gives every document a route starting with a single slash", () => {
    for (const path of Object.values(LEGAL_DOC_PATHS)) {
      expect(path).toMatch(/^\/[a-z-]+$/);
    }
  });

  it("returns six documents — three ids in two locales", () => {
    expect(DOCS).toHaveLength(6);
  });

  it("returns a document whose id matches the one requested", () => {
    for (const { id, locale } of DOCS) {
      expect(getLegalDoc(id, locale).id).toBe(id);
    }
  });

  it("falls back to English for an unknown locale instead of returning nothing", () => {
    const doc = getLegalDoc("terms", "de" as Locale);
    expect(doc).toBeDefined();
    expect(doc.title).toBe(getLegalDoc("terms", "en").title);
  });
});

describe("legal docs — anchors", () => {
  for (const { doc, locale } of DOCS) {
    const label = describeDoc(doc, locale);

    it(`${label}: section ids are unique`, () => {
      const ids = doc.sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it(`${label}: section ids are URL-safe`, () => {
      for (const section of doc.sections) {
        expect(section.id).toMatch(/^[a-z][a-z0-9-]*$/);
      }
    });

    it(`${label}: every section has a title and at least one block`, () => {
      expect(doc.sections.length).toBeGreaterThan(0);
      for (const section of doc.sections) {
        expect(section.title.trim()).not.toBe("");
        expect(section.blocks.length).toBeGreaterThan(0);
      }
    });

    it(`${label}: each section title is numbered by its position`, () => {
      doc.sections.forEach((section, i) => {
        expect(section.title.startsWith(`${i + 1}. `)).toBe(true);
      });
    });
  }
});

describe("legal docs — translations stay aligned", () => {
  for (const id of LEGAL_DOC_ORDER) {
    it(`${id}: English and Arabic have the same section ids in the same order`, () => {
      const en = getLegalDoc(id, "en").sections.map((s) => s.id);
      const ar = getLegalDoc(id, "ar").sections.map((s) => s.id);
      expect(ar).toEqual(en);
    });

    it(`${id}: English and Arabic have the same block kinds in the same order`, () => {
      const kinds = (locale: Locale) =>
        getLegalDoc(id, locale).sections.map((s) => s.blocks.map((b) => b.kind).join(","));
      expect(kinds("ar")).toEqual(kinds("en"));
    });

    it(`${id}: matching tables have the same shape in both locales`, () => {
      const shapes = (locale: Locale) =>
        getLegalDoc(id, locale)
          .sections.flatMap((s) => s.blocks)
          .filter((b) => b.kind === "table")
          .map((b) => (b.kind === "table" ? `${b.head.length}x${b.rows.length}` : ""));
      expect(shapes("ar")).toEqual(shapes("en"));
    });
  }
});

describe("legal docs — tables are well formed", () => {
  for (const { doc, locale } of DOCS) {
    it(`${describeDoc(doc, locale)}: every row has one cell per column`, () => {
      for (const section of doc.sections) {
        for (const block of section.blocks) {
          if (block.kind !== "table") continue;
          expect(block.head.length).toBeGreaterThan(1);
          expect(block.rows.length).toBeGreaterThan(0);
          for (const row of block.rows) {
            expect(row).toHaveLength(block.head.length);
          }
        }
      }
    });
  }
});

describe("legal docs — no unfinished or broken text", () => {
  const placeholder = /\b(TBD|TODO|FIXME|XXX|PLACEHOLDER|Lorem ipsum)\b|\[insert/i;
  const brokenInterpolation = /\bundefined\b|\bNaN\b|\[object |\$\{/;

  for (const { doc, locale } of DOCS) {
    const label = describeDoc(doc, locale);

    it(`${label}: contains no placeholders`, () => {
      for (const text of proseOf(doc)) {
        expect(text, text).not.toMatch(placeholder);
      }
    });

    it(`${label}: contains no failed interpolation`, () => {
      for (const text of proseOf(doc)) {
        expect(text, text).not.toMatch(brokenInterpolation);
      }
    });

    it(`${label}: has no empty or padded strings`, () => {
      for (const text of proseOf(doc)) {
        expect(text.trim()).not.toBe("");
        expect(text).toBe(text.trim());
      }
    });

    it(`${label}: has no U+FFFD replacement characters`, () => {
      for (const text of proseOf(doc)) {
        expect(text, text).not.toMatch(/�/);
      }
    });
  }
});

describe("legal docs — contact addresses", () => {
  const emailPattern = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

  for (const { doc, locale } of DOCS) {
    it(`${describeDoc(doc, locale)}: prints no address outside LEGAL_CONTACT`, () => {
      for (const text of proseOf(doc)) {
        for (const found of text.match(emailPattern) ?? []) {
          expect(LEGAL_EMAILS, `unexpected address in: ${text}`).toContain(found);
        }
      }
    });
  }

  for (const locale of ["en", "ar"] as const) {
    it(`${locale}: every contact address we publish appears in at least one document`, () => {
      const corpus = LEGAL_DOC_ORDER.flatMap((id) => proseOf(getLegalDoc(id, locale))).join("\n");
      for (const address of Object.values(LEGAL_CONTACT)) {
        expect(corpus, `${address} is never shown to the reader`).toContain(address);
      }
    });
  }
});

describe("legal docs — commercial facts match the product", () => {
  const allowedMoney = new Set([PRO_PRICE_DISPLAY, LIABILITY_CAP.en, LIABILITY_CAP.ar]);
  const moneyPattern = /(?:US)?\$\s?[\d,]+(?:\.\d+)?/g;

  for (const { doc, locale } of DOCS) {
    it(`${describeDoc(doc, locale)}: states no amount other than the configured ones`, () => {
      for (const text of proseOf(doc)) {
        for (const found of text.match(moneyPattern) ?? []) {
          const normalized = found.replace(/^US/, "");
          const permitted = [...allowedMoney].some(
            (amount) => amount === found || amount.replace(/^US/, "") === normalized,
          );
          expect(permitted, `unexpected amount "${found}" in: ${text}`).toBe(true);
        }
      }
    });
  }

  it("quotes the Pro price from env, in both locales of both commercial documents", () => {
    for (const id of ["terms", "refunds"] as const) {
      for (const locale of ["en", "ar"] as const) {
        expect(proseOf(getLegalDoc(id, locale)).join("\n")).toContain(PRO_PRICE_DISPLAY);
      }
    }
  });

  it("quotes the free credit count from env in the refunds document", () => {
    for (const locale of ["en", "ar"] as const) {
      expect(proseOf(getLegalDoc("refunds", locale)).join("\n")).toContain(
        String(FREE_CREDITS_DEFAULT),
      );
    }
  });
});

describe("legal docs — cross-references survive renumbering", () => {
  // Section numbers are derived from position, so a reference like "see
  // section 9" silently rots the moment a section is inserted. References must
  // name the section instead.
  const numericReference = [
    /\bsections?\s+\d+/i,
    /\bالقسم\s+\d+/,
    /\bالقسمان\s+\d+/,
    /\bالأقسام\s+(?:من\s+)?\d+/,
    /§\s?\d+/,
  ];

  for (const { doc, locale } of DOCS) {
    it(`${describeDoc(doc, locale)}: refers to sections by name, never by number`, () => {
      for (const section of doc.sections) {
        for (const block of section.blocks) {
          const texts =
            block.kind === "list"
              ? block.items
              : block.kind === "table"
                ? [...block.head, ...block.rows.flat()]
                : block.kind === "callout"
                  ? [block.title, block.text]
                  : [block.text];
          for (const text of texts) {
            for (const pattern of numericReference) {
              expect(text, `numeric cross-reference in ${section.id}: ${text}`).not.toMatch(
                pattern,
              );
            }
          }
        }
      }
    });
  }
});

describe("legal docs — revision date", () => {
  it("uses one effective date across every document", () => {
    for (const { doc, locale } of DOCS) {
      expect(doc.updatedIso).toBe(LEGAL_UPDATED_ISO);
      expect(doc.updated).toBe(LEGAL_UPDATED[locale]);
    }
  });

  it("stores the effective date as a valid ISO calendar date", () => {
    expect(LEGAL_UPDATED_ISO).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isNaN(new Date(LEGAL_UPDATED_ISO).getTime())).toBe(false);
  });
});
