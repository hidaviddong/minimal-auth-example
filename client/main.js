import { createOidc, oidcEarlyInit } from "oidc-spa/core";

const DEMO_VIDEO_URL = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
const { shouldLoadApp } = oidcEarlyInit({ BASE_URL: import.meta.env.BASE_URL });

if (shouldLoadApp) {
  const oidc = await createOidc({
    issuerUri: import.meta.env.VITE_OIDC_ISSUER_URL,
    clientId: import.meta.env.VITE_OIDC_CLIENT_ID,
    scopes: ["profile", "email"],
  });

  const app = document.getElementById("app");

  if (!oidc.isUserLoggedIn) {
    app.innerHTML = `
      <select id="lang">
        <option value="en">English</option>
        <option value="zh-CN">简体中文</option>
        <option value="zh-TW">繁體中文</option>
      </select>
      <button id="login">Log in</button>
    `;
    document.getElementById("login").onclick = () =>
      oidc.login({ extraQueryParams: { ui_locales: document.getElementById("lang").value } });
  } else {
    const user = oidc.getDecodedIdToken();
    app.innerHTML = `
      <p>Logged in as <b id="user"></b></p>
      <video src="${DEMO_VIDEO_URL}" controls muted playsinline width="220" style="display:block;margin:8px 0;border-radius:8px;"></video>
      <button id="call-api">Call /api/me</button>
      <button id="post-threads">Post Video to Threads</button>
      <button id="logout">Log out</button>
      <pre id="result"></pre>
    `;
    document.getElementById("user").textContent = user.email ?? user.preferred_username ?? user.sub;
    const result = document.getElementById("result");

    const postVideo = async () => {
      const { accessToken } = await oidc.getTokens();
      result.textContent = "Posting demo video to Threads (waiting ~15-30s for Meta)...";
      const res = await fetch("http://localhost:4000/api/threads/post", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await res.json();

      // Google / 邮箱登录但未绑定 Threads -> 走 Keycloak Account Linking 一键绑定并自动回来继续发
      if (data.code === "THREADS_NOT_LINKED") {
        result.textContent = "Threads not linked yet. Redirecting to link Threads...";
        return oidc.goToAuthServer({ extraQueryParams: { kc_action: "idp_link:threads" } });
      }
      result.textContent = JSON.stringify(data, null, 2);
    };

    document.getElementById("logout").onclick = () => oidc.logout({ redirectTo: "home" });
    document.getElementById("post-threads").onclick = postVideo;
    document.getElementById("call-api").onclick = async () => {
      const { accessToken } = await oidc.getTokens();
      const res = await fetch("http://localhost:4000/api/me", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      result.textContent = JSON.stringify(await res.json(), null, 2);
    };

    // 刚从 Keycloak 绑定 Threads 回来 -> 自动继续发视频
    if (
      oidc.backFromAuthServer?.extraQueryParams.kc_action === "idp_link:threads" &&
      oidc.backFromAuthServer.result.kc_action_status === "success"
    ) {
      postVideo();
    }
  }
}
