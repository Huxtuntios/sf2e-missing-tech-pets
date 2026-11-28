/**
 * Сборка в новом временном каталоге, затем замена только сгенерированных паков.
 * Резервные LevelDB-копии остаются во временном каталоге системы.
 */
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
  rename,
  stat,
  readdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compilePack, extractPack } from "@foundryvtt/foundryvtt-cli";
import {
  buildChassisSource,
  buildManeuverSource,
  buildSupportSource,
} from "./item-sources.mjs";

import { buildCustomizationSource } from "./customization-sources.mjs";
import { buildFamiliarSource } from "./familiar-sources.mjs";
import { buildEffectSource } from "./effect-sources.mjs";
import { ownPackName } from "./system-context.mjs";
import { localizeItemSource } from "./content-localization.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(
  await readFile(path.join(root, "data/robot-chassis.json"), "utf8"),
);
const familiars = JSON.parse(
  await readFile(path.join(root, "data/familiar-abilities.json"), "utf8"),
);
const customizations = JSON.parse(
  await readFile(path.join(root, "data/robot-customizations.json"), "utf8"),
);
const translations = JSON.parse(await readFile(path.join(root, "data/ru-content.json"), "utf8"));
const itemEffects = JSON.parse(await readFile(path.join(root, "data/item-effects.json"), "utf8"));
const translationDir = path.join(root, "lang/babele/ru");
await mkdir(translationDir, { recursive: true });
const temporary = await mkdtemp(path.join(tmpdir(), "sfmtp-build-"));
const definitions = [
  {
    name: "robot-customizations",
    prefix: "customization",
    builder: buildCustomizationSource,
    entries: customizations.entries,
  },
  { name: "robot-chassis", prefix: "chassis", builder: buildChassisSource },
  {
    name: "robot-advanced-maneuvers",
    prefix: "maneuver",
    builder: buildManeuverSource,
  },
  { name: "robot-support", prefix: "support", builder: buildSupportSource },
  {
    name: "familiar-abilities",
    prefix: "familiar",
    builder: buildFamiliarSource,
    entries: familiars.entries,
  },
];
if (catalog.entries.length !== 5)
  throw new Error("В каталоге должно быть пять шасси");
for (const { system, definition } of ["sf2e", "pf2e"].flatMap((system) =>
  definitions.map((definition) => ({ system, definition })),
)) {
  if (system === "sf2e" && definition.name === "familiar-abilities") continue;
  const { prefix, builder, entries = catalog.entries } = definition;
  const name = ownPackName(definition.name, system);
  const sourceDir = path.join(root, "packs/src", name);
  await mkdir(sourceDir, { recursive: true });
  const entryItems = entries.map((entry) => {
    if (
      !["familiar", "customization"].includes(prefix) &&
      (!entry.advancedManeuverId || !entry.advancedManeuverDescription)
    )
      throw new Error(`Не описан манёвр: ${entry.id}`);
    const source = builder(entry, system);
    const stableKey =
      prefix === "maneuver" ? entry.advancedManeuverId : entry.id;
    source._id = createHash("sha256")
      .update(`sf2e-missing-tech-pets:${prefix}:${stableKey}`)
      .digest("hex")
      .slice(0, 16);
    return source;
  });
  // Временные Effect Items живут в том же паке, что и источник, но отдельными
  // документами: Recharge в robot-customizations, поддержки в robot-support.
  const packEffects = itemEffects.effects.filter((effect) => effect.pack === definition.name);
  const effectItems = packEffects.map((effect) => buildEffectSource(effect, system));
  const items = [...entryItems, ...effectItems];
  if (new Set(items.map((item) => item._id)).size !== items.length)
    throw new Error(`Повторяющиеся ID: ${name}`);
  const family = ["robot-support", "robot-advanced-maneuvers"].includes(definition.name) ? "robot-chassis" : definition.name;
  const label = definition.name === "robot-support" ? translations[family].supportLabel
    : definition.name === "robot-advanced-maneuvers" ? translations[family].maneuverLabel : translations[family].label;
  const translatedEntries = Object.fromEntries(entryItems.map((item, index) => {
    const translated = localizeItemSource(item, definition.name, entries[index], { language: "ru", translations });
    return [item._id, { name: translated.name, description: translated.system.description.value }];
  }));
  const translatedEffects = Object.fromEntries(effectItems.map((item, index) => {
    const effect = packEffects[index];
    return [item._id, { name: effect.nameRu, description: effect.descriptionRu }];
  }));
  const translatedItems = { ...translatedEntries, ...translatedEffects };
  await writeFile(path.join(translationDir, `sf2e-missing-tech-pets.${name}.json`), JSON.stringify({
    label, mapping: { name: "name", description: "system.description.value" }, entries: translatedItems,
  }, null, 2) + "\n");
  for (const item of items)
    await writeFile(
      path.join(sourceDir, `${item.system.slug}.json`),
      JSON.stringify(item, null, 2) + "\n",
    );
  await writeFile(
    path.join(root, "packs", `${name}.db`),
    items.map((item) => JSON.stringify(item)).join("\n") + "\n",
  );
  // CLI пропускает документы без _key. Ключ нужен только промежуточному источнику,
  // а в обычные JSON/резервный Item его не добавляем.
  const compilerSources = path.join(temporary, `${name}-input`);
  await mkdir(compilerSources);
  for (const item of items)
    await writeFile(
      path.join(compilerSources, `${item._id}.json`),
      JSON.stringify({ ...item, _key: `!items!${item._id}` }),
    );
  const staged = path.join(temporary, name);
  await compilePack(compilerSources, staged, { log: false });
  const verification = path.join(temporary, `${name}-verification`);
  await extractPack(staged, verification, { log: false });
  const extracted = (await readdir(verification)).filter((file) =>
    file.endsWith(".json"),
  );
  if (extracted.length !== items.length)
    throw new Error(`Пустой или неполный LevelDB: ${name}`);
  for (const file of extracted) {
    const document = JSON.parse(
      await readFile(path.join(verification, file), "utf8"),
    );
    delete document._key;
    const expected = items.find((item) => item._id === document._id);
    if (JSON.stringify(document) !== JSON.stringify(expected))
      throw new Error(`Не совпал документ: ${name}/${document._id}`);
  }
  const destination = path.join(root, "packs", name);
  if (await stat(destination).catch(() => null))
    await rename(destination, path.join(temporary, `${name}-previous`));
  await rename(staged, destination);
  console.log(`${name}: ${items.length} предметов; JSON, NeDB и LevelDB`);
}

const GUIDE_SECTIONS = 11;
const guideId = (value) =>
  createHash("sha256")
    .update(`sf2e-missing-tech-pets:guide:${value}`)
    .digest("hex")
    .slice(0, 16);
const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const guideInline = (value) =>
  escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`(.+?)`/g, "<code>$1</code>");
function guideHtml(markdown) {
  const output = [];
  let list = null;
  for (const line of markdown.split("\n")) {
    const item = /^\s*(?:-|\d+\.) (.*)$/.exec(line);
    if (item) {
      const tag = line.trimStart().startsWith("-") ? "ul" : "ol";
      if (list !== tag) {
        if (list) output.push(`</${list}>`);
        output.push(`<${tag}>`);
        list = tag;
      }
      output.push(`<li>${guideInline(item[1])}</li>`);
      continue;
    }
    if (list) {
      output.push(`</${list}>`);
      list = null;
    }
    const heading = /^### (.*)$/.exec(line);
    if (heading) {
      output.push(`<h3>${guideInline(heading[1])}</h3>`);
      continue;
    }
    if (line.trim()) output.push(`<p>${guideInline(line)}</p>`);
  }
  if (list) output.push(`</${list}>`);
  return output.join("");
}
async function guideSource(language) {
  const markdown = await readFile(
    path.join(root, "docs", `guide-${language}.md`),
    "utf8",
  );
  const sections = markdown
    .split("\n")
    .filter((line) => !line.startsWith("# "))
    .join("\n")
    .split(/^## /m)
    .filter((section) => section.trim())
    .map((section) => {
      const [heading, ...body] = section.split("\n");
      return { name: heading.trim(), body: body.join("\n") };
    });
  if (sections.length !== GUIDE_SECTIONS)
    throw new Error(`В гайде ${language} должно быть ${GUIDE_SECTIONS} разделов`);
  if (new Set(sections.map((section) => section.name)).size !== sections.length)
    throw new Error(`Повторяющиеся заголовки гайда ${language}`);
  const id = guideId(language);
  return {
    _id: id,
    name: language === "en" ? "User Guide (EN)" : "Руководство (RU)",
    folder: null,
    sort: language === "en" ? 0 : 100,
    ownership: { default: 0 },
    flags: {},
    categories: [],
    pages: sections.map((section, index) => ({
      _id: guideId(`${language}:page:${index + 1}`),
      name: section.name,
      type: "text",
      title: { show: true, level: 1 },
      text: { format: 1, content: guideHtml(section.body) },
      sort: (index + 1) * 100,
      ownership: { default: -1 },
      flags: {},
    })),
  };
}
function withoutCompilerKeys(value) {
  if (Array.isArray(value)) return value.map(withoutCompilerKeys);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "_key")
        .map(([key, entry]) => [key, withoutCompilerKeys(entry)]),
    );
  return value;
}
const guideDocuments = [
  await guideSource("en"),
  await guideSource("ru"),
];
if (new Set(guideDocuments.map((document) => document._id)).size !== 2)
  throw new Error("Повторяющиеся ID гайда");
const guideSourceDir = path.join(root, "packs/src/guide");
await mkdir(guideSourceDir, { recursive: true });
for (const document of guideDocuments)
  await writeFile(
    path.join(guideSourceDir, `user-guide-${document.name === "User Guide (EN)" ? "en" : "ru"}.json`),
    JSON.stringify(document, null, 2) + "\n",
  );
await writeFile(
  path.join(root, "packs/guide.db"),
  guideDocuments.map((document) => JSON.stringify(document)).join("\n") + "\n",
);
const guideCompilerSources = path.join(temporary, "guide-input");
await mkdir(guideCompilerSources);
for (const document of guideDocuments)
  await writeFile(
    path.join(guideCompilerSources, `${document._id}.json`),
    JSON.stringify({
      ...document,
      _key: `!journal!${document._id}`,
      pages: document.pages.map((page) => ({
        ...page,
        _key: `!journal.pages!${document._id}.${page._id}`,
      })),
    }),
  );
const guideStaged = path.join(temporary, "guide");
await compilePack(guideCompilerSources, guideStaged, { log: false });
const guideVerification = path.join(temporary, "guide-verification");
await extractPack(guideStaged, guideVerification, { log: false });
const guideExtracted = (await readdir(guideVerification)).filter((file) =>
  file.endsWith(".json"),
);
if (guideExtracted.length !== guideDocuments.length)
  throw new Error("Пустой или неполный LevelDB гайда");
for (const file of guideExtracted) {
  const document = JSON.parse(
    await readFile(path.join(guideVerification, file), "utf8"),
  );
  const expected = guideDocuments.find((entry) => entry._id === document._id);
  if (
    !expected ||
    JSON.stringify(withoutCompilerKeys(document)) !== JSON.stringify(expected)
  )
    throw new Error(`Не совпал документ гайда: ${document._id}`);
}
const guideDestination = path.join(root, "packs/guide");
if (await stat(guideDestination).catch(() => null))
  await rename(guideDestination, path.join(temporary, "guide-previous"));
await rename(guideStaged, guideDestination);
console.log(
  `guide: ${guideDocuments.length} журналов, ${guideDocuments.reduce((total, document) => total + document.pages.length, 0)} страниц; JSON, NeDB и LevelDB`,
);
