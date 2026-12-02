import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vitest/config";

function payrollApi(): Plugin {
  const file = path.resolve("data/payroll.json");
  return {
    name: "payroll-api",
    configureServer(server) {
      server.middlewares.use("/api/payroll", (req, res) => {
        if (req.method === "GET") {
          const raw = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "{}";
          res.setHeader("Content-Type", "application/json");
          res.end(raw);
          return;
        }
        if (req.method === "PUT") {
          const chunks: Buffer[] = [];
          req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
          req.on("end", () => {
            try {
              const body = Buffer.concat(chunks).toString("utf8");
              JSON.parse(body);
              fs.mkdirSync(path.dirname(file), { recursive: true });
              fs.writeFileSync(file, body.endsWith("\n") ? body : `${body}\n`);
              res.setHeader("Content-Type", "application/json");
              res.end('{"ok":true}');
            } catch {
              res.statusCode = 400;
              res.end('{"ok":false}');
            }
          });
          return;
        }
        res.statusCode = 405;
        res.end();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), payrollApi()],
  test: {
    environment: "node",
  },
});
