# Remote mode (claude.ai custom connector, e.g. from your phone)

`PSN_MCP_TRANSPORT=http` serves the same tools over Streamable HTTP instead of stdio.

- Endpoint: `/mcp/<PSN_MCP_SECRET>`. There are no user accounts, so this secret path is
  the only protection: treat the whole URL like a password. Every other path returns
  404, and the path is never logged.
- Credentials come from `PSN_NPSSO` (get it at
  https://ca.account.sony.com/api/v1/ssocookie while signed in to playstation.com).
  An NPSSO lasts about two months; update the secret when account tools start failing.
- The browser-login tools (`psn_begin_login` etc.) are not offered in this mode.
- Responses are JSON (no SSE), and each request gets a fresh, stateless server.

| Variable | Default | |
| --- | --- | --- |
| `PSN_MCP_TRANSPORT` | stdio | `http` for remote mode |
| `PSN_MCP_SECRET` | (required) | at least 24 of `A-Z a-z 0-9 - _`, e.g. `openssl rand -hex 32` |
| `PSN_NPSSO` | | your NPSSO |
| `HOST` / `PORT` | `127.0.0.1` / `8000` | the Dockerfile sets `0.0.0.0` |
| `PSN_STORE_LOCALE` | `en-us` | e.g. `en-gb` |

## Fly.io

Use the Dockerfile and fly.toml that Fly Launch generates, and make sure that:

- `[env]` in fly.toml sets `PSN_MCP_TRANSPORT = "http"`, `HOST = "0.0.0.0"` and a `PORT`
  equal to `[http_service] internal_port`;
- `PSN_NPSSO` and `PSN_MCP_SECRET` are set as Fly secrets.

Then add `https://<app>.fly.dev/mcp/<PSN_MCP_SECRET>` in claude.ai under
Settings → Connectors → Add custom connector (no authentication).
