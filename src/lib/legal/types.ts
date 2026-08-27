// Shape of the legal documents (Terms, Privacy, Billing & Refunds).
//
// The documents are data, not JSX: one renderer draws any of them, and the
// English/Arabic pair of each document is guaranteed by tests to share the
// same section ids — so a translation can never silently drift out of
// structural sync with the version that legally controls.

/** The three published legal documents. Each maps to a route of the same name. */
export type LegalDocId = "terms" | "privacy" | "refunds";

/**
 * One renderable unit inside a section. Kept deliberately small: legal prose
 * needs paragraphs, lists, sub-headings, tables, and the occasional callout —
 * anything richer belongs in a component, not in the content layer.
 */
export type LegalBlock =
  /** A paragraph of prose. */
  | { kind: "p"; text: string }
  /** A heading below the section title. Not linkable — sections own the anchors. */
  | { kind: "subheading"; text: string }
  /** A bulleted list. `ordered` renders it as numbered instead. */
  | { kind: "list"; items: string[]; ordered?: boolean }
  /**
   * A boxed aside. `warn` is for the things a reader must not miss (the
   * "not legal advice" disclaimer, public share links); `info` is neutral
   * context; `good` marks a commitment in the reader's favour.
   */
  | { kind: "callout"; tone: "info" | "warn" | "good"; title: string; text: string }
  /** A data table. Every row must have exactly `head.length` cells. */
  | { kind: "table"; head: string[]; rows: string[][] };

/** A titled, anchor-linked division of a document. */
export interface LegalSection {
  /**
   * URL fragment for this section (`/privacy#data-we-collect`). Must be
   * lowercase, hyphen-separated, unique within the document, and identical
   * across languages so a shared link resolves in either.
   */
  id: string;
  title: string;
  blocks: LegalBlock[];
}

/** A complete legal document in one language. */
export interface LegalDoc {
  id: LegalDocId;
  /** Page heading, e.g. "Terms of Service". */
  title: string;
  /** One-line summary under the heading. */
  summary: string;
  /** Human-readable effective date, already localized. */
  updated: string;
  /** Machine-readable effective date (YYYY-MM-DD), for <time dateTime>. */
  updatedIso: string;
  sections: LegalSection[];
}
