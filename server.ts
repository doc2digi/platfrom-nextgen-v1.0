import "dotenv/config";
import express from "express";
import path from "path";
import fs from "fs/promises";
import { createServer } from "node:http";
import { createServer as createViteServer } from "vite";
import { createApiApp } from "./packages/infrastructure/src/server/app";
import { renderLessonMetadata } from "./packages/infrastructure/src/server/lessonPageMetadata";

async function startServer() {
  const app = createApiApp();
  const httpServer = createServer(app);
  const PORT = Number(process.env.PORT || 3001);

  // Firebase Auth's popup flow checks window.closed. Allow the OAuth popup
  // relationship while retaining a restrictive cross-origin policy elsewhere.
  app.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: "spa",
    });
    app.get(["/embed/:deploymentId", "/app/learn/:deploymentId", "/app/org/learn/:deploymentId"], async (req, res, next) => {
      try {
        const template = await fs.readFile(path.join(process.cwd(), "index.html"), "utf8");
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.type("html").send(await renderLessonMetadata(req.path, `${req.protocol}://${req.get("host")}`, html, req.get("user-agent") || ""));
      } catch (error) { next(error); }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", async (req, res) => {
      const html = await fs.readFile(path.join(distPath, "index.html"), "utf8");
      res.type('html').send(await renderLessonMetadata(req.path, `${req.protocol}://${req.get("host")}`, html, req.get("user-agent") || ""));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Interactive Video Studio running on http://localhost:${PORT}`);
  });
}

startServer();
