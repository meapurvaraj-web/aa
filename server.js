const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { URL } = require("node:url");

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "0.0.0.0";
const APP_PIN = process.env.APP_PIN || "";
const PUBLIC_DIR = __dirname;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data", "attendance.json");

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

const fallbackState = {
  labors: [],
  attendance: {},
  selectedDate: todayKey()
};

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);

    if (url.pathname === "/health") {
      return sendJson(response, 200, { ok: true });
    }

    if (url.pathname === "/api/state") {
      if (!isAuthorized(request)) {
        return sendJson(response, 401, { error: "PIN required" });
      }
      if (request.method === "GET") {
        return sendJson(response, 200, await readState());
      }
      if (request.method === "PUT") {
        const body = await readBody(request);
        await writeState(normalizeState(JSON.parse(body || "{}")));
        return sendJson(response, 200, { ok: true });
      }
      return sendJson(response, 405, { error: "Method not allowed" });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return sendText(response, 405, "Method not allowed", "text/plain; charset=utf-8");
    }

    return serveStatic(url.pathname, response);
  } catch (error) {
    console.error(error);
    return sendJson(response, 500, { error: "Server error" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Attendance app running on ${HOST}:${PORT}`);
});

async function serveStatic(pathname, response) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, safePath));
  const relativePath = path.relative(PUBLIC_DIR, filePath);

  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return sendText(response, 403, "Forbidden", "text/plain; charset=utf-8");
  }

  try {
    const data = await fs.readFile(filePath);
    const type = MIME_TYPES[path.extname(filePath)] || "application/octet-stream";
    response.writeHead(200, { "Content-Type": type });
    response.end(data);
  } catch (error) {
    sendText(response, 404, "Not found", "text/plain; charset=utf-8");
  }
}

async function readState() {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    return normalizeState(JSON.parse(raw));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await writeState(fallbackState);
    return fallbackState;
  }
}

async function writeState(state) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  await fs.writeFile(DATA_FILE, `${JSON.stringify(normalizeState(state), null, 2)}\n`);
}

function normalizeState(input) {
  return {
    labors: Array.isArray(input.labors) ? input.labors : [],
    attendance: input.attendance && typeof input.attendance === "object" ? input.attendance : {},
    selectedDate: input.selectedDate || todayKey()
  };
}

function isAuthorized(request) {
  if (!APP_PIN) return true;
  return request.headers["x-app-pin"] === APP_PIN;
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        request.destroy();
        reject(new Error("Request body too large"));
      }
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

function sendJson(response, status, payload) {
  sendText(response, status, JSON.stringify(payload), "application/json; charset=utf-8");
}

function sendText(response, status, text, type) {
  response.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store"
  });
  response.end(text);
}

function todayKey() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}
