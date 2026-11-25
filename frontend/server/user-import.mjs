import { GoogleAuth } from "google-auth-library";
import nodemailer from "nodemailer";
import { AuthError, gmail, secret, digest } from "./auth-security.mjs";
const normalized = (v) =>
  String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const roleMap = {
  admin: "admin",
  administrateur: "admin",
  directeur: "director",
  directeurgeneral: "director",
  director: "director",
  dg: "director",
  supply: "supply",
  supplychain: "supply",
  commercial: "commercial",
  areamanager: "am",
  am: "am",
  dile: "dile",
  dille: "dile",
  boutique: "shop",
  shop: "shop",
  pointrelais: "shop",
};
export function parseUsersSheet(values, existing, managers) {
  if (!Array.isArray(values) || values.length < 2)
    throw new AuthError("La feuille ne contient aucun compte.");
  if (values.length > 501)
    throw new AuthError("Import limité à 500 comptes à la fois.");
  const headers = values[0].map(normalized);
  const index = (aliases) => headers.findIndex((h) => aliases.includes(h));
  const name = index(["nom", "name", "nomcomplet"]),
    email = index(["gmail", "email", "adresseemail"]),
    role = index(["role"]),
    manager = index([
      "managerid",
      "matriculeareamanager",
      "matriculeam",
      "areamanager",
      "matriculedestinataire",
      "recipientid",
      "agentnumber",
      "matriculedile",
      "matriculeboutique",
    ]);
  if ([name, email, role].some((i) => i < 0))
    throw new AuthError(
      "Colonnes requises : Nom, Gmail (ou Email), Rôle. Pour les AM : Matricule AM.",
    );
  const seen = new Set(),
    seenManagers = new Set(
      existing
        .filter((u) => ["am", "dile", "shop"].includes(u.role) && u.active)
        .map((u) => `${u.role}:${u.managerId}`),
    );
  return values
    .slice(1)
    .filter((row) => row.some((v) => String(v || "").trim()))
    .map((r, i) => {
      const user = {
        name: String(r[name] || "").trim(),
        email: String(r[email] || "")
          .trim()
          .toLowerCase(),
        role: roleMap[normalized(r[role])] || "",
        managerId: manager < 0 ? "" : String(r[manager] || "").trim(),
      };
      let error = "";
      try {
        gmail(user.email);
        if (!user.name || user.name.length > 200)
          throw new Error("Nom manquant ou trop long.");
        if (!user.role) throw new Error("Rôle inconnu.");
        if (seen.has(user.email))
          throw new Error("Adresse répétée dans la feuille.");
        seen.add(user.email);
        if (existing.some((u) => u.email === user.email))
          return { ...user, row: i + 2, status: "EXISTS", error: "" };
        if (["am", "dile", "shop"].includes(user.role)) {
          if (
            !managers.some(
              (m) =>
                m.id === user.managerId && (!m.type || m.type === user.role),
            )
          )
            throw new Error("Matricule AM absent du référentiel.");
          if (seenManagers.has(`${user.role}:${user.managerId}`))
            throw new Error("Ce réseau AM possède déjà un compte actif.");
          seenManagers.add(`${user.role}:${user.managerId}`);
        }
      } catch (e) {
        error = e.message;
      }
      return { ...user, row: i + 2, status: error ? "INVALID" : "NEW", error };
    });
}
export function createUserImport({
  environment,
  accounts,
  managerChoices,
  loadSheet,
  sendMail,
}) {
  const sheetsReady = Boolean(
    loadSheet ||
    (environment.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
      environment.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY),
  );
  const smtpReady = Boolean(
    sendMail ||
    (environment.SMTP_HOST &&
      environment.SMTP_PORT &&
      environment.SMTP_FROM &&
      environment.SMTP_USER &&
      environment.SMTP_PASSWORD &&
      environment.PUBLIC_ORIGIN),
  );
  let transport;
  function mailer() {
    if (!smtpReady)
      throw new AuthError(
        "Configurez SMTP et PUBLIC_ORIGIN avant de créer et envoyer les accès.",
        503,
      );
    if (sendMail) return null;
    transport ||= nodemailer.createTransport({
      host: environment.SMTP_HOST,
      port: Number(environment.SMTP_PORT),
      secure: Number(environment.SMTP_PORT) === 465,
      requireTLS: Number(environment.SMTP_PORT) !== 465,
      auth: { user: environment.SMTP_USER, pass: environment.SMTP_PASSWORD },
      connectionTimeout: 10000,
      socketTimeout: 15000,
    });
    return transport;
  }
  async function rows(body) {
    if (!sheetsReady)
      throw new AuthError(
        "Configurez le compte de service Google Sheets pour importer les utilisateurs.",
        503,
      );
    const source = String(body.spreadsheet || "").trim(),
      id =
        source.match(
          /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)(?:\/|$)/,
        )?.[1] || (/^[\w-]{20,160}$/.test(source) ? source : null);
    const sheet = String(body.sheet || "Utilisateurs").trim();
    if (!id || !sheet || sheet.length > 100)
      throw new AuthError("Lien Google Sheets ou nom d’onglet invalide.");
    let values;
    if (loadSheet) values = await loadSheet(id, sheet);
    else {
      const auth = new GoogleAuth({
        credentials: {
          client_email: environment.GOOGLE_SERVICE_ACCOUNT_EMAIL,
          private_key:
            environment.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.replaceAll(
              "\\n",
              "\n",
            ),
        },
        scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
      });
      try {
        const client = await auth.getClient();
        const response = await client.request({
          url: `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent("'" + sheet.replaceAll("'", "''") + "'!A1:Z502")}`,
          timeout: 15000,
        });
        values = response.data.values;
      } catch {
        throw new AuthError(
          "Feuille inaccessible. Vérifiez le lien et son partage avec le compte de service.",
          400,
        );
      }
    }
    const [existing, choices] = await Promise.all([
      accounts.list(),
      managerChoices(),
    ]);
    const preview = parseUsersSheet(values, existing, choices.areaManagers);
    return {
      rows: preview,
      fingerprint: digest(JSON.stringify(preview)),
      smtpReady,
      sheetsReady,
    };
  }
  async function deliver(user, password) {
    const message = {
      from: environment.SMTP_FROM,
      to: user.email,
      subject: "Vos accès uStock",
      text: `Bonjour ${user.name},\n\nVotre compte uStock est prêt.\nAdresse de connexion : ${new URL("/login", environment.PUBLIC_ORIGIN || "http://localhost:5173")}\nIdentifiant : ${user.email}\nMot de passe temporaire : ${password}\n\nChoisissez un nouveau mot de passe à votre première connexion.\n\nL’équipe uStock`,
    };
    return accounts.delivery(user.id, () =>
      sendMail
        ? sendMail(message)
        : mailer()
            .sendMail(message)
            .then((r) => {
              if (!r.accepted?.length) throw Error("Non accepté");
            }),
    );
  }
  return {
    status: () => ({ smtpReady, sheetsReady }),
    preview: rows,
    async execute(body, actor) {
      const current = await rows(body);
      if (current.fingerprint !== body.fingerprint)
        throw new AuthError(
          "La feuille ou les comptes ont changé. Rechargez l’aperçu.",
          409,
        );
      if (current.rows.some((r) => r.status === "INVALID"))
        throw new AuthError("Corrigez les lignes invalides avant l’import.");
      const selected =
        body.emails ||
        current.rows
          .filter((r) => r.status === "NEW")
          .slice(0, 5)
          .map((r) => r.email);
      if (
        !Array.isArray(selected) ||
        selected.length > 5 ||
        !selected.length ||
        new Set(selected).size !== selected.length ||
        selected.some((email) => !current.rows.some((r) => r.email === email))
      )
        throw new AuthError("Sélectionnez entre 1 et 5 comptes par lot.");
      const smtp = mailer();
      if (smtp)
        try {
          await smtp.verify();
        } catch {
          throw new AuthError(
            "Connexion SMTP impossible. Aucun compte créé.",
            503,
          );
        }
      const managers = (await managerChoices()).areaManagers.map((m) => m.id),
        results = [];
      for (const r of current.rows.filter((r) => selected.includes(r.email))) {
        if (r.status === "EXISTS") {
          results.push({ email: r.email, status: "EXISTS" });
          continue;
        }
        const temporaryPassword = secret().slice(0, 20);
        try {
          const user = await accounts.save(
            { ...r, password: temporaryPassword },
            actor,
            { managerIds: managers },
          );
          const sent = await deliver(user, temporaryPassword);
          results.push({
            id: user.id,
            email: user.email,
            status: sent ? "SENT" : "MAIL_FAILED",
          });
        } catch (e) {
          results.push({
            email: r.email,
            status: "FAILED",
            error: e instanceof AuthError ? e.message : "Création impossible.",
          });
        }
      }
      return { results };
    },
    async sendAccess(body, actor) {
      const smtp = mailer();
      if (smtp)
        try {
          await smtp.verify();
        } catch {
          throw new AuthError(
            "Connexion SMTP impossible. Mot de passe inchangé.",
            503,
          );
        }
      const user = (await accounts.list()).find((u) => u.id === body.id);
      if (!user?.active) throw new AuthError("Compte actif introuvable.");
      const { temporaryPassword } = await accounts.resetPassword(body, actor);
      const sent = await deliver(user, temporaryPassword);
      return {
        sent,
        message: sent
          ? "Accès envoyés."
          : "Envoi échoué. Réessayez l’envoi des accès.",
      };
    },
  };
}
