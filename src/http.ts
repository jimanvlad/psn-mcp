import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createMcpHandler, type McpServer } from "@modelcontextprotocol/server";

/**
 * Serve the MCP server over Streamable HTTP for remote clients (e.g. a claude.ai
 * custom connector).
 *
 * The server has no user accounts, so the endpoint lives at a secret path:
 * `/mcp/<PSN_MCP_SECRET>`. Every other path returns 404. Treat the full URL like a
 * password. The path is never logged.
 *
 * Responses are plain JSON (no SSE streaming) and the handler is stateless: a fresh
 * protocol server is built for each request.
 */
export interface HttpOptions {
  host: string;
  port: number;
  secret: string;
  createServer: () => McpServer;
}

const SECRET_PATTERN = /^[A-Za-z0-9_-]{24,}$/;

export function validateSecret(secret: string | undefined): string {
  if (!secret || !SECRET_PATTERN.test(secret)) {
    throw new Error(
      "PSN_MCP_SECRET must be at least 24 letters, digits, '-' or '_' in HTTP mode, " +
        "because the secret URL path is the only thing protecting the endpoint. " +
        "Generate one with: openssl rand -hex 32",
    );
  }
  return secret;
}

const SKIPPED_REQUEST_HEADERS = new Set([
  "host",
  "connection",
  "keep-alive",
  "content-length",
  "transfer-encoding",
  "upgrade",
]);

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer));
  }
  return Buffer.concat(chunks);
}

function toWebRequest(req: IncomingMessage, path: string, body: Buffer): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined || SKIPPED_REQUEST_HEADERS.has(name)) continue;
    if (Array.isArray(value)) {
      for (const v of value) headers.append(name, v);
    } else {
      headers.set(name, value);
    }
  }
  const method = req.method ?? "GET";
  return new Request(`http://localhost${path}`, {
    method,
    headers,
    body:
      method === "GET" || method === "HEAD" || body.length === 0
        ? undefined
        : new Uint8Array(body),
  });
}

async function writeWebResponse(res: ServerResponse, response: Response): Promise<void> {
  response.headers.forEach((value, name) => res.setHeader(name, value));
  res.statusCode = response.status;
  res.end(Buffer.from(await response.arrayBuffer()));
}

export function serveHttp(options: HttpOptions): void {
  const mcpPath = `/mcp/${validateSecret(options.secret)}`;
  const handler = createMcpHandler(() => options.createServer(), {
    responseMode: "json",
    onerror: (error) => console.error("mcp error:", error.message),
  });

  const server = createServer(async (req, res) => {
    try {
      const path = (req.url ?? "/").split("?")[0];
      if (path !== mcpPath) {
        res.statusCode = 404;
        res.end("Not found");
        return;
      }
      // JSON-only, stateless server: no server-to-client SSE stream to offer.
      if (req.method === "GET") {
        res.statusCode = 405;
        res.setHeader("Allow", "POST, DELETE");
        res.end();
        return;
      }
      const body = await readBody(req);
      const response = await handler.fetch(toWebRequest(req, path, body));
      await writeWebResponse(res, response);
    } catch (error) {
      console.error("http error:", error instanceof Error ? error.message : error);
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    }
  });

  server.listen(options.port, options.host, () => {
    // Don't print the path: it contains the secret.
    console.error(`psn-mcp server listening on http://${options.host}:${options.port}`);
  });

  const shutdown = () => {
    void handler.close().finally(() => server.close(() => process.exit(0)));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
