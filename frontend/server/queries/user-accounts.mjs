import { randomUUID } from "node:crypto";
import { signatureImage } from "../signature-image.mjs";
import {
  AuthError,
  gmail,
  hashPassword,
  verifyPassword,
  safeUser,
  secret,
  digest,
} from "../auth-security.mjs";

export function userAccounts(pool) {
  const q = async (sql, args = []) => (await pool.query(sql, args)).rows;
  let dummy;
  async function transaction(fn) {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(hashtext('ustock-users'))");
      const value = await fn(c);
      await c.query("COMMIT");
      return value;
    } catch (e) {
      await c.query("ROLLBACK");
      if (e.code === "23505")
        throw new AuthError(
          "Cette adresse Gmail ou ce réseau AM est déjà utilisé.",
          409,
        );
      throw e;
    } finally {
      c.release();
    }
  }
  async function rate(bucket, maximum) {
    const [r] = await q(
      "INSERT INTO identity.rate_limit(bucket,count,expires_at) VALUES($1,1,now()+interval '15 minutes') ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN identity.rate_limit.expires_at<now() THEN 1 ELSE identity.rate_limit.count+1 END,expires_at=CASE WHEN identity.rate_limit.expires_at<now() THEN now()+interval '15 minutes' ELSE identity.rate_limit.expires_at END RETURNING count",
      [digest(bucket)],
    );
    if (r.count > maximum)
      throw new AuthError(
        "Trop de tentatives. Réessayez dans 15 minutes.",
        429,
      );
  }
  async function session(user) {
    const token = secret(),
      csrf = secret();
    await q("DELETE FROM identity.session WHERE expires_at<now()");
    await q(
      "INSERT INTO identity.session(token_hash,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '8 hours')",
      [digest(token), user.id, csrf],
    );
    await q("UPDATE identity.app_user SET last_login_at=now() WHERE id=$1", [
      user.id,
    ]);
    return { token, csrf, user: safeUser(user) };
  }
  return {
    async signature(userId,profile='admin') {
      return (
        (
          await q(
            "SELECT image FROM identity.user_signature WHERE user_id=$1 AND profile=$2",
            [userId,profile],
          )
        )[0]?.image || null
      );
    },
    async saveSignature(userId, image,profile='admin') {
      const normalized = signatureImage(image);
      if (normalized)
        await q(
          "INSERT INTO identity.user_signature(user_id,profile,image) VALUES($1,$2,$3) ON CONFLICT(user_id,profile) DO UPDATE SET image=excluded.image,updated_at=now()",
          [userId,profile,normalized],
        );
      else
        await q("DELETE FROM identity.user_signature WHERE user_id=$1 AND profile=$2", [
          userId,profile,
        ]);
      return normalized;
    },
    rate,
    async getSession(token) {
      if (!token || !/^[\w-]{43}$/.test(token)) return null;
      const [r] = await q(
        "SELECT u.*,s.csrf FROM identity.session s JOIN identity.app_user u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active",
        [digest(token)],
      );
      return r ? { user: safeUser(r), csrf: r.csrf } : null;
    },
    logout: (token) =>
      q("DELETE FROM identity.session WHERE token_hash=$1", [
        digest(token || ""),
      ]),
    async login(email, value) {
      let normalized;
      try {
        normalized = gmail(email);
      } catch {
        normalized = "invalid";
      }
      const [user] = await q("SELECT * FROM identity.app_user WHERE email=$1", [
        normalized,
      ]);
      dummy ||= hashPassword(secret());
      const valid = await verifyPassword(
        value,
        user?.password_hash || (await dummy),
      );
      if (!valid || !user?.active)
        throw new AuthError("Gmail ou mot de passe incorrect.", 401);
      return session(user);
    },
    async challenge() {
      const token = secret(),
        nonce = secret();
      await q("DELETE FROM identity.google_challenge WHERE expires_at<now()");
      await q(
        "INSERT INTO identity.google_challenge VALUES($1,$2,now()+interval '5 minutes')",
        [digest(token), nonce],
      );
      return { token, nonce };
    },
    async google(payload, token) {
      const [challenge] = await q(
        "DELETE FROM identity.google_challenge WHERE token_hash=$1 AND expires_at>now() RETURNING nonce",
        [digest(token || "")],
      );
      if (
        !challenge ||
        payload.nonce !== challenge.nonce ||
        payload.email_verified !== true ||
        !payload.sub
      )
        throw new AuthError("Connexion Google invalide. Réessayez.", 401);
      if (
        !String(payload.email).toLowerCase().endsWith("@gmail.com") &&
        (!payload.hd ||
          !String(payload.email)
            .toLowerCase()
            .endsWith("@" + String(payload.hd).toLowerCase()))
      )
        throw new AuthError(
          "Utilisez votre compte Google Workspace professionnel.",
          401,
        );
      const email = gmail(payload.email);
      const user = await transaction(async (c) => {
        const {
          rows: [u],
        } = await c.query(
          "SELECT * FROM identity.app_user WHERE email=$1 FOR UPDATE",
          [email],
        );
        if (!u?.active || (u.google_sub && u.google_sub !== payload.sub))
          throw new AuthError(
            "Ce compte n’est pas autorisé. Contactez votre administrateur.",
            403,
          );
        await c.query(
          "UPDATE identity.app_user SET google_sub=$1 WHERE id=$2",
          [payload.sub, u.id],
        );
        return { ...u, google_sub: payload.sub };
      });
      return session(user);
    },
    async list() {
      return (
        await q("SELECT * FROM identity.app_user ORDER BY name,email")
      ).map(safeUser);
    },
    async delivery(userId, send) {
      const id = randomUUID();
      await q(
        "INSERT INTO identity.delivery(id,user_id,status) VALUES($1,$2,'PENDING')",
        [id, userId],
      );
      try {
        await send();
        await q(
          "UPDATE identity.delivery SET status='SENT',sent_at=now() WHERE id=$1",
          [id],
        );
        return true;
      } catch {
        await q("UPDATE identity.delivery SET status='FAILED' WHERE id=$1", [
          id,
        ]);
        return false;
      }
    },
    async changePassword(userId, current, next) {
      const encoded = await hashPassword(next);
      return transaction(async (c) => {
        const {
          rows: [u],
        } = await c.query(
          "SELECT * FROM identity.app_user WHERE id=$1 FOR UPDATE",
          [userId],
        );
        if (!u?.active) throw new AuthError("Compte indisponible.", 401);
        if (
          !u.must_change_password &&
          !(await verifyPassword(current, u.password_hash))
        )
          throw new AuthError("Le mot de passe actuel est incorrect.", 400);
        await c.query(
          "UPDATE identity.app_user SET password_hash=$1,must_change_password=false,version=version+1,updated_at=now() WHERE id=$2",
          [encoded, userId],
        );
        await c.query("DELETE FROM identity.session WHERE user_id=$1", [
          userId,
        ]);
        await c.query(
          "INSERT INTO identity.audit(actor_id,subject_id,action) VALUES($1,$1,'PASSWORD_CHANGED')",
          [userId],
        );
        return { changed: true };
      });
    },
    async save(body, actor, { managerIds = [] } = {}) {
      const name = String(body.name || "").trim(),
        email = gmail(body.email);
      if (!name || name.length > 200)
        throw new AuthError("Le nom est obligatoire (200 caractères maximum).");
      if (
        ![
          "admin",
          "director",
          "supply",
          "commercial",
          "am",
          "dile",
          "shop",
        ].includes(body.role)
      )
        throw new AuthError("Rôle invalide.");
      const managerId = ["am", "dile", "shop"].includes(body.role)
        ? String(body.managerId || "")
        : null;
      if (
        ["am", "dile", "shop"].includes(body.role) &&
        !managerIds.includes(managerId)
      )
        throw new AuthError("Choisissez un Area manager du référentiel Upya.");
      if (body.active !== undefined && typeof body.active !== "boolean")
        throw new AuthError("Statut invalide.");
      const encoded = body.password ? await hashPassword(body.password) : null;
      return transaction(async (c) => {
        let u;
        if (body.id) {
          ({
            rows: [u],
          } = await c.query(
            "SELECT * FROM identity.app_user WHERE id=$1 FOR UPDATE",
            [body.id],
          ));
          if (!u) throw new AuthError("Utilisateur introuvable.", 404);
          if (u.version !== body.version)
            throw new AuthError("Ce profil a changé. Actualisez.", 409);
          if (
            u.id === actor.id &&
            (body.role !== "admin" || body.active === false)
          )
            throw new AuthError(
              "Vous ne pouvez pas désactiver votre propre compte administrateur.",
            );
          if (encoded)
            throw new AuthError(
              "Utilisez l’action Réinitialiser le mot de passe.",
            );
          await c.query(
            "UPDATE identity.app_user SET name=$1,email=$2,role=$3,manager_id=$4,active=$5,google_sub=CASE WHEN email=$2 THEN google_sub ELSE NULL END,version=version+1,updated_at=now() WHERE id=$6",
            [name, email, body.role, managerId, body.active ?? u.active, u.id],
          );
          if (
            u.role !== body.role ||
            u.manager_id !== managerId ||
            u.email !== email ||
            body.active === false
          )
            await c.query("DELETE FROM identity.session WHERE user_id=$1", [
              u.id,
            ]);
        } else {
          const id = randomUUID();
          await c.query(
            "INSERT INTO identity.app_user(id,name,email,role,manager_id,password_hash,must_change_password,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
            [
              id,
              name,
              email,
              body.role,
              managerId,
              encoded,
              Boolean(encoded),
              body.active ?? true,
            ],
          );
          u = { id };
        }
        const {
          rows: [r],
        } = await c.query("SELECT * FROM identity.app_user WHERE id=$1", [
          u.id,
        ]);
        const {
          rows: [admins],
        } = await c.query(
          "SELECT count(*)::int n FROM identity.app_user WHERE active AND role='admin'",
        );
        if (!admins.n)
          throw new AuthError("Conservez au moins un administrateur actif.");
        await c.query(
          "INSERT INTO identity.audit(actor_id,subject_id,action) VALUES($1,$2,$3)",
          [actor.id, u.id, body.id ? "USER_UPDATED" : "USER_CREATED"],
        );
        return safeUser(r);
      });
    },
    async resetPassword(body, actor) {
      if (body.id === actor.id)
        throw new AuthError(
          "Utilisez Changer mon mot de passe pour votre propre compte.",
        );
      const temporaryPassword = secret().slice(0, 20),
        encoded = await hashPassword(temporaryPassword);
      return transaction(async (c) => {
        const {
          rows: [u],
        } = await c.query(
          "SELECT * FROM identity.app_user WHERE id=$1 FOR UPDATE",
          [body.id],
        );
        if (!u) throw new AuthError("Utilisateur introuvable.", 404);
        if (u.version !== body.version)
          throw new AuthError("Ce profil a changé. Actualisez.", 409);
        await c.query(
          "UPDATE identity.app_user SET password_hash=$1,must_change_password=true,version=version+1,updated_at=now() WHERE id=$2",
          [encoded, u.id],
        );
        await c.query("DELETE FROM identity.session WHERE user_id=$1", [u.id]);
        await c.query(
          "INSERT INTO identity.audit(actor_id,subject_id,action) VALUES($1,$2,'PASSWORD_RESET')",
          [actor.id, u.id],
        );
        return { temporaryPassword };
      });
    },
    async bootstrap(email, name, initialPassword) {
      const normalized = gmail(email),
        temporaryPassword = initialPassword || secret().slice(0, 20),
        encoded = await hashPassword(temporaryPassword);
      if (!String(name || "").trim()||String(name).length>200)
        throw new AuthError("Le nom est obligatoire.");
      return transaction(async (c) => {
        const {
          rows: [r],
        } = await c.query("SELECT count(*)::int n FROM identity.app_user");
        if (r.n)
          throw new AuthError(
            "Un compte existe déjà. Utilisez la gestion des utilisateurs.",
          );
        await c.query(
          "INSERT INTO identity.app_user(id,name,email,role,password_hash,must_change_password) VALUES($1,$2,$3,'admin',$4,true)",
          [randomUUID(), name, normalized, encoded],
        );
        return { email: normalized, temporaryPassword };
      });
    },
  };
}
