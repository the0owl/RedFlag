import { TEMPLATES } from "./render/templates";
import type { ContentPack } from "./pack";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * `<slug>-<item ordinal>-<template>-<slide>.png`. The item ordinal is there
 * because one pack can hold two items of the same template (a dark cut and a
 * paper cut), and a downloads folder has no way to tell them apart without it.
 */
export function assetFileName(
  pack: ContentPack,
  itemIndex: number,
  slideIndex: number,
): string {
  const item = pack.items[itemIndex];
  return `${pack.slug}-${itemIndex + 1}-${item.template}-${pad2(slideIndex + 1)}.png`;
}

export function itemCopyBlock(pack: ContentPack, itemIndex: number): string {
  const item = pack.items[itemIndex];
  const spec = TEMPLATES[item.template];
  const lines: string[] = [
    `${pack.slug}-${itemIndex + 1}-${item.template}  ·  ${spec.label}  ·  ${spec.w}×${spec.h}  ·  ${item.cut}`,
    "",
    item.caption,
  ];
  if (item.hashtags.length > 0) lines.push("", item.hashtags.join(" "));
  lines.push("", `ALT: ${item.altText}`);
  if (item.body) lines.push("", "BODY (markdown):", "", item.body);
  return lines.join("\n");
}

export function packCopyBlock(pack: ContentPack): string {
  const items = pack.items
    .map((_, i) => itemCopyBlock(pack, i))
    .join("\n\n---\n\n");
  const facts = pack.facts
    .map((f) => `  ${f.id} = ${f.value} (${f.source})`)
    .join("\n");
  return `${items}\n\nFACTS USED\n${facts}\n`;
}
