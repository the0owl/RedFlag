import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parsePack, type ContentPack, type PackSummary } from "./pack";
import { assertSafeSegment, type StudioStore } from "./store";

/**
 * Local backend: packs are JSON files under content/packs/. Used in mock-db mode
 * and by the CLI when no Supabase env is present. Never used on the deployed
 * site, whose filesystem is read-only.
 */
export class FileStudioStore implements StudioStore {
  constructor(private readonly root = join(process.cwd(), "content", "packs")) {}

  private packPath(slug: string): string {
    assertSafeSegment(slug, "slug");
    return join(this.root, `${slug}.json`);
  }

  private assetPath(slug: string, name: string): string {
    assertSafeSegment(slug, "slug");
    assertSafeSegment(name, "asset name");
    return join(this.root, slug, "assets", name);
  }

  async listPacks(): Promise<PackSummary[]> {
    let names: string[];
    try {
      names = await readdir(this.root);
    } catch {
      return [];
    }
    const packs: PackSummary[] = [];
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      const pack = await this.getPack(name.slice(0, -5));
      if (!pack) continue;
      packs.push({
        slug: pack.slug,
        createdAt: pack.createdAt,
        brief: pack.brief,
        locale: pack.locale,
        itemCount: pack.items.length,
      });
    }
    return packs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getPack(slug: string): Promise<ContentPack | null> {
    try {
      return parsePack(JSON.parse(await readFile(this.packPath(slug), "utf8")));
    } catch (err) {
      if ((err as { code?: string }).code === "ENOENT") return null;
      throw err;
    }
  }

  async savePack(pack: ContentPack): Promise<void> {
    await mkdir(this.root, { recursive: true });
    await writeFile(
      this.packPath(pack.slug),
      `${JSON.stringify(pack, null, 2)}\n`,
      "utf8",
    );
  }

  async deletePack(slug: string): Promise<void> {
    await rm(this.packPath(slug), { force: true });
    assertSafeSegment(slug, "slug");
    await rm(join(this.root, slug), { recursive: true, force: true });
  }

  async putAsset(
    slug: string,
    name: string,
    bytes: Uint8Array,
  ): Promise<string> {
    const path = this.assetPath(slug, name);
    await mkdir(join(this.root, slug, "assets"), { recursive: true });
    await writeFile(path, bytes);
    return `/studio/asset/${slug}/${name}`;
  }

  async readAsset(
    slug: string,
    name: string,
  ): Promise<{ bytes: Uint8Array; mime: string } | null> {
    const path = this.assetPath(slug, name);
    try {
      const buf = await readFile(path);
      return { bytes: new Uint8Array(buf), mime: mimeFor(name) };
    } catch (err) {
      if ((err as { code?: string }).code === "ENOENT") return null;
      throw err;
    }
  }
}

function mimeFor(name: string): string {
  const lower = name.toLowerCase();
  return lower.endsWith(".jpg") || lower.endsWith(".jpeg")
    ? "image/jpeg"
    : "image/png";
}
