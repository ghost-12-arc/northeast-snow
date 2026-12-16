import { cp, mkdir } from "node:fs/promises";

await mkdir("dist", { recursive: true });
await Promise.all([
  "index.html", "styles.css", "app.js", "forecast.js", "forecast-math.js",
  "resorts.js", "manifest.json", "sw.js", "alpine-512.png", "alpine-192.png", "storm-ridge.jpg",
].map((file) => cp(file, "dist/" + file)));
