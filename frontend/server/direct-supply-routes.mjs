import { SupplyError } from "./supply-store.mjs";
export function registerDirectSupplyRoutes(server, database) {
  server.middlewares.use("/api/direct-shipments", async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    try {
      const user = req.auth?.user;
      if (!user) throw new SupplyError("Connectez-vous pour continuer.", 401);
      const params = new URL(req.url, "http://localhost").searchParams,
        sender = params.get("view") !== "receiver";
      if (sender && !["admin", "supply"].includes(user.role))
        throw new SupplyError("Accès réservé à la supply chain.", 403);
      if (!sender && !["admin", "am", "dile", "shop"].includes(user.role))
        throw new SupplyError("Accès réservé aux destinataires.", 403);
      const scope =
        user.role === "admin"
          ? { type: params.get("type"), id: params.get("recipientId") }
          : { type: user.role, id: user.managerId };
      if (req.method === "GET") {
        res.end(
          JSON.stringify(
            await database.directWorkspace({
              sender,
              scope,
              admin: user.role === "admin",
            }),
          ),
        );
        return;
      }
      if (req.method !== "POST")
        throw new SupplyError("Méthode non autorisée.", 405);
      if (!req.headers["content-type"]?.includes("application/json"))
        throw new SupplyError("Format JSON requis.");
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (Buffer.byteLength(raw) > 100000)
          throw new SupplyError("Formulaire trop volumineux.", 413);
      }
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        throw new SupplyError("Formulaire invalide.");
      }
      if (!body || typeof body !== "object" || Array.isArray(body))
        throw new SupplyError("Formulaire invalide.");
      if (
        (sender && body.action !== "send") ||
        (!sender && body.action !== "receive")
      )
        throw new SupplyError("Action non autorisée pour ce profil.", 403);
      body.actor = user.name;
      body.signatureImage = req.signatureImage || null;
      res.end(
        JSON.stringify(await database.directAction(body, { sender, scope })),
      );
    } catch (e) {
      res.statusCode = e instanceof SupplyError ? e.status : 503;
      res.end(
        JSON.stringify({
          error:
            e instanceof SupplyError
              ? e.message
              : "Approvisionnement indisponible. Réessayez.",
        }),
      );
    }
  });
}
