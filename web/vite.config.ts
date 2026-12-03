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
  const factorMapFile = path.resolve(__dirname, "..", "pipeline", "config", "factor_map.json");
  const outDataDir = path.resolve(__dirname, "dist", "data");

  return {
    name: "repo-data-plugin",
    configureServer(server) {
      server.middlewares.use(`${basePath}data`, (req, res, next) => {
        const reqPath = (req.url ?? "/").split("?")[0] ?? "/";
        const safeRel = reqPath.replace(/^\/+/, "");
        if (safeRel === "factor_map.json" && fs.existsSync(factorMapFile)) {
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          fs.createReadStream(factorMapFile).pipe(res);
          return;
        }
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
      if (fs.existsSync(repoDataDir)) {
        fs.cpSync(repoDataDir, outDataDir, { recursive: true });
      }
      if (fs.existsSync(factorMapFile)) {
        fs.mkdirSync(outDataDir, { recursive: true });
        fs.copyFileSync(factorMapFile, path.join(outDataDir, "factor_map.json"));
      }
    },
  };
}

export default defineConfig(() => {
  const basePath = normalizeBasePath(process.env.VITE_BASE_PATH);
  return {
    base: basePath,
    plugins: [react(), repoDataPlugin(basePath)],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            "react-vendor": ["react", "react-dom", "react-router-dom"],
            "chart-vendor": ["chart.js", "react-chartjs-2"],
            "tv-charts": ["lightweight-charts"],
          },
        },
      },
    },
  };
});
