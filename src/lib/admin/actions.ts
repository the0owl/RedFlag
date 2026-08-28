"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/auth/session";
import { getDb, type AdminSettingsInput } from "@/lib/db";
import { encryptSecret, isEncryptionConfigured } from "@/lib/encryption";

/**
 * Persist AI provider settings. The API key (when supplied) is encrypted
 * with AES-256-GCM before it ever touches the database. Superadmin only.
 */
export async function saveAiSettings(formData: FormData): Promise<void> {
  await requireSuperadmin();

  const baseUrl = String(formData.get("api_base_url") ?? "").trim();
  const model = String(formData.get("api_model_name") ?? "").trim();
  const modelSecondary = String(
    formData.get("api_model_name_secondary") ?? "",
  ).trim();
  const apiKey = String(formData.get("api_key") ?? "").trim();

  const input: AdminSettingsInput = {
    api_base_url: baseUrl,
    api_model_name: model,
    api_model_name_secondary: modelSecondary,
  };

  // Only rotate the stored key if a new one was actually entered.
  if (apiKey) {
    if (!isEncryptionConfigured()) {
      redirect("/admin?error=encryption");
    }
    const enc = encryptSecret(apiKey);
    input.encrypted_api_key = enc.ciphertext;
    input.iv = enc.iv;
    input.auth_tag = enc.authTag;
  }

  await getDb().saveAdminSettings(input);
  redirect("/admin?saved=1");
}

/** Grant or revoke Pro access for a user. Superadmin only. */
export async function setUserPro(
  userId: string,
  makePro: boolean,
): Promise<void> {
  await requireSuperadmin();
  if (!userId) return;
  await getDb().updateUser(userId, { is_pro: makePro });
  revalidatePath("/admin");
}
