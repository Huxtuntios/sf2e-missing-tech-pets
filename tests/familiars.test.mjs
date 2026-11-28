// Проверки документов и mocks. Подготовка актёра и Rule Elements в Foundry не запускается.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { extractPack } from "@foundryvtt/foundryvtt-cli";
import { buildFamiliarSource } from "../scripts/familiar-sources.mjs";
import * as familiarServices from "../scripts/familiars.mjs";
import { initializeContentLocalization } from "../scripts/content-localization.mjs";
import {
  linkFamiliar,
  createFamiliar,
  linkedFamiliars,
  familiarAllowance,
  savePetProfile,
  syncFamiliarAbilities,
  setInnateFamiliarItems,
  familiarFingerprint,
  familiarCanRemove,
  familiarCatalog,
} from "../scripts/familiars.mjs";
const ID = "sf2e-missing-tech-pets";
const root = path.resolve(import.meta.dirname, "..");
const catalog = JSON.parse(
  await readFile(path.join(root, "data/familiar-abilities.json"), "utf8"),
);
class Collection extends Map {
  [Symbol.iterator]() {
    return this.values();
  }
}
let serial = 0;
class Item {
  constructor(source) {
    this.source = structuredClone(source);
    this.id = `item${++serial}`;
    this.source._id = this.id;
    // Имитируем дополнение отсутствующих полей схемой при создании.
    this.source.system._migration = { version: 1 };
    this.source.system.deathNote = "";
    this.source.system.description = { gm: "", ...this.source.system.description };
    this.source.system.traits = { otherTags: [], ...this.source.system.traits };
    delete this.source.system.traits.rarity;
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
  async setFlag(scope, key, value) {
    this.source.flags ??= {};
    this.source.flags[scope] ??= {};
    this.source.flags[scope][key] = structuredClone(value);
  }
  async update(data) {
    for (const [key, value] of Object.entries(data)) {
      const parts = key.split(".");
      let cursor = this.source;
      for (const part of parts.slice(0, -1)) cursor = cursor[part] ??= {};
      cursor[parts.at(-1)] = structuredClone(value);
    }
    return this;
  }
}
class MockActor {
  constructor(id, type = "character", master = null) {
    this.id = id;
    this.name = id;
    this.type = type;
    this.isOwner = true;
    this.level = 6;
    this.ownership = { default: 0, player: 3 };
    this.system = {
      master: { id: master, ability: "int" },
      attributes: { familiarAbilities: { value: 2 } },
    };
    this.flags = {};
    this.items = new Collection();
    this.writes = { created: 0, deleted: 0 };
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
      cursor[parts.at(-1)] = value;
    }
    return this;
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
    for (const id of ids) {
      this.items.delete(id);
      this.writes.deleted++;
    }
  }
}
function setup() {
  const owner = new MockActor("owner"),
    familiar = new MockActor("familiar", "familiar", owner.id);
  globalThis.game = {
    system: { id: "pf2e" },
    modules: new Map([["pf2e-animal-companions", { active: true }]]),
    actors: new Collection([
      [owner.id, owner],
      [familiar.id, familiar],
    ]),
    i18n: { localize: (key) => key },
  };
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => structuredClone(catalog),
  });
  globalThis.Actor = { create: async (data) => data };
  return { owner, familiar };
}
const rejectsKey = (promise, key) => assert.rejects(promise, new RegExp(key));
test("UI-счётчики повторяемых способностей преобразуются в список без потери копий", () => {
  setup();
  const convert = familiarServices.familiarSelectionIds;
  assert.equal(typeof convert, "function");
  assert.deepEqual(
    convert([
      { type: "checkbox", value: "flier", checked: true },
      { type: "checkbox", value: "darkvision", checked: false },
      { type: "number", value: "2", dataset: { sfmtpId: "skilled" } },
    ]),
    ["flier", "skilled", "skilled"],
  );
  assert.throws(() =>
    convert([
      { type: "number", value: "1.5", dataset: { sfmtpId: "skilled" } },
    ]),
  );
  assert.throws(() =>
    convert(
      [{ type: "number", value: "2", dataset: { sfmtpId: "skilled" } }],
      1,
    ),
  );
  assert.throws(() =>
    convert(
      [{ type: "number", value: "1001", dataset: { sfmtpId: "skilled" } }],
      2000,
    ),
    /FamiliarWorkLimit/,
  );
});
test("38 полных PF2e Action Items с неизменяемыми уникальными ID и источниками", () => {
  assert.equal(catalog.entries.length, 38);
  assert.equal(new Set(catalog.entries.map((e) => e.itemId)).size, 38);
  for (const entry of catalog.entries) {
    assert.ok(entry.description.length > 20);
    assert.equal(Object.hasOwn(entry, "sourceUrl"), false);
    const source = buildFamiliarSource(entry, "pf2e");
    assert.equal(
      source._id,
      createHash("sha256")
        .update(`${ID}:familiar:${entry.id}`)
        .digest("hex")
        .slice(0, 16),
    );
    assert.equal(source.type, "action");
    assert.equal(source.system.category, "familiar");
    assert.equal(source.system.slug, entry.id);
    assert.equal(
      source.flags.core.sourceId,
      `Compendium.${ID}.pf2e-familiar-abilities.Item.${entry.itemId}`,
    );
    assert.doesNotMatch(
      JSON.stringify(source),
      /systems\/sf2e|flags\.sf2e|Compendium\.sf2e\./,
    );
    if (entry.automation === "manual")
      assert.deepEqual(source.system.rules, []);
  }
  assert.equal(
    catalog.entries.filter((e) => e.automation === "rules").length,
    17,
  );
});
test("В Rule Elements только сверенные пассивные схемы; стоимость Familiar Focus — 2 действия", () => {
  for (const e of catalog.entries)
    for (const rule of e.rules)
      assert.ok(
        ["BaseSpeed", "Sense", "FlatModifier", "ActorTraits", "ChoiceSet", "Note", "Immunity", "Resistance"].includes(
          rule.key,
        ),
      );
  assert.equal(
    buildFamiliarSource(catalog.entries.find((e) => e.id === "familiar-focus"), "pf2e")
      .system.actions.value,
    2,
  );
  assert.match(
    catalog.entries.find((e) => e.id === "vital-bond").description,
    /Transfer Vitality/,
  );
  assert.doesNotMatch(
    catalog.entries.find((e) => e.id === "spell-delivery").description,
    /Vital Bond/,
  );
});
test("38 PF2e LevelDB документов совпадают с JSONL, фабрикой и редактируемыми источниками", async () => {
  const output = await mkdtemp(path.join(tmpdir(), "sfmtp-pf2e-familiars-"));
  await extractPack(path.join(root, "packs/pf2e-familiar-abilities"), output, {
    log: false,
  });
  const files = (await readdir(output)).filter((file) =>
    file.endsWith(".json"),
  );
  assert.equal(files.length, 38);
  const jsonl = (
    await readFile(path.join(root, "packs/pf2e-familiar-abilities.db"), "utf8")
  )
    .trim()
    .split("\n")
    .map(JSON.parse);
  for (const file of files) {
    const source = JSON.parse(await readFile(path.join(output, file), "utf8"));
    delete source._key;
    const entry = catalog.entries.find((e) => e.itemId === source._id);
    assert.deepEqual(source, buildFamiliarSource(entry, "pf2e"));
    assert.deepEqual(
      source,
      jsonl.find((e) => e._id === source._id),
    );
    assert.deepEqual(
      source,
      JSON.parse(
        await readFile(
          path.join(root, "packs/src/pf2e-familiar-abilities", entry.id + ".json"),
          "utf8",
        ),
      ),
    );
  }
});
test("Используется нативная связь system.master; роботы и другие владельцы не подменяются", async () => {
  const { owner, familiar } = setup();
  await linkFamiliar(owner, familiar, "wis");
  assert.equal(familiar.system.master.ability, "wis");
  assert.equal(linkedFamiliars(owner).length, 1);
  const other = new MockActor("other");
  game.actors.set(other.id, other);
  await rejectsKey(linkFamiliar(other, familiar), "FamiliarOccupied");
  await rejectsKey(
    linkFamiliar(owner, new MockActor("robot")),
    "FamiliarAccess",
  );
  await rejectsKey(linkFamiliar(owner, familiar, "invalid"), "FamiliarAccess");
});
test("Создаётся Actor familiar с правами владельца, а не character с параллельными формулами", async () => {
  const { owner, familiar } = setup();
  game.actors.delete(familiar.id);
  const source = await createFamiliar(owner, "cha");
  assert.equal(source.type, "familiar");
  assert.deepEqual(source.system, { master: { id: owner.id, ability: "cha" } });
  assert.deepEqual(source.ownership, owner.ownership);
});
test("Нельзя создавать дубликат фамильяра или связывать второго незаметно", async () => {
  const { owner } = setup();
  await rejectsKey(createFamiliar(owner), "FamiliarAmbiguous");
  const other = new MockActor("second", "familiar");
  game.actors.set(other.id, other);
  await rejectsKey(linkFamiliar(owner, other), "FamiliarAmbiguous");
});
test("Фамильяры доступны без Companion Compendia в обеих системах; права проверяются", async () => {
  const { owner, familiar } = setup();
  game.modules.get("pf2e-animal-companions").active = false;
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  assert.match([...familiar.items][0].source.img, /^systems\/pf2e\//);
  assert.match([...familiar.items][0].flags.core.sourceId, /\.pf2e-familiar-abilities\./);
  game.system.id = "sf2e";
  await rejectsKey(syncFamiliarAbilities(owner, familiar, []), "FamiliarNativeSystemRequired");
  assert.equal(familiar.items.size, 1);
  game.system.id = "other";
  await rejectsKey(syncFamiliarAbilities(owner, familiar, []), "SystemMismatch");
  game.system.id = "sf2e";
  familiar.isOwner = false;
  await rejectsKey(
    syncFamiliarAbilities(owner, familiar, []),
    "FamiliarAccess",
  );
});
test("Лимит 2, нативные дополнительные способности и явный лимит различаются", async () => {
  const { owner, familiar } = setup();
  assert.equal(familiarAllowance(owner, familiar), 2);
  owner.system.attributes.familiarAbilities.value = 4;
  assert.equal(familiarAllowance(owner, familiar), 4);
  await familiar.setFlag(ID, "familiarAllowance", 3);
  assert.equal(familiarAllowance(owner, familiar), 3);
});
test("Без источника и нативного счётчика лимит нулевой, ручной override остаётся доступен", async () => {
  const { owner, familiar } = setup();
  owner.system.attributes.familiarAbilities.value = 0;
  assert.equal(familiarAllowance(owner, familiar), 0);
  await rejectsKey(syncFamiliarAbilities(owner, familiar, ["flier"]), "FamiliarLimit");
  assert.equal(familiar.writes.created, 0);
  game.modules.set("sf2e-anachronism", { active: true });
  const grant = new Item({
    name: "Familiar", type: "feat", system: { slug: "familiar", traits: { value: ["technomancer"] } },
    flags: { core: { sourceId: "Compendium.sf2e-anachronism.feats.Item.Lxp9qwru0FVWmoE7" } },
  });
  owner.items.set(grant.id, grant);
  assert.equal(familiarAllowance(owner, familiar), 2);
  await familiar.setFlag(ID, "familiarAllowance", 5);
  assert.equal(familiarAllowance(owner, familiar), 5);
  await familiar.setFlag(ID, "familiarAllowance", 0);
  assert.equal(familiarAllowance(owner, familiar), 0);
  await familiar.setFlag(ID, "familiarAllowance", 60);
  assert.equal(familiarAllowance(owner, familiar), 60);
});
test("Повторная синхронизация не создаёт копии даже после добавления системных полей", async () => {
  const { owner, familiar } = setup();
  assert.deepEqual(
    await syncFamiliarAbilities(owner, familiar, ["flier", "darkvision"]),
    { created: 2, removed: 0, protected: 0, upgraded: 0 },
  );
  const ids = [...familiar.items.keys()];
  assert.deepEqual(
    await syncFamiliarAbilities(owner, familiar, [
      "flier",
      "darkvision",
      "flier",
    ]),
    { created: 0, removed: 0, protected: 0, upgraded: 0 },
  );
  assert.deepEqual([...familiar.items.keys()], ids);
  assert.equal(familiar.writes.created, 2);
  assert.deepEqual(
    await syncFamiliarAbilities(owner, familiar, ["climber", "darkvision"]),
    { created: 1, removed: 1, protected: 0, upgraded: 0 },
  );
  assert.equal(familiar.items.size, 2);
  assert.equal(familiar.writes.deleted, 1);
  assert.ok([...familiar.items].some((i) => i.system.slug === "climber"));
  assert.deepEqual(await syncFamiliarAbilities(owner, familiar, []), {
    created: 0,
    removed: 2,
    protected: 0,
    upgraded: 0,
  });
  assert.deepEqual(familiar.writes, { created: 3, deleted: 3 });
});
test("Повторяемая Skilled создаёт независимые копии и сохраняет выборы при resync", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["skilled", "skilled"]);
  const items = [...familiar.items];
  assert.equal(items.length, 2);
  assert.notEqual(items[0].id, items[1].id);
  assert.ok(items.every((item) => item.system.slug === "skilled"));
  items[0].system.rules[0].selection = "arcana";
  items[0].source.flags.sf2e = {
    rulesSelections: { skill: "arcana" },
  };
  await items[0].setFlag(ID, "familiarManaged", {
    controllerActorId: owner.id,
    fingerprint: familiarFingerprint(items[0]),
  });
  assert.deepEqual(
    await syncFamiliarAbilities(owner, familiar, ["skilled", "skilled"]),
    { created: 0, removed: 0, protected: 0, upgraded: 0 },
  );
  assert.equal(items[0].system.rules[0].selection, "arcana");
  await syncFamiliarAbilities(owner, familiar, ["skilled"]);
  assert.equal(familiar.items.size, 1);
  assert.ok(familiar.items.has(items[0].id));
});

test("Уменьшение repeatable count не обновляет уже удалённые surplus copies", async () => {
  const { owner, familiar } = setup();
  owner.system.attributes.familiarAbilities.value = 3;
  await syncFamiliarAbilities(owner, familiar, ["skilled", "skilled", "skilled"]);
  const [retained, ...surplus] = [...familiar.items];
  for (const item of surplus) {
    item.source.system.description.value = "Legacy managed description";
    await item.setFlag(ID, "familiarManaged", {
      controllerActorId: owner.id,
      fingerprint: familiarFingerprint(item),
    });
    item.update = async () => {
      throw new Error("deleted item updated");
    };
  }
  const result = await syncFamiliarAbilities(owner, familiar, ["skilled"]);
  assert.deepEqual(result, {
    created: 0,
    removed: 2,
    protected: 0,
    upgraded: 0,
  });
  assert.deepEqual([...familiar.items.keys()], [retained.id]);
});

test("Familiar sync enforces the operational budget before creating an Item batch", async () => {
  const { owner, familiar } = setup();
  owner.system.attributes.familiarAbilities.value = 2000;
  familiar.createEmbeddedDocuments = async () => {
    throw new Error("oversized batch created");
  };
  await rejectsKey(
    syncFamiliarAbilities(owner, familiar, Array(1001).fill("skilled")),
    "FamiliarWorkLimit",
  );
  assert.equal(familiar.writes.created, 0);
});

test("Врождённая повторяемая способность учитывается отдельно от управляемых копий", async () => {
  const { owner, familiar } = setup();
  owner.system.attributes.familiarAbilities.value = 3;
  await syncFamiliarAbilities(owner, familiar, ["skilled", "skilled"]);
  const [innate, managed] = [...familiar.items];
  await setInnateFamiliarItems(familiar, [innate.id]);
  assert.deepEqual(
    await syncFamiliarAbilities(owner, familiar, [
      "skilled",
      "skilled",
      "skilled",
    ]),
    { created: 1, removed: 0, protected: 1, upgraded: 0 },
  );
  assert.equal(familiar.items.size, 3);
  assert.ok(familiar.items.has(innate.id));
  assert.ok(familiar.items.has(managed.id));
  await syncFamiliarAbilities(owner, familiar, ["skilled", "skilled"]);
  assert.equal(familiar.items.size, 2);
  assert.ok(familiar.items.has(innate.id));
  assert.ok(familiar.items.has(managed.id));
});

test("Две параллельные записи последовательно меняют набор без дубликатов", async () => {
  const { owner, familiar } = setup();
  await Promise.all([
    syncFamiliarAbilities(owner, familiar, ["flier"]),
    syncFamiliarAbilities(owner, familiar, ["darkvision"]),
  ]);
  assert.equal(familiar.items.size, 1);
  assert.equal([...familiar.items][0].system.slug, "darkvision");
});
test("Превышение лимита и неизвестные записи не изменяют предметы", async () => {
  const { owner, familiar } = setup();
  await rejectsKey(
    syncFamiliarAbilities(owner, familiar, ["flier", "darkvision", "tough"]),
    "FamiliarLimit",
  );
  await rejectsKey(
    syncFamiliarAbilities(owner, familiar, ["invented"]),
    "FamiliarSelectionInvalid",
  );
  assert.equal(familiar.writes.created, 0);
});
test("Construct автоматизируется через ActorTraits; иммунитеты выводит система из признака", () => {
  const entry = catalog.entries.find((e) => e.id === "construct");
  assert.equal(entry.automation, "rules");
  assert.deepEqual(entry.rules, [
    { key: "ActorTraits", add: ["construct"], remove: ["animal"] },
  ]);
  assert.deepEqual(entry.prerequisites, ["tough"]);
});
test("Tough/Construct и другие prerequisites проверяются до записи", async () => {
  const { owner, familiar } = setup();
  await rejectsKey(
    syncFamiliarAbilities(owner, familiar, ["construct"]),
    "FamiliarPrerequisites",
  );
  await syncFamiliarAbilities(owner, familiar, ["tough", "construct"]);
  assert.equal(familiar.items.size, 2);
  await rejectsKey(
    syncFamiliarAbilities(owner, familiar, ["masters-form"]),
    "FamiliarPrerequisites",
  );
});
test("Снижение уровня не удаляет уже выбранные Kinspeech и Speech", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["speech", "kinspeech"]);
  const ids = [...familiar.items.keys()];
  owner.level = 5;
  await rejectsKey(
    syncFamiliarAbilities(owner, familiar, ["speech", "kinspeech"]),
    "FamiliarPrerequisites",
  );
  assert.deepEqual([...familiar.items.keys()], ids);
  assert.equal(familiar.writes.deleted, 0);
});

test("Врождённая способность остаётся и занимает место ежедневного набора", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  const item = [...familiar.items][0];
  await setInnateFamiliarItems(familiar, [item.id]);
  await syncFamiliarAbilities(owner, familiar, ["darkvision"]);
  assert.equal(familiar.items.size, 2);
  await rejectsKey(
    syncFamiliarAbilities(owner, familiar, ["darkvision", "tough"]),
    "FamiliarLimit",
  );
  assert.ok(familiar.items.has(item.id));
});
test("Изменённые и вручную добавленные Items не удаляются и не дублируются", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  const edited = [...familiar.items][0];
  edited.source.name = "Player edited Flier";
  await syncFamiliarAbilities(owner, familiar, []);
  assert.ok(familiar.items.has(edited.id));
  const source = buildFamiliarSource(
    catalog.entries.find((e) => e.id === "tough"),
    "pf2e",
  );
  await familiar.createEmbeddedDocuments("Item", [source]);
  await syncFamiliarAbilities(owner, familiar, ["flier", "tough"]);
  assert.equal(familiar.items.size, 2);
});
test("Неизменённая управляемая копия Construct получает ActorTraits при повторном сохранении", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["tough", "construct"]);
  const construct = [...familiar.items].find(
    (item) => item.system.slug === "construct",
  );
  // Копия 1.7.0: правила пусты, снимок соответствует её текущему состоянию.
  construct.source.system.rules = [];
  await construct.setFlag(ID, "familiarManaged", {
    controllerActorId: owner.id,
    fingerprint: familiarFingerprint(construct),
  });
  assert.deepEqual(
    await syncFamiliarAbilities(owner, familiar, ["tough", "construct"]),
    { created: 0, removed: 0, protected: 0, upgraded: 1 },
  );
  assert.deepEqual(construct.system.rules, [
    { key: "ActorTraits", add: ["construct"], remove: ["animal"] },
  ]);
  assert.equal(familiarCanRemove(construct, owner, familiar), true);
  assert.deepEqual(
    await syncFamiliarAbilities(owner, familiar, ["tough", "construct"]),
    { created: 0, removed: 0, protected: 0, upgraded: 0 },
  );
  // Обновлённую копию по-прежнему можно снять через менеджер.
  assert.deepEqual(await syncFamiliarAbilities(owner, familiar, []), {
    created: 0,
    removed: 2,
    protected: 0,
    upgraded: 0,
  });
});
test("Прерванное обновление не оставляет копию с новым содержимым и старым снимком", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["tough", "construct"]);
  const construct = [...familiar.items].find(
    (item) => item.system.slug === "construct",
  );
  construct.source.system.rules = [];
  await construct.setFlag(ID, "familiarManaged", {
    controllerActorId: owner.id,
    fingerprint: familiarFingerprint(construct),
  });
  const before = construct.toObject();
  const update = construct.update.bind(construct);
  construct.update = async () => {
    throw new Error("write failed");
  };
  await assert.rejects(
    syncFamiliarAbilities(owner, familiar, ["tough", "construct"]),
    /write failed/,
  );
  // Запись не произошла: содержимое и снимок прежние, копия остаётся управляемой.
  assert.deepEqual(construct.toObject(), before);
  assert.equal(familiarCanRemove(construct, owner, familiar), true);
  construct.update = update;
  assert.deepEqual(
    await syncFamiliarAbilities(owner, familiar, ["tough", "construct"]),
    { created: 0, removed: 0, protected: 0, upgraded: 1 },
  );
  assert.equal(familiarCanRemove(construct, owner, familiar), true);
});
test("Изменённая игроком копия Construct не обновляется и остаётся защищённой", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["tough", "construct"]);
  const construct = [...familiar.items].find(
    (item) => item.system.slug === "construct",
  );
  construct.source.name = "Player edited Construct";
  const result = await syncFamiliarAbilities(owner, familiar, [
    "tough",
    "construct",
  ]);
  assert.equal(result.upgraded, 0);
  assert.equal(result.protected, 1);
  assert.equal(construct.source.name, "Player edited Construct");
  assert.deepEqual(construct.system.rules, [
    { key: "ActorTraits", add: ["construct"], remove: ["animal"] },
  ]);
});
test("Отказ загрузки источника и неправильная связь ничего не очищают", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  globalThis.fetch = async () => ({ ok: false });
  await rejectsKey(
    syncFamiliarAbilities(owner, familiar, []),
    "FamiliarCatalogMissing",
  );
  assert.equal(familiar.items.size, 1);
  familiar.system.master.id = "someone-else";
  await rejectsKey(
    syncFamiliarAbilities(owner, familiar, []),
    "FamiliarAccess",
  );
  assert.equal(familiar.items.size, 1);
});
test("Ошибка создания нового набора не удаляет действовавший", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  familiar.createEmbeddedDocuments = async () => {
    throw new Error("write failed");
  };
  await assert.rejects(
    syncFamiliarAbilities(owner, familiar, ["darkvision"]),
    /write failed/,
  );
  assert.equal(familiar.items.size, 1);
});
for (const count of [0, 1]) {
  test(`Отмена создания после ${count} новых Items сохраняет прежний набор`, async () => {
    const { owner, familiar } = setup();
    await syncFamiliarAbilities(owner, familiar, ["flier"]);
    const original = [...familiar.items][0];
    const snapshot = original.toObject();
    const create = familiar.createEmbeddedDocuments.bind(familiar);
    familiar.createEmbeddedDocuments = (type, sources) =>
      create(type, sources.slice(0, count));
    await rejectsKey(
      syncFamiliarAbilities(owner, familiar, ["darkvision", "climber"]),
      "FamiliarCreateIncomplete",
    );
    assert.deepEqual([...familiar.items.keys()], [original.id]);
    assert.deepEqual(original.toObject(), snapshot);
    familiar.createEmbeddedDocuments = create;
    const result = await syncFamiliarAbilities(owner, familiar, ["darkvision"]);
    assert.deepEqual(result, { created: 1, removed: 1, protected: 0, upgraded: 0 });
  });
}
test("Ошибка сохранения снимка откатывает только новый набор", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  const original = [...familiar.items][0];
  const create = familiar.createEmbeddedDocuments.bind(familiar);
  familiar.createEmbeddedDocuments = async (type, sources) => {
    const items = await create(type, sources);
    items.at(-1).setFlag = async () => {
      throw new Error("fingerprint write failed");
    };
    return items;
  };
  await assert.rejects(
    syncFamiliarAbilities(owner, familiar, ["darkvision", "climber"]),
    /fingerprint write failed/,
  );
  assert.deepEqual([...familiar.items.keys()], [original.id]);
});
test("Откат сохраняет новый Item, если пользователь успел изменить его", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  const original = [...familiar.items][0];
  const create = familiar.createEmbeddedDocuments.bind(familiar);
  let edited;
  familiar.createEmbeddedDocuments = async (type, sources) => {
    const items = await create(type, sources);
    edited = items[0];
    items.at(-1).setFlag = async () => {
      edited.source.name = "Player edit during replacement";
      throw new Error("fingerprint write failed");
    };
    return items;
  };
  await assert.rejects(
    syncFamiliarAbilities(owner, familiar, ["darkvision", "climber"]),
    /fingerprint write failed/,
  );
  assert.deepEqual([...familiar.items.keys()], [original.id, edited.id]);
  assert.equal(edited.source.name, "Player edit during replacement");
});
test("Частичное создание не удаляет одновременно добавленный вручную Item", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  const original = [...familiar.items][0];
  const create = familiar.createEmbeddedDocuments.bind(familiar);
  let manual;
  familiar.createEmbeddedDocuments = async (type, sources) => {
    const items = await create(type, sources.slice(0, 1));
    [manual] = await create(type, [
      buildFamiliarSource(catalog.entries.find((entry) => entry.id === "tough"), "pf2e"),
    ]);
    return items;
  };
  await rejectsKey(
    syncFamiliarAbilities(owner, familiar, ["darkvision", "climber"]),
    "FamiliarCreateIncomplete",
  );
  assert.deepEqual([...familiar.items.keys()], [original.id, manual.id]);
});
test("Ошибка отката сообщает обе причины и не удаляет прежний набор", async () => {
  const { owner, familiar } = setup();
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  const original = [...familiar.items][0];
  const create = familiar.createEmbeddedDocuments.bind(familiar);
  familiar.createEmbeddedDocuments = (type, sources) =>
    create(type, sources.slice(0, 1));
  familiar.deleteEmbeddedDocuments = async () => {
    throw new Error("rollback delete failed");
  };
  await assert.rejects(
    syncFamiliarAbilities(owner, familiar, ["darkvision", "climber"]),
    (error) => {
      assert.ok(error instanceof AggregateError);
      assert.match(error.message, /FamiliarRollbackFailed/);
      assert.match(error.errors[0].message, /FamiliarCreateIncomplete/);
      assert.match(error.errors[1].message, /rollback delete failed/);
      return true;
    },
  );
  assert.ok(familiar.items.has(original.id));
  assert.equal(familiar.items.size, 2);
});
test("Каталог фамильяра загружается из фактического пути модуля", async () => {
  setup();
  game.modules.set(ID, { path: "custom/modules/tech-pets" });
  let requested;
  globalThis.fetch = async (url) => {
    requested = url;
    return { ok: true, json: async () => structuredClone(catalog) };
  };
  assert.deepEqual(await familiarCatalog(), catalog.entries);
  assert.equal(requested, "custom/modules/tech-pets/data/familiar-abilities.json");
});
test("RU создаёт переведённый Item без Babele, сохраняя slug, UUID и ручные правки", async () => {
  const { owner, familiar } = setup();
  game.i18n.lang = "ru";
  const translations = JSON.parse(await readFile(path.join(root, "data/ru-content.json"), "utf8"));
  globalThis.fetch = async (url) => ({ ok: true, json: async () => structuredClone(url.endsWith("ru-content.json") ? translations : catalog) });
  await initializeContentLocalization();
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  const item = [...familiar.items][0];
  assert.equal(item.source.name, "Летун");
  assert.match(item.system.description.value, /Скорость полёта 25 футов/);
  assert.equal(item.system.slug, "flier");
  assert.equal(item.flags[ID].catalogId, "flier");
  assert.match(item.flags.core.sourceId, /\.pf2e-familiar-abilities\.Item\.201b139aa03b9d91$/);
  item.source.name = "Player edited name";
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  assert.equal(item.source.name, "Player edited name");
  assert.equal(familiar.items.size, 1);
});
test("Старая роботизированная конфигурация не переписывается новой панелью", async () => {
  const { owner, familiar } = setup();
  const old = {
    chassisCatalogId: "tank-chassis",
    familiarAbilities: [{ catalogId: "tough", name: "Old note" }],
  };
  await owner.setFlag(ID, "robot", old);
  await syncFamiliarAbilities(owner, familiar, ["flier"]);
  assert.deepEqual(owner.getFlag(ID, "robot"), old);
});
test("Невалидная отметка врождённой способности отклоняется", async () => {
  const { familiar } = setup();
  await rejectsKey(
    setInnateFamiliarItems(familiar, ["unknown"]),
    "FamiliarSelectionInvalid",
  );
});

test("Pet-профиль принимает только две Pet-способности, не создаёт Items и сохраняет неизвестные поля", async () => {
  const { owner, familiar } = setup();
  familiar.system.master.id = null;
  await owner.setFlag(ID, "petProfile", { customNote: "keep" });
  await savePetProfile(owner, {
    enabled: true,
    name: "Pet",
    abilities: ["flier", "darkvision"],
  });
  assert.equal(owner.getFlag(ID, "petProfile").customNote, "keep");
  assert.equal(owner.items.size, 0);
  await assert.rejects(
    savePetProfile(owner, { enabled: true, abilities: ["flier", "flier"] }),
  );
  await assert.rejects(
    savePetProfile(owner, {
      enabled: true,
      abilities: ["flier", "lifelink"],
    }),
  );
  assert.deepEqual(owner.getFlag(ID, "petProfile").abilities, [
    "flier",
    "darkvision",
  ]);
  familiar.system.master.id = owner.id;
  await assert.rejects(
    savePetProfile(owner, {
      enabled: true,
      abilities: ["flier", "darkvision"],
    }),
  );
  await savePetProfile(owner, {
    enabled: false,
    abilities: ["flier", "darkvision"],
  });
  assert.equal(owner.getFlag(ID, "petProfile").enabled, false);
});

test("Pet-профиль принимает GM-добавленную familiar-способность, но не master-способность", async () => {
  const { owner, familiar } = setup();
  familiar.system.master.id = null;
  globalThis.game.user = { isGM: true };
  await savePetProfile(owner, {
    enabled: true,
    name: "Pet",
    abilities: ["flier", "accompanist"],
  });
  assert.deepEqual(owner.getFlag(ID, "petProfile").abilities, [
    "flier",
    "accompanist",
  ]);
  await assert.rejects(
    savePetProfile(owner, {
      enabled: true,
      abilities: ["flier", "lifelink"],
    }),
  );
});

test("Игрок не может самостоятельно добавить familiar-способность Pet через API", async () => {
  const { owner, familiar } = setup();
  familiar.system.master.id = null;
  globalThis.game.user = { isGM: false };
  await assert.rejects(
    savePetProfile(owner, {
      enabled: true,
      abilities: ["flier", "accompanist"],
    }),
    /PetSelectionInvalid/,
  );
  await savePetProfile(owner, {
    enabled: true,
    abilities: ["flier", "darkvision"],
  });
  assert.deepEqual(owner.getFlag(ID, "petProfile").abilities, [
    "flier",
    "darkvision",
  ]);
});
