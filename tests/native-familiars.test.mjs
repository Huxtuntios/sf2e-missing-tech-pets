import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import * as familiarSources from "../scripts/familiar-sources.mjs";
import { syncFamiliarAbilities } from "../scripts/familiars.mjs";
import {
  connectDailies,
  dailiesState,
  initializeDailiesIntegration,
} from "../scripts/dailies.mjs";

const ID = "sf2e-missing-tech-pets";
const root = path.resolve(import.meta.dirname, "..");
const json = async (file) =>
  JSON.parse(await readFile(path.join(root, file), "utf8"));
const catalog = await json("data/familiar-abilities.json");
const native = await json("tests/fixtures/native-sf2e-familiar-sources.json");

class Collection extends Map {
  [Symbol.iterator]() {
    return this.values();
  }
}
class Item {
  constructor(source) {
    this.source = structuredClone(source);
    this.id = this.source._id;
  }
  get flags() {
    return this.source.flags ?? {};
  }
  get type() {
    return this.source.type;
  }
  get system() {
    return this.source.system;
  }
  toObject() {
    return structuredClone(this.source);
  }
}
class Actor {
  constructor(id, type, master = null) {
    this.id = id;
    this.name = id;
    this.type = type;
    this.isOwner = true;
    this.level = 6;
    this.ownership = { default: 0 };
    this.flags = {};
    this.items = new Collection();
    this.writes = { created: 0, deleted: 0, updated: 0 };
    this.system = {
      master: { id: master, ability: "int" },
      attributes: { familiarAbilities: { value: 2 } },
      abilities: { int: { mod: 4 } },
    };
  }
  getFlag(scope, key) {
    return this.flags[scope]?.[key];
  }
  async setFlag(scope, key, value) {
    this.flags[scope] ??= {};
    this.flags[scope][key] = structuredClone(value);
  }
  async update(data) {
    for (const [key, value] of Object.entries(data)) {
      const parts = key.split(".");
      let cursor = this;
      for (const part of parts.slice(0, -1)) cursor = cursor[part] ??= {};
      cursor[parts.at(-1)] = structuredClone(value);
    }
    this.writes.updated++;
  }
  async createEmbeddedDocuments(_type, sources) {
    return sources.map((source) => {
      const item = new Item(source);
      this.items.set(item.id, item);
      this.writes.created++;
      return item;
    });
  }
  async deleteEmbeddedDocuments(_type, ids) {
    for (const id of ids) this.items.delete(id);
    this.writes.deleted += ids.length;
  }
}
function setup({ system = "sf2e", nativeIds = Object.values(native.ids) } = {}) {
  const owner = new Actor("owner", "character");
  const familiar = new Actor("familiar", "familiar", owner.id);
  familiar.sheet = { render: () => {} };
  const actors = new Collection([
    [owner.id, owner],
    [familiar.id, familiar],
  ]);
  const modules = new Map([[ID, { path: root }]]);
  let fetchCalls = 0;
  globalThis.game = {
    system: { id: system, version: system === "sf2e" ? "1.7.2" : "8.7.0" },
    actors,
    modules,
    packs: new Collection([
      [
        native.pack,
        { getIndex: async () => nativeIds.map((_id) => ({ _id })) },
      ],
    ]),
    i18n: { localize: (key) => key },
  };
  globalThis.fetch = async () => {
    fetchCalls++;
    return { ok: true, json: async () => structuredClone(catalog) };
  };
  globalThis.ui = {
    notifications: { info() {}, warn() {}, error() {} },
  };
  return { owner, familiar, get fetchCalls() { return fetchCalls; } };
}

test("all 38 module entries resolve to exact native SF2e 1.7.2 source UUIDs", () => {
  assert.equal(native.commit, "42040d8b7850e7a99389887e2e0d8ae166b08815");
  assert.equal(native.version, "1.7.2");
  assert.equal(Object.keys(native.ids).length, 38);
  assert.equal(new Set(Object.values(native.ids)).size, 38);
  assert.equal(typeof familiarSources.NATIVE_SF2E_FAMILIAR_SOURCES, "object");
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(familiarSources.NATIVE_SF2E_FAMILIAR_SOURCES).map(
        ([slug, source]) => [slug, source.itemId],
      ),
    ),
    native.ids,
  );
  assert.deepEqual(
    catalog.entries.map((entry) => entry.id).sort(),
    Object.keys(native.ids).sort(),
  );
  for (const [slug, source] of Object.entries(
    familiarSources.NATIVE_SF2E_FAMILIAR_SOURCES,
  )) {
    assert.equal(source.uuid, `Compendium.sf2e.familiar-abilities.Item.${native.ids[slug]}`);
  }
});

test("native presence requires the complete system pack, not a version string", async () => {
  const context = setup();
  assert.equal(typeof familiarSources.nativeFamiliarAbilitiesAvailable, "function");
  assert.equal(await familiarSources.nativeFamiliarAbilitiesAvailable(), true);
  game.packs.delete(native.pack);
  assert.equal(await familiarSources.nativeFamiliarAbilitiesAvailable(), false);
  setup({ nativeIds: Object.values(native.ids).slice(1) });
  assert.equal(await familiarSources.nativeFamiliarAbilitiesAvailable(), false);
  game.system.id = "pf2e";
  assert.equal(await familiarSources.nativeFamiliarAbilitiesAvailable(), false);
  assert.ok(context.owner);
});

test("SF2e module factories cannot create familiar item copies", () => {
  const entry = catalog.entries.find((item) => item.id === "flier");
  assert.throws(
    () => familiarSources.buildFamiliarSource(entry, "sf2e"),
    /native system content/i,
  );
  const pf2e = familiarSources.buildFamiliarSource(entry, "pf2e");
  assert.equal(
    pf2e.flags.core.sourceId,
    `Compendium.${ID}.pf2e-familiar-abilities.Item.${entry.itemId}`,
  );
});

test("SF2e familiar pack is absent while the PF2e pack and IDs remain", async () => {
  const manifest = await json("module.json");
  assert.equal(
    manifest.packs.some(
      (pack) => pack.name === "familiar-abilities" && pack.system === "sf2e",
    ),
    false,
  );
  assert.equal(
    manifest.packs.some(
      (pack) => pack.name === "pf2e-familiar-abilities" && pack.system === "pf2e",
    ),
    true,
  );
  assert.equal(manifest.packFolders.flatMap((folder) => folder.packs).includes("familiar-abilities"), false);
  await assert.rejects(access(path.join(root, "packs/familiar-abilities")));
  await assert.rejects(access(path.join(root, "packs/familiar-abilities.db")));
  await assert.rejects(access(path.join(root, "packs/src/familiar-abilities")));
  const pf2e = (await readFile(path.join(root, "packs/pf2e-familiar-abilities.db"), "utf8"))
    .trim()
    .split("\n")
    .map(JSON.parse);
  assert.equal(pf2e.length, 38);
  assert.deepEqual(
    pf2e.map((item) => item._id).sort(),
    catalog.entries.map((entry) => entry.itemId).sort(),
  );
});

test("SF2e resync is an idempotent guarded failure and preserves legacy/manual Items", async () => {
  const { owner, familiar } = setup();
  const legacy = new Item({
    _id: "legacy",
    name: "Legacy Flier",
    type: "action",
    system: { category: "familiar", slug: "flier", rules: [] },
    flags: {
      core: { sourceId: `Compendium.${ID}.familiar-abilities.Item.${catalog.entries.find((entry) => entry.id === "flier").itemId}` },
      [ID]: { familiarManaged: { controllerActorId: owner.id, fingerprint: "keep" } },
    },
  });
  const manual = new Item({
    _id: "manual",
    name: "Manual spell",
    type: "action",
    system: { category: "familiar", slug: "spellcasting", rules: [] },
    flags: { custom: { keep: true } },
  });
  familiar.items.set(legacy.id, legacy);
  familiar.items.set(manual.id, manual);
  const before = [...familiar.items].map((item) => item.toObject());
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(
      syncFamiliarAbilities(owner, familiar, ["darkvision"]),
      /FamiliarNativeSystemRequired/,
    );
    assert.deepEqual([...familiar.items].map((item) => item.toObject()), before);
    assert.deepEqual(familiar.writes, { created: 0, deleted: 0, updated: 0 });
  }
});

test("SF2e Dailies never delegates or mutates native familiar content; PF2e API still works", async () => {
  const { owner, familiar } = setup();
  const registered = [];
  const api = Object.freeze({
    registerCustomDailies(dailies) { registered.push(...dailies); },
    getDisabledDailies(actor) {
      return { "dailies.familiar": actor.getFlag("pf2e-dailies", "disabled")?.dailies?.familiar };
    },
    canPrepareDailies() { return true; },
    openDailiesInterface() {},
  });
  Object.defineProperty(game, "dailies", { value: Object.freeze({ api }) });
  game.modules.set("pf2e-dailies", { active: true, version: "4.23.1" });
  assert.equal(initializeDailiesIntegration(), true);
  const [daily] = registered;
  assert.equal(daily.condition(owner), false);
  assert.equal(dailiesState(owner, familiar).using, false);
  const before = structuredClone(owner.flags);
  await assert.rejects(connectDailies(owner, familiar, true), /DailiesNotConnected/);
  assert.throws(() => daily.prepare(owner), /DailiesNotConnected/);
  await daily.rest({ actor: owner });
  assert.deepEqual(owner.flags, before);
  assert.equal(familiar.writes.created, 0);

  game.system.id = "pf2e";
  await connectDailies(owner, familiar, true);
  assert.equal(
    dailiesState(owner, familiar).using,
    true,
    JSON.stringify({ flags: owner.flags, state: dailiesState(owner, familiar) }),
  );
  assert.equal(daily.condition(owner), true);
  assert.equal(registered.length, 1);
});

class FakeDialog {
  static instances = [];
  constructor(configuration) {
    this.configuration = configuration;
    FakeDialog.instances.push(this);
  }
  render() { return this; }
  close() {}
}
globalThis.foundry = { applications: { api: { DialogV2: FakeDialog } } };
const { openFamiliarManager } = await import("../scripts/familiar-ui.mjs");
const { DomQuery } = await import("../scripts/dialog.mjs");

function renderRoot(familiar, { selections = [] } = {}) {
  const listeners = {};
  const inserted = [];
  const legacyButton = {
    contains(node) { return node === this; },
    addEventListener(type, callback) { listeners.legacy = callback; },
  };
  const sheetButton = {
    contains(node) { return node === this; },
    addEventListener(type, callback) { listeners.sheet = callback; },
  };
  const dailiesButton = {
    dataset: { sfmtpDailies: "disconnect" },
    disabled: false,
    contains(node) { return node === this; },
    addEventListener(type, callback) { listeners.dailies = callback; },
  };
  const root = {
    addEventListener() {},
    contains(node) { return node === this; },
    insertAdjacentHTML(_position, html) { inserted.push(html); },
    querySelector() { return null; },
    querySelectorAll(selector) {
      if (selector === "[data-familiar-sheet]") return [sheetButton];
      if (selector === "[data-sfmtp-dailies]") return [dailiesButton];
      if (selector === "[data-familiar-legacy]") return [legacyButton];
      if (selector === '[name="familiar-selection"]') return selections;
      return [];
    },
  };
  return { root, listeners, inserted, familiar };
}

test("SF2e manager opens the native sheet repeatedly without catalog, selection or Dailies controls", async () => {
  const context = setup();
  let sheetRenders = 0;
  context.familiar.sheet.render = (force) => {
    assert.equal(force, true);
    sheetRenders++;
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    await openFamiliarManager(context.owner, context.familiar.id);
    const dialog = FakeDialog.instances.at(-1);
    const configuration = dialog.legacyConfiguration;
    assert.doesNotMatch(configuration.content, /name="familiar-selection"/);
    assert.doesNotMatch(configuration.content, /data-save-innate|data-familiar-legacy|name="familiar-allowance"/);
    assert.equal(Object.hasOwn(configuration.buttons, "save"), false);
    assert.match(configuration.content, /data-familiar-sheet/);
    const { root, listeners, inserted } = renderRoot(context.familiar);
    configuration.render(new DomQuery(root));
    assert.equal(inserted.join(""), "");
    assert.equal(typeof listeners.sheet, "function");
    listeners.sheet({ preventDefault() {}, stopPropagation() {} });
  }
  assert.equal(context.fetchCalls, 0);
  assert.equal(sheetRenders, 2);
});

test("older SF2e without all native abilities shows a notice instead of a module fallback", async () => {
  const context = setup({ nativeIds: [] });
  await openFamiliarManager(context.owner, context.familiar.id);
  const configuration = FakeDialog.instances.at(-1).legacyConfiguration;
  assert.match(configuration.content, /FamiliarNativeSystemRequired/);
  assert.doesNotMatch(configuration.content, /name="familiar-selection"/);
  assert.equal(Object.hasOwn(configuration.buttons, "save"), false);
  assert.equal(context.fetchCalls, 0);
});

test("legacy SF2e Dailies delegation can be disconnected without preparing abilities", async () => {
  const context = setup();
  const dailies = "pf2e-dailies";
  context.owner.flags[ID] = {
    dailiesFamiliar: { enabled: true, previousBuiltIn: false },
  };
  context.owner.flags[dailies] = {
    disabled: { dailies: { familiar: true } },
    custom: "keep",
  };
  await openFamiliarManager(context.owner, context.familiar.id);
  const configuration = FakeDialog.instances.at(-1).legacyConfiguration;
  const { root, listeners, inserted } = renderRoot(context.familiar);
  configuration.render(new DomQuery(root));
  assert.match(inserted.join(""), /data-sfmtp-dailies="disconnect"/);
  assert.equal(typeof listeners.dailies, "function");
  listeners.dailies({ preventDefault() {}, stopPropagation() {} });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(context.owner.flags[ID].dailiesFamiliar.enabled, false);
  assert.equal(context.owner.flags[dailies].disabled.dailies.familiar, false);
  assert.equal(context.owner.flags[dailies].custom, "keep");
  assert.equal(context.familiar.writes.created, 0);
});

test("PF2e manager retains the 38-entry local selection workflow", async () => {
  const context = setup({ system: "pf2e" });
  await openFamiliarManager(context.owner, context.familiar.id);
  const configuration = FakeDialog.instances.at(-1).legacyConfiguration;
  assert.equal((configuration.content.match(/name="familiar-selection"/g) ?? []).length, 38);
  assert.equal(Object.hasOwn(configuration.buttons, "save"), true);
  assert.equal(context.fetchCalls, 1);
});

test("Legacy familiar import fills repeatable counts by catalog ID", async () => {
  const context = setup({ system: "pf2e" });
  await context.owner.setFlag(ID, "robot", {
    familiarAbilities: [
      { catalogId: "skilled" },
      { catalogId: "skilled" },
      { catalogId: "flier" },
    ],
  });
  const skilled = {
    type: "number",
    value: "0",
    min: "0",
    dataset: { sfmtpId: "skilled" },
    disabled: false,
  };
  const flier = {
    type: "checkbox",
    value: "flier",
    dataset: { sfmtpId: "flier" },
    checked: false,
    disabled: false,
  };
  await openFamiliarManager(context.owner, context.familiar.id);
  const configuration = FakeDialog.instances.at(-1).legacyConfiguration;
  const { root, listeners } = renderRoot(context.familiar, {
    selections: [skilled, flier],
  });
  configuration.render(new DomQuery(root));
  listeners.legacy({ preventDefault() {}, stopPropagation() {} });
  assert.equal(skilled.value, "2");
  assert.equal(flier.checked, true);
});

test("Familiar save reports quantity validation errors instead of rejecting", async () => {
  const context = setup({ system: "pf2e" });
  const errors = [];
  ui.notifications.error = (message) => errors.push(message);
  const skilled = {
    type: "number",
    value: "3",
    dataset: { sfmtpId: "skilled" },
  };
  await openFamiliarManager(context.owner, context.familiar.id);
  const configuration = FakeDialog.instances.at(-1).legacyConfiguration;
  const { root } = renderRoot(context.familiar, { selections: [skilled] });
  await configuration.buttons.save.callback(new DomQuery(root));
  assert.deepEqual(errors, ["SFMTP.FamiliarLimit"]);
  assert.equal(context.familiar.writes.created, 0);
});
