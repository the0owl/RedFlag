import { describe, it, expect } from "vitest";
import {
  scanImageFilename,
  scanImageUrl,
  scanShareUrl,
  socialShareLinks,
} from "@/lib/share";

describe("scanShareUrl", () => {
  it("composes the public scan path", () => {
    expect(scanShareUrl("https://itsflag.com", "abc123")).toBe(
      "https://itsflag.com/scan/abc123",
    );
  });

  it("strips a trailing slash from the origin", () => {
    expect(scanShareUrl("https://itsflag.com/", "abc123")).toBe(
      "https://itsflag.com/scan/abc123",
    );
  });
});

describe("scanImageUrl", () => {
  it("appends /image to the public scan path", () => {
    expect(scanImageUrl("https://itsflag.com", "abc123")).toBe(
      "https://itsflag.com/scan/abc123/image",
    );
  });
});

describe("scanImageFilename", () => {
  it("builds a itsflag-domain-score name", () => {
    expect(scanImageFilename("tiktok.com", 78)).toBe("itsflag-tiktok.com-78.png");
  });

  it("lowercases and collapses unsafe characters", () => {
    expect(scanImageFilename("My Site?!.CO.UK", 5)).toBe(
      "itsflag-my-site-.co.uk-5.png",
    );
  });

  it("falls back to `scan` when nothing safe remains", () => {
    expect(scanImageFilename("؟؟؟", 0)).toBe("itsflag-scan-0.png");
  });
});

describe("socialShareLinks", () => {
  const url = "https://itsflag.com/scan/abc123";
  const text = "tiktok.com scored 78/100 on ItsFlag AI";
  const links = socialShareLinks(url, text);

  it("returns X, WhatsApp and LinkedIn in that order", () => {
    expect(links.map((l) => l.key)).toEqual(["x", "whatsapp", "linkedin"]);
  });

  it("encodes both text and url as X query params", () => {
    const x = links.find((l) => l.key === "x")!;
    expect(x.href).toContain(`text=${encodeURIComponent(text)}`);
    expect(x.href).toContain(`url=${encodeURIComponent(url)}`);
  });

  it("puts text and url together in the WhatsApp message", () => {
    const wa = links.find((l) => l.key === "whatsapp")!;
    expect(wa.href).toBe(
      `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`,
    );
  });

  it("passes the url to LinkedIn", () => {
    const li = links.find((l) => l.key === "linkedin")!;
    expect(li.href).toBe(
      `https://www.linkedin.com/sharing/share-offering/?url=${encodeURIComponent(
        url,
      )}`,
    );
  });
});
