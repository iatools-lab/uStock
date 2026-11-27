import pg from "pg";
import {profileAnalyticsApi,canReadProfileAnalytics} from '../shared/profile-analytics.js';
import { OAuth2Client } from "google-auth-library";
import { settings } from "../../backend/scripts/bi/config.mjs";
import { supplyConfiguration } from "./supply-postgres.mjs";
import { userAccounts } from "./queries/user-accounts.mjs";
import { AuthError } from "./auth-security.mjs";
import { createUserImport } from "./user-import.mjs";
import { localPresentation } from "./presentation-access.mjs";
import { secret } from "./auth-security.mjs";

export async function readJson(req, limit = 20000) {
  if (!req.headers["content-type"]?.startsWith("application/json"))
    throw new AuthError("Format JSON requis.", 415);
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > limit)
      throw new AuthError("Formulaire trop volumineux.", 413);
  }
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw Error();
    return value;
  } catch {
    throw new AuthError("Formulaire invalide.");
  }
}
const cookies = (req) =>
  Object.fromEntries(
    String(req.headers.cookie || "")
      .split(";")
      .map((s) => s.trim().split("="))
      .filter((p) => p.length === 2),
  );
export function createAuthService({
  config,
  environment = settings(),
  verifyGoogle,
  loadSheet,
  sendMail,
} = {}) {
  let pool, accounts, closing;
  const presentationCsrf = secret();
  const google = new OAuth2Client(environment.GOOGLE_CLIENT_ID);
  const store = () => {
    if (!accounts) {
      pool = new pg.Pool(config || supplyConfiguration());
      pool.on("error", () => {});
      accounts = userAccounts(pool);
    }
    return accounts;
  };
  const secure =
    environment.NODE_ENV === "production" ||
    String(environment.PUBLIC_ORIGIN || "").startsWith("https://");
  const cookie = (name, value, age) =>
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? "; Secure" : ""}`;
  function origin(req) {
    const expected =
      environment.PUBLIC_ORIGIN ||
      (environment.NODE_ENV === "production"
        ? null
        : `http://${req.headers.host}`);
    if (!expected || req.headers.origin !== new URL(expected).origin)
      throw new AuthError("Origine de requête non autorisée.", 403);
  }
  const json = (res, value, status = 200) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(value));
  };
  return {
    async health(){await store().list();},
    async handle(req, res) {
      const url = new URL(req.url, "http://localhost"),
        path = url.pathname;
      if (!path.startsWith("/api/")) return false;
      try {
        const token = cookies(req).ustock_session;
        let presentation;
        if (localPresentation(req, environment)) {
          const admin = (await store().list()).find(
            (u) => u.role === "admin" && u.active,
          );
          if (!admin)
            throw new AuthError(
              "Un compte administrateur actif est nécessaire pour la présentation locale.",
              503,
            );
          presentation = {
            user: { ...admin, mustChangePassword: false, presentation: true },
            csrf: presentationCsrf,
          };
          if (path === "/api/auth/logout" && req.method === "POST") {
            if (
              req.headers.origin !== `http://${req.headers.host}` ||
              req.headers["x-csrf-token"] !== presentationCsrf
            )
              throw new AuthError(
                "Origine ou session de formulaire invalide.",
                403,
              );
            await store().logout(token);
            res.setHeader("Set-Cookie", cookie("ustock_session", "", 0));
            json(res, { ok: true });
            return true;
          }
          if (path === "/api/auth/session" && req.method === "GET") {
            json(res, presentation);
            return true;
          }
          if (path === "/api/auth/config" && req.method === "GET") {
            json(res, { googleClientId: null, presentation: true });
            return true;
          }
          if (path.startsWith("/api/auth/"))
            throw new AuthError(
              "Authentification temporairement désactivée pour la présentation locale.",
              409,
            );
        }
        if (path === "/api/auth/config" && req.method === "GET") {
          if (!environment.GOOGLE_CLIENT_ID) {
            json(res, { googleClientId: null });
            return true;
          }
          await store().rate(`google-config:${req.socket.remoteAddress}`,300);
          const challenge = await store().challenge();
          res.setHeader(
            "Set-Cookie",
            cookie("ustock_google", challenge.token, 300),
          );
          json(res, {
            googleClientId: environment.GOOGLE_CLIENT_ID,
            nonce: challenge.nonce,
          });
          return true;
        }
        if (["/api/auth/login", "/api/auth/google"].includes(path)) {
          if (req.method !== "POST")
            throw new AuthError("Méthode non autorisée.", 405);
          origin(req);
          const body = await readJson(req);
          await store().rate(`ip:${req.socket.remoteAddress}`, 300);
          let session;
          if (path.endsWith("/login")) {
            await store().rate(
              `email:${String(body.email || "")
                .trim()
                .toLowerCase()}`,
              10,
            );
            session = await store().login(body.email, body.password);
          } else {
            if (!environment.GOOGLE_CLIENT_ID)
              throw new AuthError(
                "La connexion Google n’est pas encore configurée.",
                503,
              );
            if (
              typeof body.credential !== "string" ||
              body.credential.length > 16000
            )
              throw new AuthError("Jeton Google invalide.");
            let payload;
            try {
              payload = verifyGoogle
                ? await verifyGoogle(body.credential)
                : (
                    await google.verifyIdToken({
                      idToken: body.credential,
                      audience: environment.GOOGLE_CLIENT_ID,
                    })
                  ).getPayload();
            } catch {
              throw new AuthError("Connexion Google invalide.", 401);
            }
            session = await store().google(payload, cookies(req).ustock_google);
          }
          res.setHeader("Set-Cookie", [
            cookie("ustock_session", session.token, 28800),
            cookie("ustock_google", "", 0),
          ]);
          json(res, { user: session.user, csrf: session.csrf });
          return true;
        }
        req.auth = presentation || (await store().getSession(token));
        if (path === "/api/auth/session" && req.method === "GET") {
          json(res, req.auth || { user: null });
          return true;
        }
        if (!req.auth)
          throw new AuthError("Connectez-vous pour continuer.", 401);
        if (!["GET", "HEAD"].includes(req.method)) {
          if (presentation) {
            if (req.headers.origin !== `http://${req.headers.host}`)
              throw new AuthError("Origine de requête non autorisée.", 403);
          } else origin(req);
          if (req.headers["x-csrf-token"] !== req.auth.csrf)
            throw new AuthError(
              "Session de formulaire expirée. Actualisez.",
              403,
            );
        }
        if (path === "/api/auth/logout" && req.method === "POST") {
          await store().logout(token);
          res.setHeader("Set-Cookie", cookie("ustock_session", "", 0));
          json(res, { ok: true });
          return true;
        }
        if (path === "/api/auth/password" && req.method === "POST") {
          const body = await readJson(req);
          await store().changePassword(
            req.auth.user.id,
            body.currentPassword,
            body.password,
          );
          res.setHeader("Set-Cookie", cookie("ustock_session", "", 0));
          json(res, { changed: true });
          return true;
        }
        if (req.auth.user.mustChangePassword)
          throw new AuthError(
            "Changez votre mot de passe temporaire pour continuer.",
            428,
          );
        const role = req.auth.user.role;
        if(path==='/api/sales-objectives'&&!(['admin','commercial'].includes(role)||(role==='am'&&req.method==='GET')))throw new AuthError('Accès non autorisé.',403);
        if (path === "/api/signature") {
          if (!["admin", "am", "supply"].includes(role))
            throw new AuthError("Accès non autorisé.", 403);
          const profile=url.searchParams.get('profile')||role;
          if(!['admin','am','supply'].includes(profile)||(role!=='admin'&&profile!==role))throw new AuthError('Cette signature appartient à un autre profil.',403);
          if (req.method === "GET")
            json(res, { image: await store().signature(req.auth.user.id,profile) });
          else if (req.method === "POST") {
            const body = await readJson(req, 400000);
            json(res, {
              image: await store().saveSignature(req.auth.user.id, body.image,profile),
            });
          } else throw new AuthError("Méthode non autorisée.", 405);
          return true;
        }
        if (
          req.method === "POST" &&
          ["/api/direct-shipments", "/api/supply-requests"].includes(path) &&
          ["admin", "supply", "am"].includes(role)
        )
          {
            const profile=role==='admin'?(path==='/api/direct-shipments'?(url.searchParams.get('view')==='receiver'?'am':'supply'):(url.searchParams.get('role')||'admin')):role;
            req.signatureImage = ['am','supply','admin'].includes(profile)?await store().signature(req.auth.user.id,profile):null;
          }
        if (path === "/api/users") {
          if (role !== "admin")
            throw new AuthError("Accès réservé à l’administration.", 403);
          const importer = createUserImport({
            environment,
            accounts: store(),
            managerChoices: req.userManagerChoices,
            loadSheet,
            sendMail,
          });
          if (req.method === "GET") {
            json(res, { users: await store().list(), ...importer.status() });
            return true;
          }
          if (req.method === "POST") {
            const body = await readJson(req);
            if (body.action === "import-preview") {
              json(res, await importer.preview(body));
              return true;
            }
            if (body.action === "import-execute") {
              json(res, await importer.execute(body, req.auth.user));
              return true;
            }
            if (body.action === "send-access") {
              json(res, await importer.sendAccess(body, req.auth.user));
              return true;
            }
            if (body.action === "reset-password") {
              json(res, await store().resetPassword(body, req.auth.user));
              return true;
            }
            if (!["create", "update"].includes(body.action))
              throw new AuthError("Action inconnue.");
            if (body.action === "create" && body.id)
              throw new AuthError("Identifiant de création invalide.");
            if (body.action === "update" && !body.id)
              throw new AuthError("Utilisateur requis.");
            let managerIds = [];
            if (["am", "dile", "shop"].includes(body.role)) {
              const choices = await req.userManagerChoices();
              managerIds = choices.areaManagers
                .filter((m) => !m.type || m.type === body.role)
                .map((m) => m.id);
            }
            json(res, await store().save(body, req.auth.user, { managerIds }));
            return true;
          }
          throw new AuthError("Méthode non autorisée.", 405);
        }
        if (path === "/api/user-manager-choices") {
          if (role !== "admin" || req.method !== "GET")
            throw new AuthError("Accès réservé à l’administration.", 403);
          json(res, await req.userManagerChoices());
          return true;
        }
        if (path === "/api/analysis-selection" && role !== "admin")
          throw new AuthError("Accès réservé à l’administration.", 403);
        const profileApi=profileAnalyticsApi(path);
        if(profileApi&&!canReadProfileAnalytics(role,profileApi,url.searchParams,req.method))throw new AuthError('Accès non autorisé pour votre profil.',403);
        if (["/api/local-stock", "/api/sales-export"].includes(path)) {
          // Lecture du stock national et de ses exports pour supply et commercial.
          // Les vues direction et le périmètre des exclusions admin restent fermés.
          const supplyStock =
            ["supply", "commercial"].includes(role) &&
            req.method === "GET" &&
            url.searchParams.get("view") === "stock" &&
            !url.searchParams.has("adminExport") &&
            !url.searchParams.has("scope");
          const ownStock =
            role === "am" &&
            req.method === "GET" &&
            url.searchParams.get("view") === "stock" &&
            url.searchParams.get("amId") === req.auth.user.managerId &&
            !url.searchParams.has("adminExport") &&
            !url.searchParams.has("scope");
          if (
            !["admin", "director"].includes(role) &&
            !supplyStock &&
            !ownStock
          )
            throw new AuthError("Accès non autorisé pour votre profil.", 403);
        }
        if (path === "/api/supply-requests") {
          const requested = url.searchParams.get("role");
          if (role !== "admin" && requested && requested !== role)
            throw new AuthError("Accès non autorisé pour votre profil.", 403);
          if (!["admin", "supply", "commercial", "am"].includes(role))
            throw new AuthError("Accès non autorisé pour votre profil.", 403);
          if (
            role === "am" &&
            url.searchParams.has("managerId") &&
            url.searchParams.get("managerId") !== req.auth.user.managerId
          )
            throw new AuthError("Ce réseau ne vous appartient pas.", 403);
        }
        return false;
      } catch (e) {
        json(
          res,
          {
            error:
              e instanceof AuthError
                ? e.message
                : "Authentification indisponible. Vérifiez PostgreSQL local.",
          },
          e instanceof AuthError ? e.status : 503,
        );
        return true;
      }
    },
    close: () => (closing ||= pool?.end()),
  };
}
