# Galen Office Web
Private chat for a single OpenAI-compatible inference endpoint. No third-party JS, no external database, no dependencies; Node.js 20+.

## Deployment checklist
1. Establish a private network route from the web server to the office model (e.g. Tailscale, with narrowly scoped access). Do not expose the inference port publicly.
2. Copy this directory to /opt/galen-office. Use root ownership and read-only permissions for the service user. Create /etc/galen-office.env (root-owned, mode 0600) with GALEN_UPSTREAM_BASE_URL, GALEN_UPSTREAM_API_KEY and GALEN_UPSTREAM_MODEL. The base URL must include /v1. Never commit actual credentials.
3. Install the systemd unit and start it. The upstream proxy binds only 127.0.0.1:3971.
4. Use sudo htpasswd -cB /etc/nginx/galen-office.htpasswd office (interactive; do not put the password on a command line). Restrict file access to root and the Nginx worker group.
5. Install the Nginx zone in the http context and include the location snippet only in the existing HTTPS server block. Run nginx -t before reload. The gate covers all app assets and API routes. Existing installer/update URLs are not changed. Optionally replace the exact root route with a redirect to /app/ after verifying compatibility.
6. Verify unauthenticated GET /app/ and /app/api/config plus unauthenticated POST /app/api/chat return 401. With valid credentials, confirm assets, configuration, streaming chat, stop and mobile layout. Verify that direct access to the loopback port is not possible from the internet. Use HTTPS only.

History lives in localStorage on the current browser and is not synchronized. Two simultaneous generations, 300-second timeout, 4096 maximum output tokens. Context window is determined by the inference server; this MVP does not yet summarize history. No agent tools or attachments. Basic Auth is browser-managed and does not provide a reliable logout button; close the browser session on shared devices. The app is separate from the desktop build and existing download website.
