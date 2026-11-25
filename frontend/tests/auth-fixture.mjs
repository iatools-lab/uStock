// Injection de session réservée aux anciens parcours de présentation.
export const fixtureSession = {
  user: {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Utilisateur test",
    email: "test@example.org",
    role: "admin",
    managerId: null,
    mustChangePassword: false,
  },
  csrf: "test-csrf",
};
export function fixtureAuth() {
  return {
    async handle(req, res) {
      const url = new URL(req.url, "http://localhost");
      req.auth = fixtureSession;
      if (url.pathname === "/api/auth/session") {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(fixtureSession));
        return true;
      }
      if (url.pathname === "/api/auth/config") {
        res.setHeader("Content-Type", "application/json");
        res.end('{"googleClientId":null}');
        return true;
      }
      return false;
    },
    close: async () => {},
  };
}
