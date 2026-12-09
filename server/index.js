import { createServer } from "node:http";
import { createRemoteJWKSet, jwtVerify } from "jose";

const ISSUER = process.env.OIDC_ISSUER_URL;
const JWKS = createRemoteJWKSet(new URL(`${ISSUER}/protocol/openid-connect/certs`));

const send = (res, status, data) => {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Authorization",
  });
  res.end(data === undefined ? undefined : JSON.stringify(data));
};

createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204);
  if (req.url !== "/api/me") return send(res, 404, { error: "Not found" });

  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return send(res, 401, { error: "Missing Bearer token" });

  try {
    const { payload } = await jwtVerify(token, JWKS, { issuer: ISSUER });
    send(res, 200, { userId: payload.sub, email: payload.email, name: payload.name });
  } catch (err) {
    send(res, 401, { error: "Invalid token", detail: err.message });
  }
}).listen(4000, () => console.log("Server listening on http://localhost:4000"));
