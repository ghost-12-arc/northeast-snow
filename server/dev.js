import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { archiveHandler, forecastHandler } from "./weather.js";

const contentTypes = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
};
const files = new Set([
  "/index.html", "/app.js", "/styles.css", "/forecast.js", "/forecast-math.js", "/resorts.js",
  "/manifest.json", "/sw.js", "/alpine-512.png", "/alpine-192.png", "/storm-ridge.jpg",
]);

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  if (pathname === "/api/forecast") return forecastHandler(request, response);
  if (pathname === "/api/archive") return archiveHandler(request, response);
  const file = pathname === "/" ? "/index.html" : pathname;
  if (!files.has(file)) { response.writeHead(404).end(); return; }
  const body = await readFile(new URL(".." + file, import.meta.url));
  response.setHeader("Content-Type", contentTypes[extname(file)]);
  response.end(body);
}).listen(Number(process.env.PORT) || 8000, "127.0.0.1", function () {
  process.stdout.write("Northeast Snow running at http://127.0.0.1:" + this.address().port + "\n");
});
