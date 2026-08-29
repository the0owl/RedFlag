export const DEFAULT_MODE = "manual";
const MODE_KEY = "mode";

export function decideAction({ mode, isPro, cached }) {
  if (mode === "manual") return cached ? "show-cached" : "idle";
  if (cached) return "show-cached";
  return isPro ? "scan" : "prompt";
}

export async function getMode(storage) {
  const got = await storage.get(MODE_KEY);
  return got?.[MODE_KEY] === "auto" ? "auto" : DEFAULT_MODE;
}

export async function setMode(storage, mode) {
  await storage.set({ [MODE_KEY]: mode === "auto" ? "auto" : "manual" });
}
