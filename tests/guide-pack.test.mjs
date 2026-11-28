import test, { before } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  readFileSync,
  readdirSync,
  mkdtempSync,
  rmSync,
  cpSync,
  writeFileSync,
} from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { extractPack } from "@foundryvtt/foundryvtt-cli";

const root = path.resolve(import.meta.dirname, "..");
const read = (name) => readFileSync(path.join(root, name), "utf8");
const json = (name) => JSON.parse(read(name));
const sections = (source) =>
  source
    .split("\n")
    .filter((line) => line.startsWith("## "))
    .map((line) => line.slice(3).trim());
const withoutKeys = (value) => {
  if (Array.isArray(value)) return value.map(withoutKeys);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "_key")
        .map(([key, entry]) => [key, withoutKeys(entry)]),
    );
  return value;
};

before(async () => {
  execFileSync(process.execPath, ["scripts/build-chassis-pack.mjs"], {
    cwd: root,
    stdio: "pipe",
  });
  execFileSync(process.execPath, ["tools/build-release.mjs"], {
    cwd: root,
    stdio: "pipe",
  });
});

test("README links resolve to both complete guide sources", () => {
  for (const [readme, expected] of [
    ["README.md", "docs/guide-en.md"],
    ["README.ru.md", "docs/guide-ru.md"],
  ]) {
    const links = [...read(readme).matchAll(/\[[^\]]+\]\(([^)]+\.md)\)/g)].map(
      (match) => match[1],
    );
    assert.ok(links.includes(expected), `${readme} does not link to ${expected}`);
    assert.ok(existsSync(path.join(root, expected)), `${expected} is missing`);
  }
  assert.equal(sections(read("docs/guide-en.md")).length, 11);
  assert.equal(sections(read("docs/guide-ru.md")).length, 11);
});

test("Guide pack builds two bilingual journals with one page per section", async () => {
  const manifest = json("module.json");
  const pack = manifest.packs.find((entry) => entry.name === "guide");
  assert.ok(pack, "Guide JournalEntry pack is missing");
  assert.equal(pack.type, "JournalEntry");
  assert.equal(pack.system, undefined, "The guide pack must serve both systems");
  assert.equal(pack.path, "packs/guide");
  assert.ok(manifest.packFolders.some((folder) => folder.packs.includes("guide")));

  const sourceDir = path.join(root, "packs/src/guide");
  assert.ok(existsSync(sourceDir), "Guide sources were not built");
  const files = readdirSync(sourceDir).filter((name) => name.endsWith(".json"));
  assert.equal(files.length, 2);
  const sources = files.map((file) => json(`packs/src/guide/${file}`));
  assert.deepEqual(
    sources.map((source) => source.name).sort(),
    ["User Guide (EN)", "Руководство (RU)"].sort(),
  );
  assert.equal(new Set(sources.map((source) => source._id)).size, 2);
  for (const source of sources) {
    const language = source.name === "User Guide (EN)" ? "en" : "ru";
    const headings = sections(read(`docs/guide-${language}.md`));
    assert.equal(source.pages.length, 11);
    assert.deepEqual(
      source.pages.map((page) => page.name),
      headings,
    );
    for (const page of source.pages) {
      assert.equal(page.type, "text");
      assert.deepEqual(page.text.format, 1);
      assert.ok(page.text.content.length > 0);
      assert.doesNotMatch(page.text.content, /\*\*|`/);
    }
  }

  const temporary = mkdtempSync(path.join(tmpdir(), "sfmtp-guide-test-"));
  try {
    await extractPack(path.join(root, "packs/guide"), temporary, { log: false });
    const extracted = readdirSync(temporary).filter((name) => name.endsWith(".json"));
    assert.equal(extracted.length, 2);
    for (const file of extracted) {
      const document = withoutKeys(JSON.parse(readFileSync(path.join(temporary, file), "utf8")));
      assert.deepEqual(
        document,
        withoutKeys(sources.find((source) => source._id === document._id)),
      );
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

test("Release ZIP ships guide sources and the ready LevelDB pack", () => {
  const result = execFileSync(
    process.platform === "win32" ? "python" : "python3",
    [
      "-c",
      String.raw`
import json,pathlib,sys,zipfile
with zipfile.ZipFile(pathlib.Path(sys.argv[1])/'module.zip') as archive:
 names=set(archive.namelist())
 required={'docs/guide-en.md','docs/guide-ru.md','packs/guide/CURRENT'}
 assert required <= names, sorted(required-names)
 target=archive.read('packs/guide/CURRENT').decode().strip()
 assert target.startswith('MANIFEST-') and 'packs/guide/'+target in names
 sources=[p for p in names if p.startswith('packs/src/guide/') and p.endswith('.json')]
 assert len(sources)==2, sources
 documents=[json.loads(archive.read(p)) for p in sources]
 assert sorted(len(d['pages']) for d in documents)==[11,11]
 print(json.dumps({'packs':1,'entries':len(documents),'pages':sum(len(d['pages']) for d in documents)}))
`,
      path.join(root, "dist"),
    ],
    { encoding: "utf8" },
  );
  assert.deepEqual(JSON.parse(result), { packs: 1, entries: 2, pages: 22 });
});

test("Release verification rejects a guide journal with a missing page", () => {
  const temporary = mkdtempSync(path.join(tmpdir(), "sfmtp-guide-release-test-"));
  try {
    for (const file of ["module.json", "module.zip", "SHA256SUMS.txt"])
      cpSync(path.join(root, "dist", file), path.join(temporary, file));
    execFileSync(
      process.platform === "win32" ? "python" : "python3",
      [
        "-c",
        String.raw`
import json,pathlib,sys,zipfile
folder=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(folder/'module.zip') as source:
 entries=[(info,source.read(info.filename)) for info in source.infolist()]
with zipfile.ZipFile(folder/'module.zip','w',compression=zipfile.ZIP_DEFLATED) as target:
 for info,data in entries:
  if info.filename.startswith('packs/src/guide/') and info.filename.endswith('.json'):
   document=json.loads(data)
   if document['name']=='User Guide (EN)':
    document['pages'].pop()
    data=json.dumps(document,ensure_ascii=False).encode()
  target.writestr(info,data)
`,
        temporary,
      ],
      { stdio: "pipe" },
    );
    const hash = createHash("sha256")
      .update(readFileSync(path.join(temporary, "module.zip")))
      .digest("hex");
    const manifestHash = createHash("sha256")
      .update(readFileSync(path.join(temporary, "module.json")))
      .digest("hex");
    writeFileSync(
      path.join(temporary, "SHA256SUMS.txt"),
      `${manifestHash}  module.json\n${hash}  module.zip\n`,
    );
    const result = spawnSync(
      process.execPath,
      ["tools/verify-release.mjs", temporary, `v${json("module.json").version}`],
      { cwd: root, encoding: "utf8" },
    );
    assert.notEqual(result.status, 0, "Verifier accepted an incomplete guide");
    assert.match(result.stderr, /guide|руководство|страниц|pages/i);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
