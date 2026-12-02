import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function distDir() {
  return path.join(app.getAppPath(), "dist");
}

function payrollFile() {
  return path.join(app.getPath("userData"), "payroll.json");
}

function seedFile() {
  const packaged = path.join(process.resourcesPath, "payroll.seed.json");
  if (app.isPackaged && fs.existsSync(packaged)) return packaged;
  return path.join(app.getAppPath(), "data", "payroll.json");
}

function ensurePayrollFile() {
  const file = payrollFile();
  if (fs.existsSync(file)) return file;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const seed = seedFile();
  if (fs.existsSync(seed)) fs.copyFileSync(seed, file);
  else fs.writeFileSync(file, "{}\n");
  return file;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function fileForRequest(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const root = path.resolve(distDir());
  const full = path.resolve(root, relative);
  if (full !== root && !full.startsWith(`${root}${path.sep}`)) return null;
  return full;
}

function startServer() {
  const file = ensurePayrollFile();
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      if (url.pathname === "/api/payroll") {
        if (req.method === "GET") {
          const raw = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "{}";
          res.setHeader("Content-Type", "application/json");
          res.end(raw);
          return;
        }
        if (req.method === "PUT") {
          const body = await readBody(req);
          JSON.parse(body);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, body.endsWith("\n") ? body : `${body}\n`);
          res.setHeader("Content-Type", "application/json");
          res.end('{"ok":true}');
          return;
        }
        res.statusCode = 405;
        res.end();
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.statusCode = 405;
        res.end();
        return;
      }
      const asset = fileForRequest(url.pathname);
      const target = asset && fs.existsSync(asset) && fs.statSync(asset).isFile() ? asset : path.join(distDir(), "index.html");
      if (!fs.existsSync(target)) {
        res.statusCode = 404;
        res.end("Payroll build is missing. Run the desktop build again.");
        return;
      }
      res.setHeader("Content-Type", MIME[path.extname(target).toLowerCase()] || "application/octet-stream");
      res.end(req.method === "HEAD" ? undefined : fs.readFileSync(target));
    } catch {
      res.statusCode = 400;
      res.end('{"ok":false}');
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({ server, url: `http://127.0.0.1:${port}/` });
    });
  });
}

let windowRef = null;

async function openWindow() {
  const { url } = await startServer();
  windowRef = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 640,
    title: "Payroll",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  await windowRef.loadURL(url);
}

const locked = app.requestSingleInstanceLock();
if (!locked) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!windowRef) return;
    if (windowRef.isMinimized()) windowRef.restore();
    windowRef.focus();
  });
  app.whenReady().then(openWindow);
  app.on("window-all-closed", () => app.quit());
}
