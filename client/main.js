import { createOidc, oidcEarlyInit } from "oidc-spa/core";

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
      <button id="call-api">Call /api/me</button>
      <button id="logout">Log out</button>
      <pre id="result"></pre>
    `;
    document.getElementById("user").textContent = user.email ?? user.sub;

    document.getElementById("logout").onclick = () => oidc.logout({ redirectTo: "home" });
    document.getElementById("call-api").onclick = async () => {
      const { accessToken } = await oidc.getTokens();
      const res = await fetch("http://localhost:4000/api/me", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      document.getElementById("result").textContent = JSON.stringify(await res.json(), null, 2);
    };
  }
}
