"use client";

/**
 * The one-tap target grid that fills the space under the scanner form.
 *
 * Two decisions worth knowing:
 *
 * 1. No scores are shown next to these brands. Printing "TikTok 74" on the
 *    front door would be an unqualified public claim about a named company's
 *    terms, which is exactly the line the landing page's fictional
 *    `orbita.social` specimen exists to avoid crossing. The grid is a shortcut,
 *    not a leaderboard.
 * 2. Tapping a cell loads the domain into the search box rather than firing the
 *    scan, so a stray click can never spend a credit. It is the same behaviour
 *    as the example chips directly above it, on purpose.
 *
 * Marks are Simple Icons glyphs painted through a CSS mask so they inherit
 * `currentColor` and tint correctly in both themes, matching the landing page's
 * brand wall instead of shipping a light and a dark raster per brand.
 */
const TARGETS: { slug: string; domain: string; name: string }[] = [
  { slug: "tiktok", domain: "tiktok.com", name: "TikTok" },
  { slug: "instagram", domain: "instagram.com", name: "Instagram" },
  { slug: "meta", domain: "meta.com", name: "Meta" },
  { slug: "youtube", domain: "youtube.com", name: "YouTube" },
  { slug: "netflix", domain: "netflix.com", name: "Netflix" },
  { slug: "spotify", domain: "spotify.com", name: "Spotify" },
  { slug: "uber", domain: "uber.com", name: "Uber" },
  { slug: "paypal", domain: "paypal.com", name: "PayPal" },
  { slug: "x", domain: "x.com", name: "X" },
  { slug: "whatsapp", domain: "whatsapp.com", name: "WhatsApp" },
  { slug: "reddit", domain: "reddit.com", name: "Reddit" },
  { slug: "discord", domain: "discord.com", name: "Discord" },
];

function BrandGlyph({ slug, name }: { slug: string; name: string }) {
  const url = `https://cdn.simpleicons.org/${slug}`;
  return (
    <span
      role="img"
      aria-hidden="true"
      title={name}
      className="h-6 w-6 shrink-0 bg-muted-foreground/70 transition-colors duration-200 group-hover:bg-foreground"
      style={{
        WebkitMaskImage: `url(${url})`,
        maskImage: `url(${url})`,
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskPosition: "center",
        maskPosition: "center",
      }}
    />
  );
}

export function QuickTargets({
  label,
  title,
  note,
  onPick,
}: {
  label: string;
  title: string;
  note: string;
  onPick: (domain: string) => void;
}) {
  return (
    <section className="border-b border-border/60">
      <div className="mx-auto max-w-5xl px-4 py-14 lg:py-16">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {label}
            </p>
            <h2 className="mt-2 text-xl font-medium tracking-[-0.01em] text-foreground">
              {title}
            </h2>
          </div>
          <p className="text-sm text-muted-foreground">{note}</p>
        </div>

        {/* Gapless hairline grid: one border, gap-px, cards on a tinted ground —
            grouping without twelve floating boxes. */}
        <div className="reveal mt-8 grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3 lg:grid-cols-4">
          {TARGETS.map((brand) => (
            <button
              key={brand.slug}
              type="button"
              onClick={() => onPick(brand.domain)}
              className="group flex items-center gap-3 bg-card p-4 text-start transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <BrandGlyph slug={brand.slug} name={brand.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-foreground">
                  {brand.name}
                </span>
                <span
                  dir="ltr"
                  className="block truncate font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground"
                >
                  {brand.domain}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
