/**
 * The logo wall. Not a "trusted by" strip: these companies are not customers,
 * they are the point. Everyone in this grid has a Terms of Service the visitor
 * has already accepted without reading, which is exactly what the product is
 * for. So the marks are shown alone, logo-only, with no category labels.
 *
 * Each mark is a Simple Icons glyph painted through a CSS mask, so it inherits
 * `currentColor` and tints correctly in both themes from one token instead of
 * shipping a light and a dark PNG per brand. The wall is monochrome and quiet
 * on purpose: colour on this page is reserved for the flag.
 */
const BRANDS: { slug: string; name: string }[] = [
  { slug: "tiktok", name: "TikTok" },
  { slug: "instagram", name: "Instagram" },
  { slug: "meta", name: "Meta" },
  { slug: "youtube", name: "YouTube" },
  { slug: "netflix", name: "Netflix" },
  { slug: "spotify", name: "Spotify" },
  { slug: "uber", name: "Uber" },
  { slug: "paypal", name: "PayPal" },
  { slug: "x", name: "X" },
  { slug: "whatsapp", name: "WhatsApp" },
  { slug: "reddit", name: "Reddit" },
  { slug: "discord", name: "Discord" },
];

function BrandGlyph({ slug, name }: { slug: string; name: string }) {
  const url = `https://cdn.simpleicons.org/${slug}`;
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      className="h-6 w-6 shrink-0 bg-muted-foreground/70 transition-colors duration-200 group-hover:bg-foreground sm:h-7 sm:w-7"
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

export function BrandWall({ label }: { label: string }) {
  return (
    <section className="border-b border-border/60">
      <div className="mx-auto max-w-6xl px-4 py-14 lg:py-16">
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          {label}
        </p>
        <div className="reveal mt-8 grid grid-cols-3 gap-x-6 gap-y-8 sm:grid-cols-4 lg:grid-cols-6">
          {BRANDS.map((brand) => (
            <div
              key={brand.slug}
              className="group flex items-center justify-center py-1"
            >
              <BrandGlyph slug={brand.slug} name={brand.name} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
