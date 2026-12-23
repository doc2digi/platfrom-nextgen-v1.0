import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import http from "node:http";
import https from "node:https";
import express from "express";
import { requireAuthenticatedUid, isAuthTokenError, authErrorStatus } from "./auth";
import { adminFirestore } from "./firebaseRuntime";

const MAX_REDIRECTS = 3;
const MAX_RESPONSE_BYTES = 100 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 20_000;
let hostCache: { hosts: string[]; expiresAt: number } | null = null;

async function configuredHosts(): Promise<string[]> {
  if (hostCache && hostCache.expiresAt > Date.now()) return hostCache.hosts;
  const configured = await adminFirestore.collection("platformSettings").doc("videoProxy").get();
  const managedHosts = Array.isArray(configured.data()?.allowedHosts) ? configured.data()!.allowedHosts.map(String) : [];
  const hosts = [...String(process.env.VIDEO_PROXY_ALLOWED_HOSTS || "").split(","), ...managedHosts]
    .map((host) => host.trim().toLowerCase()).filter(Boolean);
  hostCache = { hosts: [...new Set(hosts)], expiresAt: Date.now() + 60_000 };
  return hostCache.hosts;
}

function allowedHost(hostname: string, hosts: string[]): boolean {
  const host = hostname.toLowerCase();
  return hosts.some((allowed) => allowed.startsWith("*.") ? host.endsWith(allowed.slice(1)) : host === allowed);
}

function privateAddress(address: string): boolean {
  if (address === "::1" || address === "0.0.0.0" || address === "::") return true;
  if (address.includes(":")) {
    const normalized = address.toLowerCase();
    return normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb") || normalized.startsWith("::ffff:127.") || normalized.startsWith("::ffff:10.") || normalized.startsWith("::ffff:192.168.") || /^::ffff:172\.(1[6-9]|2\d|3[0-1])\./.test(normalized);
  }
  const parts = address.split(".").map(Number);
  return parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
    || parts[0] === 0 || parts[0] === 10 || parts[0] === 127 || parts[0] >= 224
    || (parts[0] === 169 && parts[1] === 254)
    || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
    || (parts[0] === 192 && parts[1] === 168);
}

async function safeAddress(hostname: string): Promise<{ address: string; family: 4 | 6 }> {
  if (isIP(hostname)) throw new Error("VIDEO_PROXY_IP_HOST_FORBIDDEN");
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  const resolved = addresses.find((entry) => !privateAddress(entry.address));
  if (!resolved) throw new Error("VIDEO_PROXY_PRIVATE_ADDRESS_FORBIDDEN");
  return { address: resolved.address, family: resolved.family as 4 | 6 };
}


async function streamTarget(target: URL, redirectsRemaining: number, hosts: string[], req: express.Request, res: express.Response): Promise<void> {
  if (target.protocol !== "https:" && target.protocol !== "http:") throw new Error("VIDEO_PROXY_PROTOCOL_FORBIDDEN");
  if (!allowedHost(target.hostname, hosts)) throw new Error("VIDEO_PROXY_HOST_FORBIDDEN");
  const resolved = await safeAddress(target.hostname);
  const requester = target.protocol === "https:" ? https : http;
  const headers: Record<string, string> = { "User-Agent": "VLearnMediaProxy/1.0", Accept: "video/*,audio/*,application/octet-stream" };
  if (typeof req.headers.range === "string") headers.Range = req.headers.range.slice(0, 200);

  await new Promise<void>((resolve, reject) => {
    const proxyReq = requester.get(target, {
      headers, timeout: REQUEST_TIMEOUT_MS,
      // Pin the validated address to prevent DNS rebinding between lookup and connect.
      lookup: (_host, _options, callback) => callback(null, resolved.address, resolved.family),
    }, (proxyRes) => {
      const status = proxyRes.statusCode || 502;
      if (status >= 300 && status < 400 && proxyRes.headers.location) {
        proxyRes.resume();
        if (redirectsRemaining <= 0) return reject(new Error("VIDEO_PROXY_TOO_MANY_REDIRECTS"));
        try { void streamTarget(new URL(proxyRes.headers.location, target), redirectsRemaining - 1, hosts, req, res).then(resolve, reject); } catch { reject(new Error("VIDEO_PROXY_INVALID_REDIRECT")); }
        return;
      }
      const contentLength = Number(proxyRes.headers["content-length"] || 0);
      if (contentLength > MAX_RESPONSE_BYTES) { proxyRes.resume(); return reject(new Error("VIDEO_PROXY_RESPONSE_TOO_LARGE")); }
      res.status(status);
      ["content-type", "content-length", "content-range", "accept-ranges", "last-modified", "etag", "cache-control"].forEach((header) => {
        const value = proxyRes.headers[header]; if (value) res.setHeader(header, value as string);
      });
      let bytes = 0;
      proxyRes.on("data", (chunk: Buffer) => { bytes += chunk.length; if (bytes > MAX_RESPONSE_BYTES) proxyRes.destroy(new Error("VIDEO_PROXY_RESPONSE_TOO_LARGE")); });
      proxyRes.on("error", reject); proxyRes.on("end", resolve); proxyRes.pipe(res);
    });
    proxyReq.on("timeout", () => proxyReq.destroy(new Error("VIDEO_PROXY_TIMEOUT")));
    proxyReq.on("error", reject);
  });
}

export function registerVideoProxyRoutes(app: express.Express) {
  app.get("/api/video-proxy", async (req, res) => {
    try {
      await requireAuthenticatedUid(req);
      const hosts = await configuredHosts();
      if (hosts.length === 0) return res.status(503).json({ error: "VIDEO_PROXY_NOT_CONFIGURED" });
      const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
      if (rawUrl.length > 2_000) return res.status(400).json({ error: "VIDEO_PROXY_INVALID_URL" });
      await streamTarget(new URL(rawUrl), MAX_REDIRECTS, hosts, req, res);
    } catch (error: any) {
      if (res.headersSent) return;
      if (isAuthTokenError(error)) return res.status(authErrorStatus(error)).json({ error: "AUTHENTICATION_REQUIRED" });
      const code = String(error?.message || "VIDEO_PROXY_FAILED");
      return res.status(code.startsWith("VIDEO_PROXY_") ? 400 : 502).json({ error: code });
    }
  });
}
