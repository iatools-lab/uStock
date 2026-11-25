// Ce contournement temporaire n’est jamais disponible en production ni via proxy.
export function localPresentation(req, environment) {
  if (
    String(environment.UKIT_AUTH_DISABLED) !== "true" ||
    environment.NODE_ENV === "production"
  )
    return false;
  if (
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
      req.socket?.remoteAddress,
    )
  )
    return false;
  if (
    req.headers.forwarded ||
    req.headers["x-forwarded-for"] ||
    req.headers["x-forwarded-host"] ||
    req.headers["x-forwarded-proto"]
  )
    return false;
  const host = String(req.headers.host || "").toLowerCase();
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)) return false;
  return true;
}
