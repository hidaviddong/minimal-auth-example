import { createServer } from "node:http";
import { createRemoteJWKSet, jwtVerify } from "jose";

const ISSUER = process.env.OIDC_ISSUER_URL;
const JWKS = createRemoteJWKSet(new URL(`${ISSUER}/protocol/openid-connect/certs`));
const THREADS_API = "https://graph.threads.com/v1.0";
const DEMO_VIDEO_URL =
  "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const send = (res, status, data) => {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
  });
  res.end(data === undefined ? undefined : JSON.stringify(data));
};

async function postDemoVideoToThreads(keycloakToken) {
  // 1. 从 Keycloak Broker 取出用户的 Threads Access Token
  // ⚠️ 注意：Keycloak SSO Session（如 14~30 天）只管网站登录态；
  //    Keycloak Broker 里存的是 Meta 签发的「1 小时短效 Token」（Threads 无标准 refresh_token）。
  //    生产环境必须在用户登录后 1 小时内，由业务后端调一次：
  //      GET https://graph.threads.com/access_token?grant_type=th_exchange_token&client_secret=<THREADS_APP_SECRET>&access_token=<short_token>
  //    升级成「60 天长效 Token」加密存入业务库（到期前用 th_refresh_token 续期），否则 1 小时后发帖会报 code 190 过期。
  const brokerRes = await fetch(`${ISSUER}/broker/threads/token`, {
    headers: { Authorization: `Bearer ${keycloakToken}` },
  });
  const brokerText = await brokerRes.text();
  if (brokerRes.status === 400) {
    const err = new Error("Current account has not linked Threads yet.");
    err.code = "THREADS_NOT_LINKED";
    err.status = 412;
    throw err;
  }
  if (!brokerRes.ok) throw new Error(`Keycloak broker error (${brokerRes.status}): ${brokerText}`);

  const threadsToken = brokerText.startsWith("{")
    ? JSON.parse(brokerText).access_token
    : new URLSearchParams(brokerText).get("access_token");

  // 2. 获取 Threads 用户 ID
  const me = await fetch(`${THREADS_API}/me?fields=id,username&access_token=${threadsToken}`).then((r) => r.json());
  if (me.error?.code === 190) {
    throw new Error(
      `Threads 1 小时短效 Token 已过期 (code 190)。生产环境请在登录后 1 小时内通过 th_exchange_token 换 60 天长效 Token 存业务库。原始错误: ${me.error.message}`
    );
  }
  if (!me.id) throw new Error(`Threads /me error: ${JSON.stringify(me)}`);
  console.log("[threads] user:", me.username, me.id);

  // 3. 创建视频容器（VIDEO 必须是公网 HTTPS MP4）
  const container = await fetch(`${THREADS_API}/${me.id}/threads`, {
    method: "POST",
    body: new URLSearchParams({
      media_type: "VIDEO",
      video_url: DEMO_VIDEO_URL,
      text: "Hello from Keycloak + Threads API!",
      access_token: threadsToken,
    }),
  }).then((r) => r.json());
  if (!container.id) throw new Error(`Create container error: ${JSON.stringify(container)}`);
  console.log("[threads] container:", container.id);

  // 4. 轮询 Meta 视频转码状态直到 FINISHED
  for (let i = 0; i < 30; i++) {
    await sleep(3000);
    const s = await fetch(`${THREADS_API}/${container.id}?fields=status,error_message&access_token=${threadsToken}`).then((r) => r.json());
    console.log(`[threads] status #${i + 1}:`, s.status);
    if (s.status === "FINISHED") break;
    if (s.status === "ERROR" || s.status === "EXPIRED") throw new Error(s.error_message || s.status);
  }

  // 5. 发布并获取帖子链接
  const pub = await fetch(`${THREADS_API}/${me.id}/threads_publish`, {
    method: "POST",
    body: new URLSearchParams({ creation_id: container.id, access_token: threadsToken }),
  }).then((r) => r.json());
  if (!pub.id) throw new Error(`Publish error: ${JSON.stringify(pub)}`);

  const post = await fetch(`${THREADS_API}/${pub.id}?fields=id,permalink&access_token=${threadsToken}`).then((r) => r.json());
  console.log("[threads] published:", post.permalink);
  return { id: pub.id, username: me.username, permalink: post.permalink };
}

createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204);

  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return send(res, 401, { error: "Missing Bearer token" });

  try {
    const { payload } = await jwtVerify(token, JWKS, { issuer: ISSUER });

    if (req.method === "GET" && req.url === "/api/me") {
      return send(res, 200, { userId: payload.sub, email: payload.email, name: payload.name });
    }
    if (req.method === "POST" && req.url === "/api/threads/post") {
      return send(res, 200, await postDemoVideoToThreads(token));
    }
    return send(res, 404, { error: "Not found" });
  } catch (err) {
    send(res, err.status || 400, { code: err.code, error: err.message });
  }
}).listen(4000, () => console.log("Server listening on http://localhost:4000"));
