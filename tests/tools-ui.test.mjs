import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");
const chromeCandidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const chromePath = chromeCandidates.find((candidate) => existsSync(candidate));
let server;
let origin;

const contentTypes = {
  ".html": "text/html",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".css": "text/css",
};

before(async () => {
  server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(
        new URL(request.url, "http://localhost").pathname,
      );
      const file = path.resolve(root, `.${pathname}`);
      const relative = "/" + path.relative(root, file).split(path.sep).join("/");
      const allowed =
        /^\/(scripts|data|lang|assets)\//.test(relative) ||
        relative === "/module.css" ||
        relative === "/tests/fixtures/browser.html";
      if (!allowed || !file.startsWith(root + path.sep)) {
        response.writeHead(404);
        response.end();
        return;
      }
      const body = await readFile(file);
      response.writeHead(200, {
        "Content-Type": `${contentTypes[path.extname(file)] ?? "application/octet-stream"}; charset=utf-8`,
        "Cache-Control": "no-store",
      });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function runFixture({ system, lang, open, width, height }) {
  const profile = await mkdtemp(path.join(tmpdir(), "sfmtp-tools-ui-"));
  try {
    const query = new URLSearchParams({
      system,
      lang,
      open,
      autorun: "1",
    });
    const { stdout, stderr } = await execFileAsync(
      chromePath,
      [
        "--headless=new",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--disable-background-networking",
        "--disable-extensions",
        "--no-first-run",
        "--no-default-browser-check",
        "--no-sandbox",
        "--force-device-scale-factor=1",
        `--user-data-dir=${profile}`,
        `--window-size=${width},${height}`,
        "--virtual-time-budget=10000",
        "--dump-dom",
        `${origin}/tests/fixtures/browser.html?${query}`,
      ],
      { maxBuffer: 20 * 1024 * 1024, timeout: 30000 },
    );
    const match = stdout.match(
      /<script id="fixture-results" type="application\/json">([\s\S]*?)<\/script>/,
    );
    assert.ok(
      match,
      `Fixture did not publish results. title=${stdout.match(/<title>(.*?)<\/title>/)?.[1] ?? "missing"}\n${stderr}`,
    );
    return JSON.parse(match[1]);
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
}

const cases = [
  { system: "pf2e", lang: "en", open: "familiar", width: 1280, height: 720 },
  { system: "pf2e", lang: "ru", open: "familiar", width: 800, height: 600 },
  { system: "sf2e", lang: "en", open: "familiar", width: 1280, height: 720 },
  { system: "sf2e", lang: "en", open: "home", width: 1280, height: 720 },
  { system: "pf2e", lang: "en", open: "home", width: 1024, height: 768 },
  { system: "sf2e", lang: "ru", open: "sources", width: 1024, height: 768 },
  { system: "sf2e", lang: "en", open: "exocortex", width: 1280, height: 720 },
  { system: "sf2e", lang: "en", open: "catalog", width: 1024, height: 768 },
  { system: "sf2e", lang: "en", open: "tools", width: 480, height: 800 },
];

for (const fixtureCase of cases) {
  test(
    `${fixtureCase.system} ${fixtureCase.open} ${fixtureCase.lang} at ${fixtureCase.width}x${fixtureCase.height}`,
    { skip: chromePath ? false : "Chrome is not installed", timeout: 40000 },
    async () => {
      const result = await runFixture(fixtureCase);
      assert.equal(result.fatal, undefined, result.fatal);
      assert.deepEqual(
        result.failed.map(({ name, details }) => ({ name, details })),
        [],
        `${result.checks.length} fixture checks ran at ${JSON.stringify(result.viewport)}`,
      );
      assert.ok(result.checks.length >= 10);
    },
  );
}
