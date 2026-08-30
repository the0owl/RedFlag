// extension/config.js
// Default to production; flip to the localhost host_permission for dev builds.
export const BASE_URL = "https://itsflag.com";
export function apiUrl(path) {
  return `${BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
