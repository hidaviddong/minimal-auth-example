# Minimal Auth Example

1. `cp client/.env.example client/.env && cp server/.env.example server/.env`，填入分配的 `OIDC_ISSUER_URL` 和 `OIDC_CLIENT_ID`
2. 启动后端：`cd server && npm i && npm start`
3. 启动前端：`cd client && npm i && npm run dev`，浏览器打开 http://localhost:5173
