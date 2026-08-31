import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const settings = { current: null as Record<string, unknown> | null };

vi.mock("@/lib/db", () => ({
  getDb: () => ({ getAdminSettings: async () => settings.current }),
}));

describe("resolveImageConfig", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.ENCRYPTION_SECRET_KEY = "a".repeat(64);
  });
  afterEach(() => {
    settings.current = null;
  });

  it("returns null when nothing is configured", async () => {
    const { resolveImageConfig } = await import("./image");
    expect(await resolveImageConfig()).toBeNull();
  });

  it("returns null when the base URL is set but the key is not", async () => {
    settings.current = {
      image_api_base_url: "https://api.example.com/v1",
      image_api_model_name: "img-1",
      image_encrypted_api_key: null,
      image_iv: null,
      image_auth_tag: null,
    };
    const { resolveImageConfig } = await import("./image");
    expect(await resolveImageConfig()).toBeNull();
  });

  it("decrypts a stored key", async () => {
    const { encryptSecret } = await import("@/lib/encryption");
    const enc = encryptSecret("sk-image-123");
    settings.current = {
      image_api_base_url: "https://api.example.com/v1/",
      image_api_model_name: "img-1",
      image_encrypted_api_key: enc.ciphertext,
      image_iv: enc.iv,
      image_auth_tag: enc.authTag,
    };
    const { resolveImageConfig } = await import("./image");
    expect(await resolveImageConfig()).toEqual({
      baseUrl: "https://api.example.com/v1/",
      model: "img-1",
      apiKey: "sk-image-123",
    });
  });

  it("returns null instead of throwing when the key cannot be decrypted", async () => {
    settings.current = {
      image_api_base_url: "https://api.example.com/v1",
      image_api_model_name: "img-1",
      image_encrypted_api_key: "not-real-ciphertext",
      image_iv: "0".repeat(24),
      image_auth_tag: "0".repeat(32),
    };
    const { resolveImageConfig } = await import("./image");
    expect(await resolveImageConfig()).toBeNull();
  });
});
