import { getDb } from "@/lib/db";
import { decryptSecret } from "@/lib/encryption";

/**
 * The image provider. A different service from the chat provider, configured
 * through the admin UI only — there is no env fallback on purpose, so there is
 * exactly one place these values can come from.
 */
export interface ImageConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

/**
 * Null means "no image provider configured", which is a supported state: the
 * studio then renders without a plate. It is never an error.
 */
export async function resolveImageConfig(): Promise<ImageConfig | null> {
  const s = await getDb().getAdminSettings();
  if (
    !s?.image_api_base_url ||
    !s.image_api_model_name ||
    !s.image_encrypted_api_key ||
    !s.image_iv ||
    !s.image_auth_tag
  ) {
    return null;
  }
  try {
    return {
      baseUrl: s.image_api_base_url,
      model: s.image_api_model_name,
      apiKey: decryptSecret({
        ciphertext: s.image_encrypted_api_key,
        iv: s.image_iv,
        authTag: s.image_auth_tag,
      }),
    };
  } catch {
    // Bad ciphertext or missing ENCRYPTION_SECRET_KEY: treat as unconfigured.
    return null;
  }
}

/** 40MB ceiling on a decoded plate — a provider response is untrusted bytes. */
const MAX_IMAGE_BYTES = 40 * 1024 * 1024;
const IMAGE_TIMEOUT_MS = 120_000;

/**
 * POST one OpenAI-compatible image generation and return the decoded bytes.
 * The magic number is checked before returning: the response is untrusted
 * input, and only PNG or JPEG is allowed through.
 */
export async function generateImage(
  config: ImageConfig,
  prompt: string,
  size: string,
): Promise<Uint8Array> {
  const endpoint = `${config.baseUrl.replace(/\/$/, "")}/images/generations`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      prompt,
      size,
      n: 1,
      response_format: "b64_json",
    }),
    signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`image_http_${res.status}`);
  const data = await res.json();
  const b64: unknown = data?.data?.[0]?.b64_json;
  if (typeof b64 !== "string" || !b64) throw new Error("image_no_payload");

  const bytes = Uint8Array.from(Buffer.from(b64, "base64"));
  if (bytes.length === 0) throw new Error("image_empty");
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error("image_too_large");
  if (!isPngOrJpeg(bytes)) throw new Error("image_bad_format");
  return bytes;
}

function isPngOrJpeg(b: Uint8Array): boolean {
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  return png || jpeg;
}
