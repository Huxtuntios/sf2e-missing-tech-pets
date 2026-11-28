import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const hooks = new Map();
globalThis.Hooks = { on: (name, callback) => hooks.set(name, callback) };
globalThis.foundry = {
  utils: { escapeHTML: (value) => String(value ?? "") },
};
const catalog = JSON.parse(
  await readFile(new URL("../data/familiar-abilities.json", import.meta.url), "utf8"),
);
const robotCatalog = JSON.parse(
  await readFile(new URL("../data/robot-customizations.json", import.meta.url), "utf8"),
).entries;
const { registerSheetIntegration } = await import("../scripts/sheet-integration.mjs");

class Collection extends Map {
  [Symbol.iterator]() {
    return this.values();
  }
}
function panelElement() {
  const search = { addEventListener() {} };
  const save = { addEventListener() {} };
  return {
    className: "",
    innerHTML: "",
    addEventListener() {},
    insertAdjacentHTML() {},
    querySelector(selector) {
      if (selector === "[data-sfmtp-search]") return search;
      if (selector === "[data-sfmtp-save]") return save;
      return null;
    },
    querySelectorAll() { return []; },
  };
}
function setup(system) {
  let fetchCalls = 0;
  const appended = [];
  const owner = {
    id: "owner",
    type: "character",
    isOwner: true,
    level: 6,
    system: { attributes: { familiarAbilities: { value: 2 } } },
    items: new Collection(),
    getFlag() {},
  };
  const familiar = {
    id: "familiar",
    type: "familiar",
    isOwner: true,
    system: { master: { id: owner.id, ability: "int" } },
    items: new Collection(),
    getFlag() {},
  };
  const target = { append: (panel) => appended.push(panel) };
  const section = { querySelector: () => target };
  const anchor = { closest: () => section };
  const root = {
    contains: (node) => node === target,
    querySelector: (selector) =>
      selector === '[data-action="browse-abilities"][data-action-category="familiar"]'
        ? anchor
        : null,
    querySelectorAll: () => [],
  };
  globalThis.game = {
    system: { id: system },
    actors: new Collection([
      [owner.id, owner],
      [familiar.id, familiar],
    ]),
    modules: new Map(),
    i18n: { lang: "en", localize: (key) => key },
  };
  globalThis.fetch = async () => {
    fetchCalls++;
    return { ok: true, json: async () => structuredClone(catalog) };
  };
  globalThis.document = { createElement: () => panelElement() };
  globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
  registerSheetIntegration({});
  return {
    familiar,
    root,
    appended,
    get fetchCalls() { return fetchCalls; },
    render: hooks.get("renderActorSheetPF2e"),
  };
}

test("SF2e native familiar sheet render adds no module ability editor", async () => {
  const context = setup("sf2e");
  await context.render({ actor: context.familiar }, context.root);
  assert.equal(context.fetchCalls, 0);
  assert.equal(context.appended.length, 0);
});

test("PF2e familiar sheet keeps the local 38-ability editor", async () => {
  const context = setup("pf2e");
  await context.render({ actor: context.familiar }, context.root);
  assert.equal(context.fetchCalls, 1);
  assert.equal(context.appended.length, 1);
  assert.match(context.appended[0].innerHTML, /InlineFamiliarTitle/);
  assert.equal((context.appended[0].innerHTML.match(/data-sfmtp-id=/g) ?? []).length, 38);
});

test("Robot repeatable counter exposes the technical allocation maximum", async () => {
  const appended = [];
  const actor = {
    id: "robot",
    type: "character",
    isOwner: true,
    items: new Collection([
      ["chassis", { type: "ancestry", flags: { "sf2e-missing-tech-pets": { chassisId: "tank" } } }],
    ]),
  };
  const target = { append: (panel) => appended.push(panel) };
  const root = {
    contains: (node) => node === target,
    querySelector: (selector) => selector === 'section[data-tab="feats"]' ? target : null,
    querySelectorAll: () => [],
  };
  globalThis.game = {
    system: { id: "pf2e" },
    actors: new Collection([[actor.id, actor]]),
    modules: new Map(),
    i18n: { lang: "en", localize: (key) => key },
  };
  globalThis.document = { createElement: () => panelElement() };
  globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
  const data = { modifications: [], gradeLimit: "commercial" };
  registerSheetIntegration({
    loadCatalog: async () => ({ entries: robotCatalog }),
    getRobotData: () => data,
    robotSummary: () => ({ used: 0, total: 0 }),
    saveModifications: async () => {},
  });
  await hooks.get("renderActorSheetPF2e")({ actor }, root);
  assert.equal(appended.length, 1);
  const repeatable = robotCatalog.find((entry) => entry.repeatable);
  assert.match(
    appended[0].innerHTML,
    new RegExp(`<input type="number"[^>]*max="1000"[^>]*data-sfmtp-id="${repeatable.id}"`),
  );
});

test("Nonstandard-grade robot entry stays selectable and shows the warning label", async () => {
  const appended = [];
  const actor = {
    id: "robot",
    type: "character",
    isOwner: true,
    items: new Collection([
      ["chassis", { type: "ancestry", flags: { "sf2e-missing-tech-pets": { chassisId: "tank" } } }],
    ]),
  };
  const target = { append: (panel) => appended.push(panel) };
  const root = {
    contains: (node) => node === target,
    querySelector: (selector) => selector === 'section[data-tab="feats"]' ? target : null,
    querySelectorAll: () => [],
  };
  globalThis.game = {
    system: { id: "pf2e" },
    actors: new Collection([[actor.id, actor]]),
    modules: new Map(),
    i18n: { lang: "en", localize: (key) => key },
  };
  globalThis.document = { createElement: () => panelElement() };
  globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
  const data = { modifications: [], gradeLimit: "commercial" };
  registerSheetIntegration({
    loadCatalog: async () => ({ entries: robotCatalog }),
    getRobotData: () => data,
    robotSummary: () => ({ used: 0, total: 0 }),
    saveModifications: async () => {},
  });
  await hooks.get("renderActorSheetPF2e")({ actor }, root);
  const high = robotCatalog.find((entry) => entry.grade === "superior" && !entry.repeatable);
  const row = appended[0].innerHTML.match(
    new RegExp(`data-sfmtp-row="${high.id}"[\\s\\S]*?(?=data-sfmtp-row=|$)`),
  )?.[0];
  assert.ok(row);
  assert.match(row, /InlineGradeLocked/);
  const control = row.match(new RegExp(`<input[^>]*data-sfmtp-id="${high.id}"[^>]*>`))?.[0];
  assert.ok(control);
  assert.doesNotMatch(control, /disabled/);
});
