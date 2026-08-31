/**
 * Content studio CLI. Run through tsx so it can import the same TypeScript
 * modules the app uses:
 *
 *   npm run studio -- templates
 *   npm run studio -- draft "Corpus update" --targets score-card,statement
 *   npm run studio -- from-scan <scanId> --targets score-card
 *   npm run studio -- calendar "Weekly set" --days 5
 *   npm run studio -- translate <slug> --locale ar
 *   npm run studio -- lint <slug>
 *   npm run studio -- list
 *
 * Pixels come from the browser: this prints a /studio/export URL, because
 * rendering needs a canvas and this repo installs no native one.
 */
import { config as loadEnv } from "dotenv";

// Load .env.local first (secrets), then .env as a fallback (no override) —
// BEFORE the app modules are pulled in. Several of them read process.env at
// module scope, so static imports here would evaluate against an empty
// environment and silently resolve to MOCK mode.
loadEnv({ path: ".env.local" });
loadEnv();

const { buildFactPack } = await import("../src/lib/studio/facts");
const { draftItems } = await import("../src/lib/studio/copy");
const { assemblePack } = await import("../src/lib/studio/assemble");
const { lintPack } = await import("../src/lib/studio/validate");
const { getStudioStore } = await import("../src/lib/studio/store");
const { TEMPLATES, templatesFor } = await import(
  "../src/lib/studio/render/templates"
);

const BASE_URL = process.env.STUDIO_BASE_URL ?? "http://localhost:3000";

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      flags[key] = "true";
    } else {
      flags[key] = next;
      i += 1;
    }
  }
  return { positional, flags };
}

/**
 * `--targets score-card,ig-post`. Leaving `--cut` off alternates dark and paper
 * across the list, which is the feed-rhythm rule applied by the tool instead of
 * by memory.
 */
function resolveTargets(spec, cutFlag, slidesFlag) {
  const ids = String(spec ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) {
    throw new Error(
      `--targets is required. Available: ${Object.keys(TEMPLATES).join(", ")}`,
    );
  }
  return ids.map((id, i) => {
    const template = TEMPLATES[id];
    if (!template) throw new Error(`unknown template: ${id}`);
    return {
      platform: template.platform,
      template: id,
      cut: cutFlag ?? (i % 2 === 0 ? "dark" : "paper"),
      slideCount: template.multiSlide ? Number(slidesFlag ?? 5) : 1,
    };
  });
}

async function makePack({ brief, locale, targets, scanId }) {
  const factPack = await buildFactPack({ scanId });
  const items = await draftItems({
    brief,
    locale,
    facts: factPack.facts,
    targets,
  });
  const pack = assemblePack({
    brief,
    locale,
    facts: factPack.facts,
    factPackId: factPack.id,
    items,
    now: new Date(),
  });
  const violations = lintPack(pack);
  if (violations.length > 0) {
    for (const v of violations) console.error(`  [${v.code}] ${v.message}`);
    throw new Error(`${violations.length} blocking violation(s); nothing saved`);
  }
  await getStudioStore().savePack(pack);
  console.log(`saved ${pack.slug} — ${pack.items.length} item(s)`);
  console.log(`pixels: ${BASE_URL}/studio/export?pack=${pack.slug}&auto=1`);
  return pack;
}

const USAGE = [
  "usage: npm run studio -- <command>",
  "",
  '  draft "<brief>" --targets <ids> [--cut dark|paper] [--slides n] [--locale en|ar]',
  '  from-scan <scanId> --targets <ids> [--brief "..."]',
  '  calendar "<brief>" --days 5 [--targets <ids>]',
  "  translate <slug> --locale ar",
  "  lint <slug>",
  "  list",
  "  templates",
].join("\n");

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [command, ...rest] = positional;
  const locale = flags.locale === "ar" ? "ar" : "en";
  const targets = (spec, cut) => resolveTargets(spec, cut, flags.slides);

  switch (command) {
    case "draft": {
      const brief = rest.join(" ").trim();
      if (!brief) throw new Error('usage: draft "<brief>" --targets a,b');
      await makePack({
        brief,
        locale,
        targets: targets(flags.targets, flags.cut),
      });
      break;
    }

    case "from-scan": {
      const scanId = rest[0];
      if (!scanId) throw new Error("usage: from-scan <scanId> --targets a,b");
      await makePack({
        brief: flags.brief ?? `Scan report ${scanId}`,
        locale,
        targets: targets(flags.targets ?? "score-card", flags.cut),
        scanId,
      });
      break;
    }

    case "calendar": {
      // One pack per day, rotating the format and alternating the cut.
      const brief = rest.join(" ").trim() || "Weekly set";
      const days = Number(flags.days ?? 5);
      const rotation = (
        flags.targets ?? "score-card,ig-post,statement,x-card,li-doc"
      )
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      for (let day = 0; day < days; day += 1) {
        const id = rotation[day % rotation.length];
        console.log(`day ${day + 1}: ${id}`);
        await makePack({
          brief: `${brief} — day ${day + 1}`,
          locale,
          targets: targets(id, day % 2 === 0 ? "dark" : "paper"),
        });
      }
      break;
    }

    case "translate": {
      const slug = rest[0];
      if (!slug) throw new Error("usage: translate <slug> --locale ar");
      const source = await getStudioStore().getPack(slug);
      if (!source) throw new Error(`no pack: ${slug}`);
      // Arabic copy is written, not converted: redraft the same formats against
      // the same facts in the target locale rather than translating strings.
      await makePack({
        brief: source.brief,
        locale,
        targets: source.items.map((item) => ({
          platform: item.platform,
          template: item.template,
          cut: item.cut,
          slideCount: item.slides.length,
        })),
      });
      break;
    }

    case "lint": {
      const slug = rest[0];
      if (!slug) throw new Error("usage: lint <slug>");
      const pack = await getStudioStore().getPack(slug);
      if (!pack) throw new Error(`no pack: ${slug}`);
      const violations = lintPack(pack);
      if (violations.length === 0) {
        console.log(`${slug}: clean`);
      } else {
        for (const v of violations) console.error(`[${v.code}] ${v.message}`);
        process.exitCode = 1;
      }
      break;
    }

    case "list": {
      const packs = await getStudioStore().listPacks();
      if (packs.length === 0) console.log("no packs");
      for (const p of packs) {
        console.log(`${p.slug}\t${p.itemCount}\t${p.locale}\t${p.createdAt}`);
      }
      break;
    }

    case "templates": {
      for (const spec of Object.values(TEMPLATES)) {
        console.log(
          [
            spec.id,
            spec.platform,
            `${spec.w}×${spec.h}`,
            spec.multiSlide ? "multi" : "single",
            spec.plate ? "plate" : "type-only",
          ].join("\t"),
        );
      }
      break;
    }

    default: {
      const counts = ["instagram", "x", "reddit", "linkedin", "shorts"]
        .map((p) => `${p}(${templatesFor(p).length})`)
        .join(" ");
      console.log(`${USAGE}\n\n  platforms: ${counts}`);
      if (command) process.exitCode = 1;
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
