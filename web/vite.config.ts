import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function normalizeBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || trimmed === "/") {
    return trimmed === "/" ? "/" : "/Portfoliointel/";
  }
  const stripped = trimmed.replace(/^\/+|\/+$/g, "");
  return `/${stripped}/`;
}

function repoDataPlugin(basePath: string): Plugin {
  const repoDataDir = path.resolve(__dirname, "..", "data");
  const outDataDir = path.resolve(__dirname, "dist", "data");

  return {
    name: "repo-data-plugin",
    configureServer(server) {
      server.middlewares.use(`${basePath}data`, (req, res, next) => {
        const reqPath = (req.url ?? "/").split("?")[0] ?? "/";
        const safeRel = reqPath.replace(/^\/+/, "");
        const resolved = path.resolve(repoDataDir, safeRel);
        if (!resolved.startsWith(repoDataDir) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
          next();
          return;
        }
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        fs.createReadStream(resolved).pipe(res);
      });
    },
    closeBundle() {
      if (!fs.existsSync(repoDataDir)) return;
      fs.cpSync(repoDataDir, outDataDir, { recursive: true });
    },
  };
}

export default defineConfig(() => {
  const basePath = normalizeBasePath(process.env.VITE_BASE_PATH);
  return {
    base: basePath,
    plugins: [react(), repoDataPlugin(basePath)],
  };
});
