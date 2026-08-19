const JINA_READER = "https://r.jina.ai/";

/**
 * Fetch a URL as clean Markdown via Jina Reader. An optional JINA_API_KEY
 * raises rate limits but isn't required. Returns the extracted text.
 */
export async function fetchReadable(url: string): Promise<string> {
  const headers: Record<string, string> = {
    accept: "text/plain",
    "x-return-format": "markdown",
  };
  const key = process.env.JINA_API_KEY;
  if (key) headers.authorization = `Bearer ${key}`;

  const res = await fetch(`${JINA_READER}${url}`, {
    headers,
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`reader_failed_${res.status}`);
  return (await res.text()).trim();
}
