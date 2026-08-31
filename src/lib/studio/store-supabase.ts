import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { parsePack, type ContentPack, type PackSummary } from "./pack";
import { assertSafeSegment, type StudioStore } from "./store";

const BUCKET = "studio-assets";

/**
 * Deployed backend: packs in content_packs, plates in the private
 * studio-assets bucket. Reached only through the service role, and only from
 * superadmin-gated routes.
 */
export class SupabaseStudioStore implements StudioStore {
  private client: SupabaseClient;

  constructor() {
    this.client = createSupabaseAdminClient();
  }

  async listPacks(): Promise<PackSummary[]> {
    const { data, error } = await this.client
      .from("content_packs")
      .select("slug, created_at, brief, locale, pack")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row: any) => ({
      slug: row.slug,
      createdAt: row.created_at,
      brief: row.brief ?? "",
      locale: row.locale === "ar" ? "ar" : "en",
      itemCount: Array.isArray(row.pack?.items) ? row.pack.items.length : 0,
    }));
  }

  async getPack(slug: string): Promise<ContentPack | null> {
    assertSafeSegment(slug, "slug");
    const { data, error } = await this.client
      .from("content_packs")
      .select("pack")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw error;
    return data ? parsePack(data.pack) : null;
  }

  async savePack(pack: ContentPack): Promise<void> {
    assertSafeSegment(pack.slug, "slug");
    const { error } = await this.client.from("content_packs").upsert(
      {
        slug: pack.slug,
        created_at: pack.createdAt,
        updated_at: new Date().toISOString(),
        brief: pack.brief,
        locale: pack.locale,
        pack,
      },
      { onConflict: "slug" },
    );
    if (error) throw error;
  }

  async deletePack(slug: string): Promise<void> {
    assertSafeSegment(slug, "slug");
    const { data } = await this.client.storage.from(BUCKET).list(slug);
    if (data?.length) {
      await this.client.storage
        .from(BUCKET)
        .remove(data.map((f: { name: string }) => `${slug}/${f.name}`));
    }
    const { error } = await this.client
      .from("content_packs")
      .delete()
      .eq("slug", slug);
    if (error) throw error;
  }

  async putAsset(
    slug: string,
    name: string,
    bytes: Uint8Array,
  ): Promise<string> {
    assertSafeSegment(slug, "slug");
    assertSafeSegment(name, "asset name");
    const { error } = await this.client.storage
      .from(BUCKET)
      .upload(`${slug}/${name}`, bytes, {
        contentType: name.endsWith(".jpg") ? "image/jpeg" : "image/png",
        upsert: true,
      });
    if (error) throw error;
    return `/studio/asset/${slug}/${name}`;
  }

  async readAsset(
    slug: string,
    name: string,
  ): Promise<{ bytes: Uint8Array; mime: string } | null> {
    assertSafeSegment(slug, "slug");
    assertSafeSegment(name, "asset name");
    const { data, error } = await this.client.storage
      .from(BUCKET)
      .download(`${slug}/${name}`);
    if (error || !data) return null;
    return {
      bytes: new Uint8Array(await data.arrayBuffer()),
      mime: data.type || "image/png",
    };
  }
}
