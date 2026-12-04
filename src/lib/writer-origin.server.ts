export const defaultWriterOrigin = "https://app.writerswave.workers.dev";

export function writerSiteOrigin(value = process.env.WRITERSWAVE_ORIGIN) {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    url.pathname === "/" &&
    !url.search &&
    !url.hash
    ? url.origin
    : null;
}

export function writerSiteRedirect(
  request: Request,
  configuredOrigin: string | undefined,
) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const origin = writerSiteOrigin(configuredOrigin);
  const current = new URL(request.url);
  if (!origin || origin === current.origin) return null;
  const legacySignIn =
    current.pathname === "/account" &&
    /^\/writers(?:\?|$)/.test(current.searchParams.get("next") ?? "");
  if (current.pathname !== "/writers" && !legacySignIn) return null;

  const next = new URL(current.pathname, origin);
  next.search = current.search;
  next.searchParams.delete("next");
  return new Response(null, {
    status: 302,
    headers: { Location: next.href, "Cache-Control": "private, no-store" },
  });
}
