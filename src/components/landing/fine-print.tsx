/**
 * The page's one photographic moment, drawn rather than sourced: a macro crop of
 * dense fine print with three clauses flagged in the brand red.
 *
 * Why it is CSS and not an image file. A photograph of a contract would either
 * be stock — the thing this design system is trying not to look like — or a real
 * document, which means a real company's terms sitting decoratively behind
 * marketing copy. Drawing the texture keeps it honest, keeps it weightless (no
 * raster to download, no light/dark pair to ship), and lets it inherit the theme
 * tokens so it re-tints itself in dark mode from the same variables as the text.
 *
 * Line widths are a fixed table, not `Math.random()`, so the server and client
 * renders agree and the texture does not reshuffle on every navigation. The
 * whole thing is `aria-hidden` and purely decorative; nothing here carries
 * meaning a screen reader would miss.
 */
const LINE_WIDTHS = [
  94, 88, 97, 71, 91, 84, 99, 62, 95, 87, 93, 78, 96, 69, 90, 98, 74, 92, 86,
  99, 66, 94, 89, 76, 97, 82, 91, 68, 95, 88, 72, 96,
];

/** Which lines read as flagged. Sparse on purpose — three in thirty-two. */
const FLAGGED = new Set([6, 17, 25]);

export function FinePrintTexture() {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 flex flex-col justify-center gap-[9px] px-[5%] opacity-[0.18] blur-[0.4px]">
        {LINE_WIDTHS.map((width, i) => (
          <span
            key={i}
            className="h-[7px] rounded-[2px]"
            style={{
              width: `${width}%`,
              background: FLAGGED.has(i)
                ? "hsl(var(--risk-high))"
                : "hsl(var(--foreground))",
              opacity: FLAGGED.has(i) ? 0.95 : 0.55,
            }}
          />
        ))}
      </div>
      {/* Tonal wash, palette-matched to the background token, so the copy above
          clears contrast at every viewport width instead of only the wide one. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 85% 75% at 50% 50%, hsl(var(--background) / 0.95) 35%, hsl(var(--background) / 0.7) 100%)",
        }}
      />
    </div>
  );
}
