import {
  buildCustomizationSource,
  preserveCustomizationChoices,
} from "./customization-sources.mjs";
import { choiceVariants } from "./choice-variants.mjs";
import { initializeDailiesIntegration } from "./dailies.mjs";
import { openCatalogSource } from "./catalog-sources.mjs";
import { abilityRow, bindAbilityRows } from "./ability-row.mjs";
import { enrichRowBodies } from "./rich-text.mjs";
import "./babele.mjs";
import { localizeCatalog, localizeItemSource, displayField, displayTerm } from "./content-localization.mjs";
import {
  registerSheetIntegration,
  requirementMessage,
} from "./sheet-integration.mjs";
import { t, initializeLocalization } from "./i18n.mjs";
import { openFamiliarManager } from "./familiar-ui.mjs";
import { openExocortexManager, renderExocortexSheet } from "./exocortex-ui.mjs";
import { registerExocortexDevices, getExocortexDeviceData, performExocortexOperation, getTurretActor, rollTurretStrike } from "./exocortex-devices.mjs";
import { sourceCustomizationSlots } from "./companion-sources.mjs";
import { openCompanionSources } from "./companion-sources-ui.mjs";
import {
  isMechanic,
  customizationCapacity,
  unmetCustomizationRequirements,
} from "./exocortex-rules.mjs";
import {
  droneCommercialSlots,
  installExocortexActions,
} from "./exocortex.mjs";
import {
  familiarOwner,
  linkedFamiliars,
  linkFamiliar,
  createFamiliar,
  syncFamiliarAbilities,
} from "./familiars.mjs";
import {
  applyChassisChoices,
  imitationOptions,
  allowedSizes,
  buildChassisSource as createChassisSource,
  buildManeuverSource as createManeuverSource,
  slugify as normalizedSlug,
} from "./item-sources.mjs";
import { TechPetsDialog as Dialog } from "./dialog.mjs";
import {
  supportedSystem,
  systemId,
  ownPackName,
  companionPackKey,
  companionClassUuid,
  registerMinibotEquipmentTrait,
  registerMinibotCreatureTrait,
} from "./system-context.mjs";

const MODULE_ID = "sf2e-missing-tech-pets";
const DEPENDENCY_ID = "pf2e-animal-companions";
const FLAG = MODULE_ID;

const PACKS = [
  { key: "sf-AC-Ancestries-and-Class", label: "Ancestries" },
  { key: "sf-AC-Feats", label: "Feats" },
  { key: "sf-AC-Advanced-Maneuvers", label: "Maneuvers" },
  { key: "sf-AC-effects", label: "Effects" },
  { key: "sf-AC-Features", label: "Features" },
  { key: "sf-AC-Support", label: "Support" },
  { key: "sf-AC-Construct-Companions", label: "Constructs" },
  { key: "sf-AC-Construct-Breakthroughs", label: "Breakthroughs" },
  { key: "sf-AC-Eidolons", label: "Eidolons" },
  { key: "sf-AC-Evolution-Feats", label: "Evolution" },
  { key: "sf-AC-Followers", label: "Followers" },
];

const esc = (value) => foundry.utils.escapeHTML(String(value ?? ""));
const dependency = () => game.modules.get(DEPENDENCY_ID);
const packId = (key) => `${DEPENDENCY_ID}.${companionPackKey(key)}`;
const ownPackId = (name) => `${MODULE_ID}.${ownPackName(name)}`;

function isCompatibleItemPack(pack) {
  if (pack?.documentName !== "Item") return false;
  const system = systemId();
  const other = system === "sf2e" ? "pf2e" : "sf2e";
  const collection = String(pack.collection ?? "").replace(/^Compendium\./, "");
  const declaredSystem = String(
    pack.metadata?.system ?? pack.metadata?.systemId ?? "",
  ).toLowerCase();
  const packageName = String(pack.metadata?.packageName ?? "").toLowerCase();
  if (declaredSystem && declaredSystem !== system) return false;
  if (packageName === other || collection.startsWith(`${other}.`)) return false;
  const companionPrefix = `${DEPENDENCY_ID}.${system === "sf2e" ? "sf-AC-" : "AC-"}`;
  if (
    collection.startsWith(`${DEPENDENCY_ID}.`) &&
    !collection.startsWith(companionPrefix)
  )
    return false;
  if (
    !declaredSystem &&
    !collection.startsWith(`${system}.`) &&
    !collection.startsWith(`${MODULE_ID}.${system === "pf2e" ? "pf2e-" : ""}`) &&
    !collection.startsWith(companionPrefix)
  )
    return false;
  return true;
}

function missingCompanionPacks() {
  return PACKS.filter(
    ({ key }) => !isCompatibleItemPack(game.packs.get(packId(key))),
  ).map(({ key }) => key);
}

function activeActor() {
  return (
    globalThis.canvas?.tokens?.controlled?.[0]?.actor ??
    game.user.character ??
    null
  );
}

function getRobotData(actor) {
  const saved = actor.getFlag(FLAG, "robot") ?? {};
  const data = foundry.utils.mergeObject(
    {
      baseSlots: 1,
      gradeLimit: "commercial",
      chassis: "",
      chassisCatalogId: "",
      ownerActorId: "",
      companionActorId: "",
      modifications: [],
      familiarAbilities: [],
    },
    foundry.utils.deepClone(saved),
    { inplace: false, insertKeys: true, overwrite: true },
  );
  // Старый drag-and-drop обозначал отдельного робота ссылкой на самого себя.
  // Нормализация не удаляет флаги и не переносит пользовательские предметы.
  if (data.companionActorId === actor.id) {
    data.companionActorId = "";
    data.standaloneCompanion = true;
  }
  return data;
}

function validLink(owner, companion) {
  if (!owner || owner.type !== "character" || owner.isOwner === false)
    return false;
  if (!companion) return true;
  if (
    companion.type !== "character" ||
    companion.isOwner === false ||
    companion.id === owner.id
  )
    return false;
  const ownerData = getRobotData(owner);
  const companionData = getRobotData(companion);
  if (ownerData.ownerActorId || companionData.companionActorId) return false;
  return !companionData.ownerActorId || companionData.ownerActorId === owner.id;
}

async function linkActors(owner, companion) {
  if (!validLink(owner, companion)) {
    ui.notifications.warn(t("InvalidActorLink"));
    return false;
  }
  const data = getRobotData(owner);
  const previous = game.actors.get(data.companionActorId);
  if (previous && previous.id !== companion?.id && previous.isOwner === false)
    return false;
  if (
    previous &&
    previous.id !== companion?.id &&
    getRobotData(previous).ownerActorId === owner.id
  ) {
    const old = getRobotData(previous);
    old.ownerActorId = "";
    await previous.setFlag(FLAG, "robot", old);
  }
  data.companionActorId = companion?.id ?? "";
  data.standaloneCompanion = false;
  await owner.setFlag(FLAG, "robot", data);
  if (companion) {
    const companionData = getRobotData(companion);
    companionData.ownerActorId = owner.id;
    companionData.standaloneCompanion = false;
    await companion.setFlag(FLAG, "robot", companionData);
  }
  await syncAutomation(owner);
  return true;
}

async function setRobotData(actor, data) {
  const next = foundry.utils.deepClone(data);
  const current = getRobotData(actor);
  const owner = next.ownerActorId ? game.actors.get(next.ownerActorId) : null;
  const companion = next.companionActorId
    ? game.actors.get(next.companionActorId)
    : null;
  if (next.companionActorId && (!companion || !validLink(actor, companion))) {
    ui.notifications.warn(t("InvalidActorLink"));
    return null;
  }
  if (
    next.ownerActorId &&
    (!owner || next.companionActorId || !validLink(owner, actor))
  ) {
    ui.notifications.warn(t("InvalidActorLink"));
    return null;
  }
  if (next.ownerActorId !== current.ownerActorId) {
    const previousOwner = game.actors.get(current.ownerActorId);
    if (
      previousOwner &&
      getRobotData(previousOwner).companionActorId === actor.id
    ) {
      if (!(await linkActors(previousOwner, null))) return null;
    }
    if (owner && !(await linkActors(owner, actor))) return null;
  }
  if (next.companionActorId !== current.companionActorId) {
    if (!(await linkActors(actor, companion))) return null;
  }
  return actor.setFlag(FLAG, "robot", next);
}
const CHARACTER_CORE_ITEM_TYPES = new Set(["ancestry"]);
const handledCompanionBuildItems = new Map();

function linkedCompanion(actor) {
  const id = getRobotData(actor).companionActorId;
  return id
    ? (game.actors.get(id) ?? null)
    : getRobotData(actor).standaloneCompanion
      ? actor
      : null;
}

/**
 * Происхождение должно находиться на отдельном character-компаньоне:
 * характеристики подготавливаются штатными средствами SF2e, а не на владельце.
 */
function resolveImportTarget(sourceActor, sourceItem, { notify = true } = {}) {
  if (
    sourceItem.flags?.[MODULE_ID]?.familiarAbility ||
    sourceItem.system?.category === "familiar"
  ) {
    if (sourceActor.type === "familiar") return sourceActor;
    const owner = familiarOwner(sourceActor);
    const familiars = owner ? linkedFamiliars(owner) : [];
    if (familiars.length === 1) return familiars[0];
    if (notify) ui.notifications.warn(t("FamiliarNoMaster"));
    return null;
  }
  const data = getRobotData(sourceActor);
  const hasExplicitLink = Boolean(data.companionActorId);
  const companion = linkedCompanion(sourceActor);
  if (hasExplicitLink && !companion) {
    if (notify) ui.notifications.warn(t("CompanionLinkInvalid"));
    return null;
  }

  const isCoreCharacterItem = CHARACTER_CORE_ITEM_TYPES.has(sourceItem.type);
  // Companion Compendia использует character, а не отдельный тип актора companion.
  const target = companion ?? sourceActor;
  if (isCoreCharacterItem && target.type !== "character") {
    if (notify) ui.notifications.warn(t("CompanionActorInvalid"));
    return null;
  }

  if (isCoreCharacterItem) {
    const sameType = target.items.filter(
      (item) => item.type === sourceItem.type,
    );
    if (sameType.length) {
      const sourceSlug = normalizedSlug(slugOf(sourceItem));
      const sameItem = sameType.some(
        (item) =>
          (sourceSlug && normalizedSlug(slugOf(item)) === sourceSlug) ||
          normalizedSlug(item.name) === normalizedSlug(sourceItem.name),
      );
      const message = sameItem
        ? t("AncestryAlreadyAdded")
        : t("ExistingAncestryMustBeRemoved");
      if (notify) ui.notifications.warn(message);
      return null;
    }
  }
  return target;
}

function importActionLabel(sourceActor, sourceItem) {
  const target = resolveImportTarget(sourceActor, sourceItem, {
    notify: false,
  });
  return target && target.id !== sourceActor.id
    ? t("AddToCompanion")
    : t("AddToActor");
}

async function addCompendiumItem(sourceActor, sourceItem) {
  if (!supportedSystem())
    return ui.notifications.error(t("SystemMismatch"));
  if (sourceItem.pack && !isCompatibleItemPack(game.packs.get(sourceItem.pack)))
    return ui.notifications.warn(t("IncompatibleSource"));
  if (!compatibleSourceDocument(sourceItem))
    return ui.notifications.warn(t("IncompatibleSource"));
  const target = resolveImportTarget(sourceActor, sourceItem);
  if (!target) return null;
  const duplicate = target.items.find(
    (item) => sourceItem.uuid && item.flags?.core?.sourceId === sourceItem.uuid,
  );
  if (duplicate) {
    ui.notifications.info(t("AlreadyImported"));
    return { item: duplicate, target };
  }
  const source = sourceItem.toObject();
  delete source._id;
  // Сохраняем UUID: импорт и штатное перетаскивание используют один источник.
  const fromCompanionCompendia = String(sourceItem.uuid ?? "").startsWith(
    `Compendium.${DEPENDENCY_ID}.`,
  );
  if (String(sourceItem.uuid ?? "").startsWith("Compendium.")) {
    source.flags ??= {};
    source.flags.core ??= {};
    source.flags.core.sourceId ??= sourceItem.uuid;
  }
  const [created] = await target.createEmbeddedDocuments("Item", [source]);
  if (
    created &&
    fromCompanionCompendia &&
    CHARACTER_CORE_ITEM_TYPES.has(created.type)
  ) {
    await handleCompanionBuildItem(created);
  }

  if (target.id !== sourceActor.id) {
    ui.notifications.info(`${t("AddedToCompanion")}: ${target.name}`);
  } else {
    ui.notifications.info(t("Added"));
  }
  return { item: created, target };
}

/**
 * Распознаём штатное перетаскивание происхождения из своего или SF2e-пака зависимости.
 * Связи и выбор синхронизируются; характеристики по-прежнему подготавливает система.
 */
async function handleCompanionBuildItem(item) {
  if (!item || !CHARACTER_CORE_ITEM_TYPES.has(item.type)) return;
  const actor = item.parent;
  if (actor?.type !== "character") return;
  const sourceId = String(
    item.flags?.core?.sourceId ?? item._source?.flags?.core?.sourceId ?? "",
  );
  const fromCompanionCompendia = sourceId.startsWith(
    `Compendium.${DEPENDENCY_ID}.`,
  );
  const fromModulePack = sourceId.startsWith(`Compendium.${MODULE_ID}.`);
  if (!fromCompanionCompendia && !fromModulePack) return;
  const generatedKey = String(item.getFlag?.(FLAG, AUTOMATION_FLAG)?.key ?? "");
  if (generatedKey.startsWith(AUTOMATION_PREFIX)) return;

  const key = `${actor.uuid ?? actor.id}:${item.id}`;
  const previousTask = handledCompanionBuildItems.get(key);
  if (previousTask) return previousTask;

  const task = (async () => {
    try {
      const actorData = getRobotData(actor);
      const chassis = await findChassisEntry(slugOf(item), item.name);
      if (
        !chassis &&
        !actorData.standaloneCompanion &&
        !actorData.ownerActorId &&
        !actorData.companionActorId
      )
        return;
      if (chassis) {
        actorData.chassis = chassis.name;
        actorData.chassisCatalogId = chassis.id;
        actorData.chassisStats = chassisStatLine(chassis);
        // Только собственное шасси получает метку управления и снимок для замены.
        // Чужое происхождение остаётся пользовательским и не перезаписывается.
        if (fromModulePack) {
          const controllerActorId = actorData.ownerActorId || actor.id;
          await item.setFlag(FLAG, AUTOMATION_FLAG, {
            key: `${AUTOMATION_PREFIX}robot-chassis:${chassis.id}`,
            kind: "robot-chassis",
            catalogId: chassis.id,
            sourceUuid: sourceId,
            sourcePack: ownPackId("robot-chassis"),
            controllerActorId,
            fingerprint: itemFingerprint(item.toObject()),
          });
        }
      }
      const owner = actorData.ownerActorId
        ? game.actors.get(actorData.ownerActorId)
        : null;
      if (
        owner?.type === "character" &&
        getRobotData(owner).companionActorId === actor.id
      ) {
        // Выбор виден с обеих сторон связи, без self-link и смешения контроллеров.
        await actor.setFlag(FLAG, "robot", actorData);
        if (chassis) {
          const ownerData = getRobotData(owner);
          ownerData.chassis = chassis.name;
          ownerData.chassisCatalogId = chassis.id;
          ownerData.chassisStats = chassisStatLine(chassis);
          await owner.setFlag(FLAG, "robot", ownerData);
        }
        await syncAutomation(owner);
        return;
      }

      if (!actorData.companionActorId) actorData.standaloneCompanion = true;
      await actor.setFlag(FLAG, "robot", actorData);
      if (
        actorData.standaloneCompanion ||
        actorData.companionActorId === actor.id
      )
        await syncAutomation(actor);
    } catch (error) {
      console.error(
        `${MODULE_ID} | Could not register module/Companion Compendia chassis`,
        error,
      );
    } finally {
      handledCompanionBuildItems.delete(key);
    }
  })();
  handledCompanionBuildItems.set(key, task);
  return task;
}

function parseSlotRules() {
  try {
    const value = String(
      game.settings.get(MODULE_ID, "slotGrantRules") || "{}",
    );
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch (error) {
    console.warn(`${MODULE_ID} | Invalid slotGrantRules JSON`, error);
    return {};
  }
}

function slugOf(item) {
  return item.system?.slug ?? item.system?.identifier ?? item.slug ?? "";
}

function featActorsFor(actor) {
  const candidates = [];
  if (actor.type === "character") candidates.push(actor);
  const linkedId = getRobotData(actor).ownerActorId;
  const linkedActor = linkedId ? game.actors.get(linkedId) : null;
  if (
    linkedActor?.type === "character" &&
    !candidates.some((candidate) => candidate.id === linkedActor.id)
  ) {
    candidates.push(linkedActor);
  }
  return candidates;
}

function grantedSlots(actor) {
  const rules = parseSlotRules();
  const grants = new Map();
  for (const sourceActor of featActorsFor(actor)) {
    for (const item of sourceActor.items) {
      const slug = slugOf(item);
      const identity =
        item.flags?.core?.sourceId ||
        item._stats?.compendiumSource ||
        slug ||
        item.uuid ||
        item.id;
      // Общий slug customization не доказывает право на дополнительный слот.
      const configured =
        slug === "customization" ? 0 : Number(rules[slug] ?? 0);
      const fromFlag = Number(
        item.getFlag?.(FLAG, "modificationSlots") ??
          item.flags?.[FLAG]?.modificationSlots ??
          0,
      );
      const raw = Number.isFinite(configured) ? configured : 0;
      const flag = Number.isFinite(fromFlag) ? fromFlag : 0;
      const amount = Math.max(0, Math.floor(raw), Math.floor(flag));
      grants.set(identity, Math.max(grants.get(identity) ?? 0, amount));
    }
  }
  return [...grants.values()].reduce((total, amount) => total + amount, 0);
}

function robotSummary(actor) {
  const data = getRobotData(actor);
  const bonus = grantedSlots(actor);
  const used = (data.modifications ?? []).reduce(
    (sum, mod) => sum + Math.max(1, Number(mod.cost) || 1),
    0,
  );
  const generalTotal = Math.max(0, Number(data.baseSlots) || 0) + bonus;
  const commercialSlots = droneCommercialSlots(actor);
  const sourceSlots = sourceCustomizationSlots(actor, parseSlotRules());
  const gradedSlots = commercialSlots ? sourceSlots.slots : {};
  const capacity = customizationCapacity(
    data.modifications,
    generalTotal,
    commercialSlots,
    gradedSlots,
  );
  return {
    data,
    bonus,
    used,
    generalTotal,
    commercialSlots,
    gradedSlots,
    sourceGrade: sourceSlots.grade,
    total:
      generalTotal +
      commercialSlots +
      Object.values(gradedSlots).reduce((sum, value) => sum + value, 0),
    free: capacity.free,
  };
}

function packLabel(key) {
  const pack = PACKS.find((entry) => entry.key === key);
  return pack ? t(pack.label) : key;
}

async function openHome(actor = activeActor()) {
  if (actor?.type === "familiar") return openFamiliarManager(actor);
  if (!supportedSystem())
    return ui.notifications.error(t("SystemMismatch"));
  if (!actor) return ui.notifications.warn(t("ActorMissing"));
  const assignedOwner = game.actors.get(getRobotData(actor).ownerActorId);
  if (
    assignedOwner &&
    assignedOwner.id !== actor.id &&
    getRobotData(assignedOwner).companionActorId === actor.id
  )
    return openHome(assignedOwner);
  const companionCompendiaAvailable = Boolean(dependency()?.active);
  const missingPacks = companionCompendiaAvailable ? missingCompanionPacks() : [];
  const summary = robotSummary(actor);
  const chassisEntry = summary.data.chassisCatalogId
    ? await findChassisEntry(summary.data.chassisCatalogId)
    : null;
  const sizes = chassisEntry ? allowedSizes(chassisEntry) : [];
  const configuration =
    chassisEntry?.id === "imitator-chassis"
      ? `<button type="button" data-configure-imitation>${esc(t("ConfigureImitation"))}</button><p class="hint">${esc(summary.data.imitation?.sourceName ?? t("ImitationNotConfigured"))}</p>`
      : sizes.length > 1
        ? `<label for="sfmtp-chassis-size">${esc(t("ChooseSize"))} <select id="sfmtp-chassis-size" name="sfmtp-chassis-size">${sizes.map((size) => `<option value="${size}" ${(summary.data.chassisSizes?.[chassisEntry.id] ?? "med") === size ? "selected" : ""}>${esc(t(`Size.${size}`))}</option>`).join("")}</select></label>`
        : "";
  const actions = (linkedCompanion(actor)?.items ?? []).filter(
    (item) => item.type === "action" && item.flags?.[FLAG]?.moduleProvided,
  );
  const packButtons = PACKS.map((p) => {
    const available = isCompatibleItemPack(game.packs.get(packId(p.key)));
    return `<button type="button" class="sfmtp-pack" data-pack="${esc(p.key)}" ${available ? "" : "disabled"}><i class="fas fa-folder-open"></i> ${esc(packLabel(p.key))}</button>`;
  }).join("");
  const familiarTools =
    systemId() === "sf2e"
      ? `<button type="button" data-open-familiar>${esc(t("FamiliarTitle"))}</button>`
      : `<button type="button" data-open-catalog="familiar-abilities">${esc(t("FamiliarCatalog"))}</button><button type="button" data-search-familiar>${esc(t("FamiliarSearch"))}</button>`;
  const content = `<div class="sfmtp-home">
    <section class="sfmtp-tool-section" data-sfmtp-section="primary">
      <h3>${esc(t("PrimaryActions"))}</h3>
      <p><strong>${esc(actor.name)}</strong></p>
      ${missingPacks.length ? `<p class="hint">${esc(t("CompendiaPacksMissing"))}</p>` : ""}
      <div class="sfmtp-action-row"><button type="button" data-sync-automation>${esc(t("ApplyAutomation"))}</button><button type="button" data-companion-sources>${esc(t("SourceTitle"))}</button>${familiarTools}${isMechanic(actor) ? `<button type="button" data-open-exocortex>${esc(t("ExoTitle"))}</button>` : ""}</div>
      <p class="hint">${esc(t("AutomationHint"))}</p>
    </section>
    <section class="sfmtp-tool-section" data-sfmtp-section="configuration">
      <h3>${esc(t("RobotTools"))}</h3>
      <p>${esc(t("CurrentChassis"))}: <strong>${esc(summary.data.chassis || "—")}</strong></p>${summary.data.chassisCatalogId ? `<p class="hint">${esc(t("ChassisStats"))}: ${esc(summary.data.chassisStats || chassisStatLineById(summary.data.chassisCatalogId))}</p>` : ""}
      ${configuration}
      <div class="sfmtp-action-row"><button type="button" data-open-catalog="robot-customizations">${esc(t("RobotCatalog"))}</button><button type="button" data-open-catalog="robot-chassis">${esc(t("ChassisCatalog"))}</button></div>
      <div class="sfmtp-action-row">${actions.map((item) => `<button type="button" data-action-chat="${esc(item.id)}">${esc(t("SendToChat"))}: ${esc(item.name)}</button>`).join("")}</div>
      <div class="form-group"><label for="sfmtp-owner">${esc(t("OwnerActor"))}</label><select id="sfmtp-owner" name="sfmtp-owner"><option value="">—</option>${game.actors.contents
        .filter((a) => a.type === "character" && a.id !== actor.id)
        .map(
          (a) =>
            `<option value="${esc(a.id)}" ${summary.data.ownerActorId === a.id ? "selected" : ""}>${esc(a.name)}</option>`,
        )
        .join("")}</select></div>
      <div class="form-group"><label for="sfmtp-companion-actor">${esc(t("CompanionActor"))}</label><select id="sfmtp-companion-actor" name="sfmtp-companion-actor"><option value="">—</option>${game.actors.contents
        .filter((a) => a.type === "character")
        .map(
          (a) =>
            `<option value="${esc(a.id)}" ${summary.data.companionActorId === a.id ? "selected" : ""}>${esc(a.name)}${a.id === actor.id ? ` (${esc(t("CurrentActor"))})` : ""}</option>`,
        )
        .join(
          "",
        )}</select><p class="hint">${esc(t("CompanionActorHint"))}</p></div>
      <p>${esc(t("BaseSlots"))}: <strong>${summary.data.baseSlots}</strong> · ${esc(t("ExtraSlots"))}: <strong>${summary.bonus}</strong> · ${esc(t("UsedSlots"))}: <strong>${summary.used}/${summary.total}</strong></p>
      ${
        summary.commercialSlots
          ? `<p class="hint">${esc(t("ExoDroneSlots"))}</p><p>${esc(t("SourceGrade"))}: ${esc(t(`Grade.${summary.sourceGrade}`))} · ${Object.entries(
              summary.gradedSlots,
            )
              .map(([grade, count]) => `${esc(t(`Grade.${grade}`))}: ${count}`)
              .join(" · ")}</p><p class="hint">${esc(t("SourceGradeHint"))}</p>`
          : ""
      }
      <div class="form-group"><label for="sfmtp-base-slots">${esc(t("BaseSlots"))}</label><input id="sfmtp-base-slots" name="sfmtp-base-slots" type="number" min="0" value="${esc(summary.data.baseSlots)}"></div>
      <div class="form-group"><label for="sfmtp-grade-limit">${esc(t("GradeLimit"))}</label><select id="sfmtp-grade-limit" name="sfmtp-grade-limit">${["commercial", "tactical", "advanced", "superior"].map((g) => `<option value="${g}" ${summary.data.gradeLimit === g ? "selected" : ""}>${esc(t(`Grade.${g}`))}</option>`).join("")}</select></div>
      <div class="sfmtp-mod-list">${summary.data.modifications.map((m, i) => `<div class="sfmtp-mod-row"><span>${esc(m.name)} <small>(${esc(m.grade ? t(`Grade.${m.grade}`) : t("ManualEntry"))}; ${esc(m.cost || 1)} ${esc(t("SlotsUnit"))})</small></span><button type="button" data-remove-mod="${i}">${esc(t("Remove"))}</button></div>`).join("") || `<p>${esc(t("NoEntries"))}</p>`}</div>
      <div class="form-group"><label for="sfmtp-mod-name">${esc(t("ModificationName"))}</label><input id="sfmtp-mod-name" name="sfmtp-mod-name" type="text"></div>
      <div class="form-group"><label for="sfmtp-mod-source">${esc(t("Source"))}</label><input id="sfmtp-mod-source" name="sfmtp-mod-source" type="text"></div>
      <button type="button" data-add-mod><i class="fas fa-plus"></i> ${esc(t("AddModification"))}</button>
    </section>
    <section class="sfmtp-tool-section" data-sfmtp-section="reference">
      <h3>${esc(t("ReferenceAdvanced"))}</h3>
      <details class="sfmtp-disclosure"><summary>${esc(t("Packs"))}</summary><p class="hint">${esc(t("UsesCompendia"))}</p><div class="sfmtp-pack-grid">${packButtons}</div></details>
      <details class="sfmtp-disclosure"><summary>${esc(t("FamiliarAbilitiesChosen"))}</summary><div class="sfmtp-mod-list">${summary.data.familiarAbilities.map((a, i) => `<div class="sfmtp-mod-row"><span>${esc(a.name)} <small>(${esc(t(`Category.${a.category}`) || a.category)})</small></span><button type="button" data-remove-familiar="${i}">${esc(t("Remove"))}</button></div>`).join("") || `<p>${esc(t("NoEntries"))}</p>`}</div></details>
      <details class="sfmtp-disclosure"><summary>${esc(t("SlotConfig"))}</summary><p class="hint">${esc(t("SlotConfigHint"))}</p><p class="hint">${esc(t("ImportWarning"))}</p></details>
    </section>
  </div>`;

  new Dialog(
    {
      title: t("Title"),
      content,
      buttons: { close: { label: t("Close") } },
      render: (html) => {
        html
          .find("[data-companion-sources]")
          .on("click", () => openCompanionSources(actor));
        html.find(".sfmtp-pack").on("click", (event) => {
          const key = event.currentTarget.dataset.pack;
          openPackBrowser(packId(key), actor);
        });
        html
          .find("[data-open-catalog]")
          .on("click", (event) =>
            openCuratedCatalog(actor, event.currentTarget.dataset.openCatalog),
          );
        html
          .find("[data-search-familiar]")
          .on("click", () => searchFamiliarItems(actor, "familiar"));
        html
          .find("[data-open-familiar]")
          .on("click", () => openFamiliarManager(actor));
        html
          .find("[data-configure-imitation]")
          .on("click", () => openImitationConfig(actor));
        html.find("[name='sfmtp-chassis-size']").on("change", async (event) => {
          const data = getRobotData(actor);
          data.chassisSizes ??= {};
          data.chassisSizes[chassisEntry.id] = event.currentTarget.value;
          await actor.setFlag(FLAG, "robot", data);
          await syncAutomation(actor);
        });
        html.on("click", "[data-action-chat]", async (event) => {
          const item = linkedCompanion(actor)?.items.get(
            event.currentTarget.dataset.actionChat,
          );
          if (item) await item.toMessage();
        });
        html.find("[name='sfmtp-owner']").on("change", async (event) => {
          const owner = game.actors.get(String(event.currentTarget.value));
          if (owner) {
            await linkActors(owner, actor);
            await openHome(actor);
            return;
          }
          const current = getRobotData(actor);
          current.ownerActorId = "";
          if (!(await setRobotData(actor, current))) return;
          await syncAutomation(actor);
          openHome(actor);
        });
        html
          .find("[name='sfmtp-companion-actor']")
          .on("change", async (event) => {
            const nextId = String(event.currentTarget.value || "");
            const next = nextId ? game.actors.get(nextId) : null;
            if (nextId && !next)
              return ui.notifications.warn(t("InvalidActorLink"));
            if (!(await linkActors(actor, next))) return;
            openHome(actor);
          });
        html.find("[data-sync-automation]").on("click", async () => {
          const result = await syncAutomation(actor);
          if (result)
            ui.notifications.info(
              `${t("AutomationApplied")}: ${result.applied}; ${t("AutomationSkipped")}: ${result.skipped}`,
            );
          openHome(actor);
        });
        html.find("[name='sfmtp-grade-limit']").on("change", async (event) => {
          const current = getRobotData(actor);
          current.gradeLimit = String(
            event.currentTarget.value || "commercial",
          );
          await actor.setFlag(FLAG, "robot", current);
          await syncAutomation(actor);
          openHome(actor);
        });
        html.on("click", "[data-open-exocortex]", () =>
          openExocortexManager(actor, { openTechPets: openHome }),
        );
        html.on("click", "[data-remove-familiar]", async (event) => {
          const index = Number(event.currentTarget.dataset.removeFamiliar);
          const current = getRobotData(actor);
          current.familiarAbilities.splice(index, 1);
          await actor.setFlag(FLAG, "robot", current);
          await syncAutomation(actor);
          openHome(actor);
        });
        html.find("[data-add-mod]").on("click", async () => {
          const name = String(
            html.find('[name="sfmtp-mod-name"]').val() ?? "",
          ).trim();
          const source = String(
            html.find('[name="sfmtp-mod-source"]').val() ?? "",
          ).trim();
          if (!name) return ui.notifications.warn(t("ModificationName"));
          const current = getRobotData(actor);
          const candidate = { manual: true, cost: 1 };
          const summary = robotSummary(actor);
          if (
            !customizationCapacity(
              [...current.modifications, candidate],
              summary.generalTotal,
              summary.commercialSlots,
              summary.gradedSlots,
            ).accepted.includes(candidate)
          )
            ui.notifications.warn(t("NoSlots"));
          current.modifications.push({
            id: foundry.utils.randomID(),
            name,
            source,
            cost: 1,
            createdAt: Date.now(),
            manual: true,
          });
          await actor.setFlag(FLAG, "robot", current);
          await syncAutomation(actor);
          ui.notifications.info(t("Added"));
          openHome(actor);
        });
        html.find("[name='sfmtp-base-slots']").on("change", async (event) => {
          const value = Math.max(
            0,
            Math.floor(Number(event.currentTarget.value) || 0),
          );
          const current = getRobotData(actor);
          current.baseSlots = value;
          await actor.setFlag(FLAG, "robot", current);
          openHome(actor);
        });
        html.find("[data-remove-mod]").on("click", async (event) => {
          const index = Number(event.currentTarget.dataset.removeMod);
          const current = getRobotData(actor);
          current.modifications.splice(index, 1);
          await actor.setFlag(FLAG, "robot", current);
          await syncAutomation(actor);
          openHome(actor);
        });
      },
    },
    { width: 720, height: "auto", resizable: true },
  ).render(true);
}

async function openImitationConfig(actor) {
  const candidates = [];
  const collections = [
    "sf2e.ancestries",
    `${DEPENDENCY_ID}.sf-AC-Ancestries-and-Class`,
  ];
  for (const collection of collections) {
    const pack = game.packs.get(collection);
    if (!isCompatibleItemPack(pack)) continue;
    try {
      const index = await pack.getIndex({
        fields: ["type", "system.traits.value"],
      });
      for (const entry of index)
        if (entry.type === "ancestry") {
          const traits = entry.system?.traits?.value ?? [];
          if (traits.some((trait) => ["construct", "undead"].includes(trait)))
            continue;
          if (
            collection.startsWith(DEPENDENCY_ID) &&
            !traits.includes("animal")
          )
            continue;
          candidates.push({ pack, entry });
        }
    } catch (error) {
      console.warn(
        `${MODULE_ID} | Не загружен список для имитации: ${collection}`,
        error,
      );
    }
  }
  candidates.sort((a, b) => a.entry.name.localeCompare(b.entry.name));
  const draw = (term) =>
    candidates
      .map((candidate, index) => ({ ...candidate, index }))
      .filter(({ entry }) =>
        entry.name.toLocaleLowerCase().includes(term.toLocaleLowerCase()),
      )
      .map(
        ({ entry, index }) =>
          `<button type="button" data-imitation-index="${index}">${esc(entry.name)}</button>`,
      )
      .join("");
  new Dialog(
    {
      title: t("ConfigureImitation"),
      content: `<div><p>${esc(t("ImitationSourceHint"))}</p><div class="sfmtp-search-row"><label for="sfmtp-imitation-search">${esc(t("Search"))}<input id="sfmtp-imitation-search" type="search" name="imitation-search" placeholder="${esc(t("Search"))}"></label></div><div class="sfmtp-entry-list">${draw("") || esc(t("NoEntries"))}</div></div>`,
      buttons: { close: { label: t("Close") } },
      render: (html) => {
        html
          .find("[name='imitation-search']")
          .on("input", (event) =>
            html
              .find(".sfmtp-entry-list")
              .html(draw(event.currentTarget.value)),
          );
        html.on("click", "[data-imitation-index]", async (event) => {
          const candidate =
            candidates[Number(event.currentTarget.dataset.imitationIndex)];
          if (!candidate) return;
          const document = await candidate.pack.getDocument(
            candidate.entry._id,
          );
          if (!document || !compatibleSourceDocument(document))
            return ui.notifications.warn(t("IncompatibleSource"));
          const profile = imitationOptions(document.toObject());
          if (!profile) return ui.notifications.warn(t("ImitationUnsupported"));
          new Dialog(
            {
              title: `${t("ConfigureImitation")} — ${document.name}`,
              content: `<div><p>${esc(t("ImitationConfirmHint"))}</p><p>${esc(t("ChooseSize"))}: ${esc(t(`Size.${profile.size}`))}</p><p>${esc(t("StatSpeed"))}: ${esc(
                Object.entries(profile.speeds)
                  .map(([kind, value]) => `${kind}: ${value} ft`)
                  .join(", "),
              )}</p><label>${esc(t("ImitatedAttack"))}<select name="imitation-attack">${profile.attacks.map((attack, index) => `<option value="${index}">${esc(game.i18n.localize(attack.name))} · 1d4 ${esc(attack.damageType)}</option>`).join("")}</select></label></div>`,
              buttons: {
                save: {
                  label: t("Save"),
                  callback: async (form) => {
                    const attack =
                      profile.attacks[
                        Number(form.find("[name='imitation-attack']").val())
                      ];
                    if (!attack) return;
                    const data = getRobotData(actor);
                    data.imitation = {
                      sourceUuid: document.uuid,
                      sourceName: document.name,
                      sourceSlug: slugOf(document),
                      size: profile.size,
                      speeds: profile.speeds,
                      attack,
                    };
                    await actor.setFlag(FLAG, "robot", data);
                    await syncAutomation(actor);
                    await openHome(actor);
                  },
                },
                close: { label: t("Close") },
              },
            },
            { width: 580 },
          ).render(true);
        });
      },
    },
    { width: 620, height: 600 },
  ).render(true);
}

const CATALOG_CACHE = new Map();
const GRADE_ORDER = { commercial: 0, tactical: 1, advanced: 2, superior: 3 };
async function loadCatalog(filename) {
  if (CATALOG_CACHE.has(filename))
    return localizeCatalog(CATALOG_CACHE.get(filename), filename.replace(/\.json$/, ""));
  const modulePath =
    game.modules.get(MODULE_ID)?.path ?? `modules/${MODULE_ID}`;
  const response = await fetch(`${modulePath}/data/${filename}`);
  if (!response.ok)
    throw new Error(`Could not load ${filename} (${response.status})`);
  const data = await response.json();
  CATALOG_CACHE.set(filename, data);
  return localizeCatalog(data, filename.replace(/\.json$/, ""));
}
function formatAbilityModifiers(abilities = {}) {
  return Object.entries(abilities)
    .map(([ability, modifier]) => `${displayTerm(ability.toUpperCase())} ${Number(modifier) >= 0 ? "+" : ""}${modifier}`)
    .join(", ");
}
function chassisStatLine(entry) {
  if (!entry) return "";
  const attacks = (entry.attacks ?? []).map((attack) => {
    const name = entry.display?.attackNames?.[attack.name] ?? attack.name;
    const damage = entry.display?.attackDamage?.[attack.name] ?? attack.damage.replace(/\b(slashing|bludgeoning|piercing|electricity)\b/g, displayTerm);
    const range = attack.range?.replace("feet", displayTerm("feet"));
    return `${name} ${damage}${range ? ` (${range})` : ""}`;
  }).join("; ");
  const speeds = Object.entries(entry.speeds ?? {})
    .map(([kind, speed]) => `${displayTerm(kind)} ${speed} ${displayTerm("ft")}`)
    .join(", ") || displayTerm("variable");
  const labels = {
    size: t("StatSize"), hp: t("StatHP"), speed: t("StatSpeed"),
    skills: t("StatSkills"), senses: t("StatSenses"), advanced: t("StatAdvanced"),
  };
  const skills = (entry.skills ?? []).map(displayTerm).join(", ");
  const senses = (entry.senses ?? []).map(displayTerm).join(", ");
  return `${labels.size}: ${displayField(entry, "size")}; ${labels.hp}: ${entry.hp}; ${formatAbilityModifiers(entry.abilities)}; ${labels.speed}: ${speeds}; ${attacks}; ${labels.skills}: ${skills}; ${labels.senses}: ${senses}; ${labels.advanced}: ${displayField(entry, "advancedManeuver") ?? "—"}`;
}
async function findChassisEntry(...values) {
  try {
    const catalog = await loadCatalog("robot-chassis.json");
    const wanted = new Set(values.map(normalizedSlug).filter(Boolean));
    return (
      catalog.entries.find(
        (entry) =>
          wanted.has(normalizedSlug(entry.id)) ||
          wanted.has(normalizedSlug(entry.name)),
      ) ?? null
    );
  } catch (error) {
    console.warn(`${MODULE_ID} | Не удалось загрузить каталог шасси`, error);
    return null;
  }
}
function chassisStatLineById(id) {
  const entry = CATALOG_CACHE.get("robot-chassis.json")?.entries?.find(
    (item) => item.id === id,
  );
  return entry ? chassisStatLine(entry) : id;
}

async function openCuratedCatalog(actor, catalogType, query = "") {
  if (catalogType === "familiar-abilities") return openFamiliarManager(actor);
  if (!actor) return ui.notifications.warn(t("ActorMissing"));
  const config = {
    "robot-customizations": {
      file: "robot-customizations.json",
      title: t("RobotCatalog"),
      type: "robot",
    },
    "robot-chassis": {
      file: "robot-chassis.json",
      title: t("ChassisCatalog"),
      type: "chassis",
    },
  }[catalogType];
  if (!config) return;
  let catalog;
  try {
    catalog = await loadCatalog(config.file);
  } catch (error) {
    console.error(`${MODULE_ID} | Не удалось загрузить каталог`, error);
    ui.notifications.error(t("NoEntries"));
    return;
  }
  const draw = (term) => {
    const needle = String(term ?? "")
      .toLocaleLowerCase()
      .trim();
    let entries = catalog.entries.map((entry) => ({ ...entry, ...entry.display })).filter((entry) =>
      `${entry.name} ${entry.grade ? t(`Grade.${entry.grade}`) : ""} ${entry.category ? t(`Category.${entry.category}`) : ""}`
        .toLocaleLowerCase()
        .includes(needle),
    );
    if (config.type === "robot") {
      const limit = GRADE_ORDER[getRobotData(actor).gradeLimit] ?? 0;
      entries = entries.filter(
        (entry) => (GRADE_ORDER[entry.grade] ?? 0) <= limit,
      );
    }
    const visible = entries.slice(0, 100);
    const rows = visible
      .map((entry) => {
        const isChassis = config.type === "chassis";
        const meta = isChassis
          ? []
          : [
              entry.grade ? esc(t(`Grade.${entry.grade}`)) : esc(t(`Category.${entry.category}`) || entry.category || ""),
              ...(entry.repeatable ? [esc(t("Repeatable"))] : []),
            ];
        const controls = `<button type="button" data-source-index="${esc(entry.id)}">${esc(t("SourcePage"))}</button>${isChassis ? "" : `<button type="button" data-select-index="${esc(entry.id)}">${esc(t("AddSelection"))}</button>`}`;
        const statLine = isChassis
          ? `<p class="sfmtp-rules-text">${esc(chassisStatLine(entry))}</p>`
          : "";
        const extra = isChassis
          ? `${entry.special ? `<p class="sfmtp-rules-text">${esc(entry.special)}</p>` : ""}<p class="sfmtp-rules-text"><strong>${esc(t("Support"))}:</strong> ${esc(entry.supportBenefit ?? "")}</p><p class="sfmtp-rules-text"><strong>${esc(entry.advancedManeuver ?? "")}:</strong> ${esc(entry.advancedManeuverDescription ?? "")}</p><p>${esc(entry.rulesNote ?? "")}</p>`
          : "";
        const desc = entry.description
          ? `<p class="sfmtp-rules-text">${esc(entry.description)}</p>`
          : "";
        return abilityRow({
          rowId: entry.id,
          name: entry.name,
          meta,
          controls,
          body: statLine + desc + extra,
          enrich: true,
        });
      })
      .join("");
    return rows || `<p>${esc(t("NoEntries"))}</p>`;
  };
  const content = `<div class="sfmtp-catalog">${config.type === "chassis" ? `<p>${esc(t("ChassisDragHint"))}</p><button type="button" data-open-chassis-pack>${esc(t("ChassisCatalog"))}</button>` : ""}<div class="sfmtp-search-row"><label for="sfmtp-catalog-query">${esc(t("Search"))}<input id="sfmtp-catalog-query" type="search" name="sfmtp-catalog-query" placeholder="${esc(t("Search"))}" value="${esc(query)}"></label></div><div class="sfmtp-catalog-list">${draw(query)}</div>${catalog.note ? `<details class="sfmtp-disclosure"><summary>${esc(t("RulesReference"))}</summary><p class="hint">${esc(catalog.note)}</p></details>` : ""}</div>`;
  new Dialog(
    {
      title: config.title,
      content,
      buttons: {
        back: { label: t("Back"), callback: () => openHome(actor) },
        close: { label: t("Close") },
      },
      render: (html) => {
        const root = html.nodes[0];
        bindAbilityRows(root);
        void enrichRowBodies(root);
        const redraw = () => {
          html
            .find(".sfmtp-catalog-list")
            .html(
              draw(
                String(html.find('[name="sfmtp-catalog-query"]').val() ?? ""),
              ),
            );
          void enrichRowBodies(root);
        };
        html.find('[name="sfmtp-catalog-query"]').on("input", redraw);
        html.on("click", "[data-open-chassis-pack]", () =>
          game.packs.get(ownPackId("robot-chassis"))?.render(true),
        );
        html.on("click", "[data-source-index]", (event) => {
          const id = event.currentTarget.dataset.sourceIndex;
          const entry = catalog.entries.find((item) => item.id === id);
          if (entry)
            void openCatalogSource(catalogType, entry).catch((error) =>
              ui.notifications.error(error.message),
            );
        });
        html.on("click", "[data-select-index]", async (event) => {
          const id = event.currentTarget.dataset.selectIndex;
          const entry = catalog.entries.find((item) => item.id === id);
          if (!entry) return;
          const data = getRobotData(actor);
          if (config.type === "robot") {
            const summary = robotSummary(actor);
            const candidate = { ...entry, catalogId: entry.id };
            if (
              !customizationCapacity(
                [...data.modifications, candidate],
                summary.generalTotal,
                summary.commercialSlots,
                summary.gradedSlots,
              ).accepted.includes(candidate)
            )
              ui.notifications.warn(t("NoSlots"));
            if (
              !entry.repeatable &&
              data.modifications.some((mod) => mod.catalogId === entry.id)
            )
              ui.notifications.warn(t("CustomizationAlreadySelected"));
            data.modifications.push({
              id: foundry.utils.randomID(),
              name: entry.name,
              grade: entry.grade,
              cost: Math.max(1, Number(entry.cost) || 1),
              catalogId: entry.id,
            });
            await actor.setFlag(FLAG, "robot", data);
            await syncAutomation(actor);
            ui.notifications.info(t("CustomizationAdded"));
          }
          openHome(actor);
        });
      },
    },
    { width: 760, height: 700, resizable: true },
  ).render(true);
}

/**
 * Шасси, кастомизации и действия поставляются собственными SF2e-паками.
 * Неизвестные записи требуют совместимого источника; эффекты не выдумываются.
 */
const AUTOMATION_FLAG = "automationSource";
const AUTOMATION_PREFIX = "sfmtp-generated:";
async function findSourceItem({
  catalogId = "",
  name = "",
  aliases = [],
  expectedType = "",
} = {}) {
  const wanted = new Set(
    [catalogId, name, ...aliases].map(normalizedSlug).filter(Boolean),
  );
  const packs = [...game.packs].filter(isCompatibleItemPack);
  packs.sort((a, b) => {
    const rank = (pack) => {
      const id = String(pack.collection ?? "");
      if (/\.sf-AC-/i.test(id) || /sf2e|starfinder/i.test(id)) return 0;
      if (/pf2e-animal-companions/i.test(id)) return 1;
      return 2;
    };
    return (
      rank(a) - rank(b) ||
      String(a.collection).localeCompare(String(b.collection))
    );
  });
  const indexed = [];
  for (const pack of packs) {
    let index;
    try {
      index = await pack.getIndex({
        fields: ["type", "system.slug", "system.identifier"],
      });
    } catch {
      continue;
    }
    indexed.push({ pack, index });
  }
  // Имя используется только после поиска точного slug во всех разрешённых паках.
  for (const bySlug of [true, false])
    for (const { pack, index } of indexed) {
      const matches = index.filter((entry) => {
        if (expectedType && !expectedType.split("|").includes(entry.type))
          return false;
        const slug = normalizedSlug(
          entry.system?.slug ?? entry.system?.identifier ?? "",
        );
        return bySlug
          ? wanted.has(slug)
          : wanted.has(normalizedSlug(entry.name));
      });
      const exact = matches.length === 1 ? matches[0] : null;
      if (!exact) continue;
      try {
        const document = await pack.getDocument(exact._id);
        if (document && compatibleSourceDocument(document))
          return { document, pack: pack.collection };
      } catch (error) {
        console.debug(
          `${MODULE_ID} | Could not load ${pack.collection}.${exact._id}`,
          error,
        );
      }
    }
  return null;
}
function sourceForSelection(selection, kind) {
  const catalogId = selection.catalogId ?? normalizedSlug(selection.name);
  return {
    key: `${kind}:${selection.id ?? catalogId}`,
    catalogId,
    name: selection.name,
    aliases: selection.aliases ?? [],
    expectedType: selection.expectedType ?? "feat|action|effect",
    kind,
  };
}

function compatibleSourceDocument(document) {
  const system = systemId();
  if (document._stats?.systemId && document._stats.systemId !== system)
    return false;
  const other = system === "sf2e" ? "pf2e" : "sf2e";
  return (document.system?.rules ?? []).every((rule) => {
    if (JSON.stringify(rule).includes(`Compendium.${other}.`)) return false;
    const registered = game.pf2e?.RuleElements?.all;
    return !registered || Boolean(registered[rule.key]);
  });
}

/**
 * Резервная генерация из каталога при недоступном собственном паке.
 * Это не режим работы без обязательной зависимости Companion Compendia.
 */
function buildModuleChassisSource(entry) {
  return createChassisSource(entry, systemId());
}

async function moduleChassisSource(selection) {
  const entry = await findChassisEntry(
    selection.catalogId,
    selection.name,
    ...(selection.aliases ?? []),
  );
  if (!entry) return null;
  // Не создаём частично работающее шасси без базового класса компаньона.
  const [classCollection, classId] = companionClassUuid().replace(
    "Compendium.",
    "",
  ).split(".Item.");
  try {
    const companionClass = await game.packs
      .get(classCollection)
      ?.getDocument(classId);
    if (
      companionClass?.type !== "class" ||
      !compatibleSourceDocument(companionClass)
    ) {
      ui.notifications.warn(t("CompanionClassMissing"));
      return null;
    }
  } catch {
    ui.notifications.warn(t("CompanionClassMissing"));
    return null;
  }

  // Основной источник — встроенный модульный Compendium Pack, как в Companion Compendia.
  // Локальная генерация оставлена как безопасный fallback на случай миграции/повреждения pack.
  const packId = ownPackId("robot-chassis");
  const pack =
    game.packs?.get?.(packId) ??
    [...game.packs].find(
      (candidate) =>
        candidate.metadata?.packageName === MODULE_ID &&
        candidate.metadata?.name === ownPackName("robot-chassis"),
    );
  if (pack) {
    try {
      const index = await pack.getIndex({ fields: ["type", "system.slug"] });
      const match = index.find(
        (document) =>
          document.type === "ancestry" &&
          normalizedSlug(document.system?.slug ?? document.name) ===
            normalizedSlug(entry.id),
      );
      if (match) {
        const document = await pack.getDocument(match._id);
        if (document) {
          const source = document.toObject();
          delete source._id;
          delete source.folder;
          delete source.sort;
          return { source, uuid: document.uuid, pack: pack.collection, entry };
        }
      }
      console.warn(
        `${MODULE_ID} | Built-in chassis pack is available but contains no item for ${entry.id}; using embedded module data.`,
      );
    } catch (error) {
      console.warn(
        `${MODULE_ID} | Could not read built-in chassis pack; using embedded module data.`,
        error,
      );
    }
  }
  const localSource = await loadOwnItemSource("robot-chassis", entry.id);
  return {
    source: localSource ?? buildModuleChassisSource(entry),
    uuid: localSource ? `Compendium.${packId}.Item.${localSource._id}` : "",
    pack: packId,
    entry,
  };
}

/**
 * Возвращает нативный Action из собственного пакета Advanced Maneuvers.
 * Резервный источник сохраняет работу автоматизации, если пак пока не читается.
 */
async function moduleManeuverSource(selection) {
  const entry = await findChassisEntry(selection.chassisCatalogId ?? "");
  if (!entry?.advancedManeuverId) return null;
  const packId = ownPackId("robot-advanced-maneuvers");
  const pack =
    game.packs?.get?.(packId) ??
    [...game.packs].find(
      (candidate) =>
        candidate.metadata?.packageName === MODULE_ID &&
        candidate.metadata?.name === ownPackName("robot-advanced-maneuvers"),
    );
  if (pack) {
    try {
      const index = await pack.getIndex({ fields: ["type", "system.slug"] });
      const match = index.find(
        (document) =>
          document.type === "action" &&
          normalizedSlug(document.system?.slug ?? document.name) ===
            normalizedSlug(entry.advancedManeuverId),
      );
      if (match) {
        const document = await pack.getDocument(match._id);
        if (document) {
          const source = document.toObject();
          delete source._id;
          delete source.folder;
          delete source.sort;
          return { source, uuid: document.uuid, pack: pack.collection, entry };
        }
      }
      console.warn(
        `${MODULE_ID} | Built-in maneuver pack lacks ${entry.advancedManeuverId}; using embedded module data.`,
      );
    } catch (error) {
      console.warn(
        `${MODULE_ID} | Could not read built-in maneuver pack; using embedded module data.`,
        error,
      );
    }
  }
  const localSource = await loadOwnItemSource(
    "robot-advanced-maneuvers",
    entry.advancedManeuverId,
  );
  return {
    source: localSource ?? createManeuverSource(entry, systemId()),
    uuid: localSource ? `Compendium.${packId}.Item.${localSource._id}` : "",
    pack: packId,
    entry,
  };
}

// Снимок сравнивает исходные поля предмета, а не подготовленные данные SF2e.
// Системные ссылки GrantItem и служебные флаги не считаются ручным изменением.
function itemFingerprint(source) {
  const system = foundry.utils.deepClone(source.system ?? {});
  delete system._migration;
  const value = {
    name: source.name,
    type: source.type,
    img: source.img,
    system,
    effects: source.effects ?? [],
    choices: source.flags?.[systemId()]?.rulesSelections ?? {},
  };
  const stable = (entry) =>
    Array.isArray(entry)
      ? entry.map(stable)
      : entry && typeof entry === "object"
        ? Object.fromEntries(
            Object.keys(entry)
              .sort()
              .map((key) => [key, stable(entry[key])]),
          )
        : entry;
  return JSON.stringify(stable(value));
}

function managedItemState(item) {
  const fingerprint = item.getFlag?.(FLAG, AUTOMATION_FLAG)?.fingerprint;
  // У старых предметов снимка нет: без доказательства не перезаписываем старый предмет.
  if (!fingerprint) return "modified";
  const source = item.toObject();
  if (fingerprint === itemFingerprint(source)) return "exact";
  return choiceVariants(source).some(
    (variant) => itemFingerprint(variant) === fingerprint,
  )
    ? "choices"
    : "modified";
}

function canReplaceManagedItem(item) {
  return managedItemState(item) !== "modified";
}

async function stampManagedItems(items = []) {
  for (const item of items) {
    const metadata = item.getFlag?.(FLAG, AUTOMATION_FLAG);
    if (!metadata) continue;
    await item.setFlag(FLAG, AUTOMATION_FLAG, {
      ...metadata,
      fingerprint: itemFingerprint(item.toObject()),
    });
  }
}

async function moduleSupportSource(selection) {
  const entry = await findChassisEntry(selection.chassisCatalogId);
  if (!entry) return null;
  const collection = ownPackId("robot-support");
  const pack = game.packs.get(collection);
  try {
    const index = await pack?.getIndex({ fields: ["type", "system.slug"] });
    const match = index?.find(
      (item) =>
        item.type === "action" && item.system?.slug === selection.catalogId,
    );
    if (match) {
      const document = await pack.getDocument(match._id);
      if (document)
        return { document, uuid: document.uuid, pack: collection, entry };
    }
  } catch (error) {
    console.warn(
      `${MODULE_ID} | Не удалось загрузить действие поддержки`,
      error,
    );
  }
  const source = await loadOwnItemSource("robot-support", selection.catalogId);
  return source
    ? {
        source,
        uuid: `Compendium.${collection}.Item.${source._id}`,
        pack: collection,
        entry,
      }
    : null;
}

// Известные кастомизации разрешаются только по собственному точному каталогу.
// В частности, Climber/Flier нельзя случайно взять из пакета фамильяров.
async function moduleCustomizationSource(selection) {
  const catalog = await loadCatalog("robot-customizations.json");
  const entry = catalog.entries.find(
    (entry) => entry.id === selection.catalogId,
  );
  if (!entry) return findSourceItem(selection);
  const packId = ownPackId("robot-customizations");
  const pack = game.packs.get(packId);
  if (pack) {
    try {
      const document = await pack.getDocument(entry.itemId);
      if (
        document?.type === "feat" &&
        document.system?.slug === entry.id &&
        document.flags?.[MODULE_ID]?.robotCustomization &&
        compatibleSourceDocument(document)
      )
        return { document, pack: packId, uuid: document.uuid, entry };
    } catch (error) {
      console.debug(
        `${MODULE_ID} | Не удалось прочитать кастомизацию, используется локальный источник`,
        error,
      );
    }
  }
  const local = await loadOwnItemSource("robot-customizations", entry.id);
  const source =
    local?.type === "feat" &&
    local.system?.slug === entry.id &&
    local.flags?.[MODULE_ID]?.robotCustomization
      ? local
      : buildCustomizationSource(entry, systemId());
  if (!compatibleSourceDocument(source)) return null;
  return {
    source,
    pack: packId,
    uuid: `Compendium.${packId}.Item.${entry.itemId}`,
    entry,
  };
}

async function loadOwnItemSource(pack, slug) {
  pack = ownPackName(pack);
  try {
    const response = await fetch(
      `${game.modules.get(MODULE_ID)?.path ?? `modules/${MODULE_ID}`}/packs/src/${pack}/${slug}.json`,
    );
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

function generatedItemsForController(
  actor,
  controllerActorId,
  { allowLegacy = false } = {},
) {
  return actor.items.filter((item) => {
    const metadata = item.getFlag?.(FLAG, AUTOMATION_FLAG);
    if (!String(metadata?.key ?? "").startsWith(AUTOMATION_PREFIX))
      return false;
    // В старых записях не было controllerActorId. Старые копии распознаются только при
    // подтверждённом lastAutomationSync; отсутствие снимка запрещает удаление.
    return metadata.controllerActorId
      ? metadata.controllerActorId === controllerActorId
      : allowLegacy;
  });
}
async function cleanupPreviousCompanion(ownerActor, nextCompanionId) {
  const last = ownerActor.getFlag(FLAG, "lastAutomationSync");
  const previousId = last?.companionActorId;
  if (!previousId || previousId === nextCompanionId) return;
  const previous = game.actors.get(previousId);
  if (!previous) return;
  const oldItems = generatedItemsForController(previous, ownerActor.id, {
    allowLegacy: last?.companionActorId === previous.id,
  });
  const safeItems = oldItems.filter(canReplaceManagedItem);
  if (safeItems.length)
    await previous.deleteEmbeddedDocuments(
      "Item",
      safeItems.map((item) => item.id),
    );
  if (safeItems.length !== oldItems.length)
    ui.notifications.warn(t("ProtectedItems"));
}

const SYNC_TASKS = new Map();
function syncAutomation(ownerActor) {
  const key = linkedCompanion(ownerActor)?.id ?? ownerActor.id;
  const previous = SYNC_TASKS.get(key) ?? Promise.resolve();
  const task = previous
    .catch(() => {})
    .then(() => syncAutomationNow(ownerActor));
  SYNC_TASKS.set(key, task);
  void task
    .finally(() => {
      if (SYNC_TASKS.get(key) === task) SYNC_TASKS.delete(key);
    })
    .catch(() => {});
  return task;
}
async function syncAutomationNow(ownerActor) {
  if (!supportedSystem() || !dependency()?.active) {
    ui.notifications.error(t("DependencyMissing"));
    return { applied: 0, skipped: 0, reason: "dependency-unavailable" };
  }
  const data = getRobotData(ownerActor);
  const companion = linkedCompanion(ownerActor);
  if (
    companion &&
    companion.id !== ownerActor.id &&
    companion.type === "character" &&
    !validLink(ownerActor, companion)
  ) {
    ui.notifications.warn(t("InvalidActorLink"));
    await ownerActor.setFlag(FLAG, "lastAutomationSync", {
      companionActorId: companion.id,
      applied: 0,
      skipped: 1,
      reason: "invalid-owner-link",
      timestamp: Date.now(),
    });
    return { applied: 0, skipped: 1, reason: "invalid-owner-link" };
  }
  if (data.companionActorId && !companion) {
    await cleanupPreviousCompanion(ownerActor, "");
    await ownerActor.setFlag(FLAG, "lastAutomationSync", {
      companionActorId: "",
      applied: 0,
      skipped:
        (data.modifications?.length ?? 0) +
        (data.familiarAbilities?.length ?? 0),
      timestamp: Date.now(),
    });
    ui.notifications.warn(t("CompanionLinkInvalid"));
    return {
      applied: 0,
      skipped:
        (data.modifications?.length ?? 0) +
        (data.familiarAbilities?.length ?? 0),
      reason: "invalid-companion-link",
    };
  }
  if (!companion) {
    await cleanupPreviousCompanion(ownerActor, "");
    const skipped =
      (data.modifications ?? []).filter(
        (entry) => entry.catalogId && !entry.manual,
      ).length + (data.familiarAbilities ?? []).length;
    await ownerActor.setFlag(FLAG, "lastAutomationSync", {
      companionActorId: "",
      applied: 0,
      skipped,
      timestamp: Date.now(),
    });
    console.info(
      `${MODULE_ID} | No linked companion actor; selections remain recorded on controller.`,
    );
    return { applied: 0, skipped, reason: "no-companion" };
  }
  if (companion.type !== "character") {
    await cleanupPreviousCompanion(ownerActor, "");
    await ownerActor.setFlag(FLAG, "lastAutomationSync", {
      companionActorId: "",
      applied: 0,
      skipped:
        (data.modifications?.length ?? 0) +
        (data.familiarAbilities?.length ?? 0),
      timestamp: Date.now(),
    });
    ui.notifications.warn(t("CompanionActorInvalid"));
    return {
      applied: 0,
      skipped:
        (data.modifications?.length ?? 0) +
        (data.familiarAbilities?.length ?? 0),
      reason: "invalid-companion",
    };
  }

  await cleanupPreviousCompanion(ownerActor, companion.id);
  const slotSummary = robotSummary(ownerActor);
  const capacity = customizationCapacity(
    data.modifications,
    slotSummary.generalTotal,
    slotSummary.commercialSlots,
    slotSummary.gradedSlots,
  );
  const overSlotCount = capacity.rejected.length;
  const rejectedCatalogEntries = new Set(
    capacity.rejected.filter((entry) => !entry.manual && entry.catalogId),
  );
  const customizationCatalog = (await loadCatalog("robot-customizations.json")).entries;
  const unmet = unmetCustomizationRequirements(
    data.modifications,
    customizationCatalog,
  );
  if (unmet.length)
    ui.notifications.warn(requirementMessage(unmet, customizationCatalog));
  const wanted = [];
  let chassisSelection = null;
  if (data.chassisCatalogId || data.chassis) {
    const chassis = await findChassisEntry(data.chassisCatalogId, data.chassis);
    if (chassis) {
      chassisSelection = {
        ...sourceForSelection(chassis, "robot-chassis"),
        expectedType: "ancestry",
      };
      wanted.push(chassisSelection);
      wanted.push({
        key: `robot-support:${chassis.id}`,
        catalogId: `${chassis.id}-support`,
        name: `${chassis.name}: Support`,
        expectedType: "action",
        kind: "robot-support",
        chassisCatalogId: chassis.id,
      });
      if (
        chassis.advancedManeuverId &&
        chassis.advancedManeuver &&
        ["advanced", "superior"].includes(data.gradeLimit)
      ) {
        wanted.push({
          key: `robot-maneuver:${chassis.advancedManeuverId}`,
          catalogId: chassis.advancedManeuverId,
          name: chassis.advancedManeuver,
          expectedType: "action",
          kind: "robot-maneuver",
          chassisCatalogId: chassis.id,
        });
      }
    }
  }
  let manualCount = 0;
  for (const entry of data.modifications ?? []) {
    // Ручная запись — учёт, а не доказательство наличия действующего Rule Element.
    if (entry.manual || !entry.catalogId) {
      manualCount++;
      continue;
    }
    if (rejectedCatalogEntries.has(entry)) continue;
    wanted.push(sourceForSelection(entry, "robot-customization"));
  }
  for (const entry of data.familiarAbilities ?? []) {
    if (!entry.catalogId) {
      manualCount++;
      continue;
    }
    wanted.push(sourceForSelection(entry, "familiar-ability"));
  }

  const lastSync = ownerActor.getFlag(FLAG, "lastAutomationSync");
  const existing = generatedItemsForController(companion, ownerActor.id, {
    allowLegacy: lastSync?.companionActorId === companion.id,
  });
  const wantedSignatures = new Set(
    wanted.map((item) => `${item.kind}:${normalizedSlug(item.catalogId)}`),
  );
  for (const entry of rejectedCatalogEntries)
    wantedSignatures.add(`robot-customization:${normalizedSlug(entry.catalogId)}`);
  const resolvedSignatures = new Set();
  const unresolvedKinds = new Set();
  let applied = 0;
  let skipped = manualCount + rejectedCatalogEntries.size;
  const toCreate = [];
  const toUpdate = [];
  const updatedIds = new Set();
  let chassisBlocked = false;
  const manualCustomizations = [];
  const claimedNativeCustomizations = new Set();
  const pendingCustomizationMigrations = new Map();
  for (const selection of wanted) {
    const found =
      selection.kind === "robot-chassis"
        ? await moduleChassisSource(selection)
        : selection.kind === "robot-maneuver"
          ? await moduleManeuverSource(selection)
          : selection.kind === "robot-support"
            ? await moduleSupportSource(selection)
            : selection.kind === "familiar-ability"
              ? // Старый профиль сохраняем, но знакомые familiar Rules не применяем к character-роботу.
                // Неразрешённый вид защищает уже существовавшие предметы от очистки.
                null
              : selection.kind === "robot-customization"
                ? await moduleCustomizationSource(selection)
                : await findSourceItem(selection);

    if (!found) {
      if (selection.kind === "robot-chassis") chassisBlocked = true;
      unresolvedKinds.add(selection.kind);
      skipped++;
      console.warn(
        `${MODULE_ID} | Could not resolve module/source item for ${selection.kind}: ${selection.name}. No guessed effect was applied.`,
      );
      continue;
    }
    if (found.entry) {
      const category = selection.kind === "robot-customization" ? "robot-customizations"
        : selection.kind === "robot-maneuver" ? "robot-advanced-maneuvers" : selection.kind;
      found.source = localizeItemSource(found.source ?? found.document.toObject(), category, found.entry);
    }
    if (
      selection.kind === "robot-customization" &&
      found.entry?.automation === "manual"
    )
      manualCustomizations.push(selection.name);
    if (
      chassisBlocked &&
      ["robot-maneuver", "robot-support"].includes(selection.kind)
    ) {
      unresolvedKinds.add(selection.kind);
      skipped++;
      continue;
    }
    if (["robot-maneuver", "robot-support"].includes(selection.kind)) {
      const sameNativeManeuver = companion.items.find((item) => {
        if (
          item.type !== "action" ||
          String(item.getFlag?.(FLAG, AUTOMATION_FLAG)?.key ?? "").startsWith(
            AUTOMATION_PREFIX,
          )
        )
          return false;
        return (
          normalizedSlug(slugOf(item)) ===
            normalizedSlug(selection.catalogId) ||
          normalizedSlug(item.name) === normalizedSlug(selection.name)
        );
      });
      if (sameNativeManeuver) {
        // Ручная копия действия сохраняется; собственный дубликат можно убрать.
        resolvedSignatures.add(
          `${selection.kind}:${normalizedSlug(selection.catalogId)}`,
        );
        continue;
      }
    }

    if (selection.kind === "robot-chassis") {
      const choices = found.entry && allowedSizes(found.entry);
      const currentChassis = existing.find(
        (item) =>
          item.type === "ancestry" &&
          item.getFlag?.(FLAG, AUTOMATION_FLAG)?.catalogId ===
            selection.catalogId,
      );
      const nativeChoice =
        currentChassis?.toObject().system?.rules?.find(
          (rule) => rule.key === "ChoiceSet" && rule.flag === "chassisSize",
        )?.selection ??
        currentChassis?.flags?.[systemId()]?.rulesSelections?.chassisSize;
      const choiceData = foundry.utils.deepClone(data);
      const nativeChanged =
        currentChassis && managedItemState(currentChassis) === "choices";
      if (
        (!choiceData.chassisSizes?.[selection.catalogId] || nativeChanged) &&
        choices?.includes(nativeChoice)
      ) {
        choiceData.chassisSizes ??= {};
        choiceData.chassisSizes[selection.catalogId] = nativeChoice;
        // Выбор на самом Item новее профиля: сохраняем его, иначе следующая синхронизация вернёт прежний.
        if (data.chassisSizes?.[selection.catalogId] !== nativeChoice)
          await ownerActor.update({
            [`flags.${FLAG}.robot.chassisSizes.${selection.catalogId}`]:
              nativeChoice,
          });
      }
      found.source = applyChassisChoices(
        found.source ?? found.document.toObject(),
        found.entry,
        choiceData,
      );
      const generatedChassis = existing.find(
        (item) =>
          item.type === "ancestry" &&
          item.getFlag?.(FLAG, AUTOMATION_FLAG)?.kind === "robot-chassis",
      );
      const nativeAncestries = companion.items.filter(
        (item) =>
          item.type === "ancestry" &&
          !existing.some((managed) => managed.id === item.id),
      );
      const sameNative = nativeAncestries.find((item) => {
        const sourceId = String(
          item.flags?.core?.sourceId ??
            item._source?.flags?.core?.sourceId ??
            "",
        );
        return (
          sourceId === found.uuid ||
          normalizedSlug(slugOf(item)) ===
            normalizedSlug(selection.catalogId) ||
          normalizedSlug(item.name) === normalizedSlug(selection.name)
        );
      });
      if (sameNative) {
        // Совпадение имени или slug не доказывает применение правил своего шасси.
        skipped++;
        chassisBlocked = true;
        unresolvedKinds.add("robot-chassis");
        console.warn(
          `${MODULE_ID} | A native ancestry matches ${selection.name}, but it is not module-generated; refusing to claim the module chassis was applied.`,
        );
        continue;
      }
      if (nativeAncestries.length) {
        skipped++;
        chassisBlocked = true;
        unresolvedKinds.add("robot-chassis");
        ui.notifications.warn(t("ExistingAncestryMustBeRemoved"));
        console.warn(
          `${MODULE_ID} | A native ancestry already exists on ${companion.name}; refusing to add a second chassis ancestry.`,
        );
        continue;
      }
      if (generatedChassis) {
        if (!canReplaceManagedItem(generatedChassis)) {
          updatedIds.add(generatedChassis.id);
          chassisBlocked = true;
          skipped++;
          ui.notifications.warn(t("ProtectedItems"));
          continue;
        }
        const replacement = found.source
          ? found.source
          : found.document.toObject();
        replacement._id = generatedChassis.id;
        replacement.flags ??= {};
        replacement.flags[FLAG] ??= {};
        replacement.flags[FLAG][AUTOMATION_FLAG] = {
          key: `${AUTOMATION_PREFIX}${selection.key}`,
          kind: selection.kind,
          catalogId: selection.catalogId,
          sourceUuid: found.uuid ?? found.document?.uuid ?? "",
          sourcePack: found.pack ?? "",
          controllerActorId: ownerActor.id,
        };
        replacement.flags.core ??= {};
        replacement.flags.core.sourceId =
          found.uuid ?? found.document?.uuid ?? "";
        replacement.flags[FLAG][AUTOMATION_FLAG].fingerprint =
          itemFingerprint(replacement);
        if (
          itemFingerprint(generatedChassis.toObject()) !==
          itemFingerprint(replacement)
        )
          toUpdate.push(replacement);
        updatedIds.add(generatedChassis.id);
        resolvedSignatures.add(
          `${selection.kind}:${normalizedSlug(selection.catalogId)}`,
        );
        applied++;
        continue;
      }
    }
    if (selection.kind === "robot-customization" && found.entry) {
      const native = companion.items.find(
        (item) =>
          !existing.some((managed) => managed.id === item.id) &&
          !claimedNativeCustomizations.has(item.id) &&
          ["action", "feat"].includes(item.type) &&
          item.flags?.core?.sourceId === found.uuid &&
          item.flags?.[MODULE_ID]?.robotCustomization,
      );
      if (native) {
        if (native.type !== "feat") ui.notifications.warn(t("ProtectedItems"));
        claimedNativeCustomizations.add(native.id);
        resolvedSignatures.add(
          `${selection.kind}:${normalizedSlug(selection.catalogId)}`,
        );
        continue;
      }
    }
    const sameGenerated = existing.find(
      (item) =>
        item.getFlag?.(FLAG, AUTOMATION_FLAG)?.key ===
        `${AUTOMATION_PREFIX}${selection.key}`,
    );
    if (sameGenerated) {
      // Безопасно заменяем старый неверный источник (например, одноимённую
      // способность фамильяра), но только у неизменённого собственного Item.
      const metadata = sameGenerated.getFlag(FLAG, AUTOMATION_FLAG);
      // Целевое состояние строим от записанного Item, сохраняя поля схемы
      // (description.gm, traits.otherTags), и накладываем фабричные механические
      // листья: сравнение raw-источника с записанным Item давало бы вечный дрейф.
      const replacement = sameGenerated.toObject();
      if (found.source) {
        replacement.name = found.source.name;
        replacement.img = found.source.img;
        replacement.type = found.source.type;
        replacement.system = {
          ...replacement.system,
          ...found.source.system,
          description: {
            ...replacement.system.description,
            value: found.source.system.description.value,
          },
          traits: {
            ...replacement.system.traits,
            value: found.source.system.traits.value,
          },
        };
      }
      preserveCustomizationChoices(replacement, sameGenerated);
      // Выбор может храниться только в flags или только в rules.selection:
      // нормализуем обе стороны одинаково, иначе снимки расходились бы без
      // реального механического изменения.
      const ownedProjected = sameGenerated.toObject();
      preserveCustomizationChoices(ownedProjected, sameGenerated);
      // Обновляем не только при смене источника/типа/имени/описания, но и при
      // дрейфе принадлежащих фабрике механических полей (rules, frequency,
      // selfEffect): иначе новые счётчики и эффекты не доходят до старых копий.
      const drifted =
        metadata.sourceUuid !== found.uuid ||
        sameGenerated.type !== "feat" ||
        (Boolean(found.source) &&
          (sameGenerated.name !== found.source.name ||
            sameGenerated.system.description.value !==
              found.source.system.description.value ||
            itemFingerprint(replacement) !== itemFingerprint(ownedProjected)));
      if (
        selection.kind === "robot-customization" &&
        found.entry &&
        drifted &&
        canReplaceManagedItem(sameGenerated)
      ) {
        replacement.flags ??= {};
        replacement.flags[FLAG] ??= {};
        // Foundry объединяет flags при update: прежний familiar-маркер
        // не должен перенаправлять исправленную кастомизацию на фамильяра.
        if (sameGenerated.flags?.[FLAG]?.familiarAbility)
          replacement.flags[FLAG].familiarAbility = false;
        replacement.flags[FLAG][AUTOMATION_FLAG] = {
          ...metadata,
          sourceUuid: found.uuid,
          sourcePack: found.pack,
        };
        replacement.flags[FLAG][AUTOMATION_FLAG].fingerprint =
          itemFingerprint(replacement);
        if (sameGenerated.type !== replacement.type) {
          // Тип embedded Item не меняем через update: сначала создаём feat.
          // Прежний неизменённый Action удаляется только после успешного создания.
          delete replacement._id;
          toCreate.push(replacement);
          pendingCustomizationMigrations.set(
            metadata.key,
            `${selection.kind}:${normalizedSlug(selection.catalogId)}`,
          );
          applied++;
          continue;
        }
        replacement._id = sameGenerated.id;
        toUpdate.push(replacement);
      }
      // Повторная синхронизация не пересоздаёт действие или кастомизацию.
      updatedIds.add(sameGenerated.id);
      if (!canReplaceManagedItem(sameGenerated))
        ui.notifications.warn(t("ProtectedItems"));
      applied++;
      continue;
    }
    const source = found.source ? found.source : found.document.toObject();
    delete source._id;
    source.flags ??= {};
    source.flags[FLAG] ??= {};
    source.flags[FLAG][AUTOMATION_FLAG] = {
      key: `${AUTOMATION_PREFIX}${selection.key}`,
      kind: selection.kind,
      catalogId: selection.catalogId,
      sourceUuid: found.uuid ?? found.document?.uuid ?? "",
      sourcePack: found.pack ?? "",
      controllerActorId: ownerActor.id,
    };
    source.flags.core ??= {};
    source.flags.core.sourceId = found.uuid ?? found.document?.uuid ?? "";
    source.flags[FLAG][AUTOMATION_FLAG].fingerprint = itemFingerprint(source);
    toCreate.push(source);
    resolvedSignatures.add(
      `${selection.kind}:${normalizedSlug(selection.catalogId)}`,
    );
    applied++;
  }

  // Сначала разрешаем источники. При временной недоступности не удаляем
  // прежние применённые предметы, чтобы не сломать работающего компаньона.
  if (toUpdate.length)
    await stampManagedItems(
      await companion.updateEmbeddedDocuments("Item", toUpdate),
    );
  if (toCreate.length) {
    const requestedKeys = new Set(
      toCreate.map((source) => source.flags?.[FLAG]?.[AUTOMATION_FLAG]?.key),
    );
    const created = await companion.createEmbeddedDocuments("Item", toCreate);
    await stampManagedItems(created);
    for (const item of created) {
      const key = item.getFlag?.(FLAG, AUTOMATION_FLAG)?.key;
      const signature = pendingCustomizationMigrations.get(key);
      if (!signature) continue;
      resolvedSignatures.add(signature);
      pendingCustomizationMigrations.delete(key);
    }
    // preCreate/ChoiceSet может отменить создание без исключения.
    // В этом случае старый Action не считаем заменённым и не удаляем.
    const createdRequested = created.filter((item) =>
      requestedKeys.has(item.getFlag?.(FLAG, AUTOMATION_FLAG)?.key),
    ).length;
    const cancelled = toCreate.length - createdRequested;
    skipped += cancelled;
    applied -= cancelled;
  }
  const removeIds = existing
    .filter((item) => {
      if (updatedIds.has(item.id)) return false;
      if (!canReplaceManagedItem(item)) return false;
      const metadata = item.getFlag?.(FLAG, AUTOMATION_FLAG) ?? {};
      if (
        metadata.kind === "robot-chassis" &&
        unresolvedKinds.has("robot-chassis")
      )
        return false;
      if (
        metadata.kind === "robot-maneuver" &&
        unresolvedKinds.has("robot-maneuver") &&
        wanted.some((entry) => entry.kind === "robot-maneuver")
      )
        return false;
      if (
        metadata.kind === "robot-support" &&
        unresolvedKinds.has("robot-support") &&
        wanted.some((entry) => entry.kind === "robot-support")
      )
        return false;
      const signature = `${metadata.kind ?? ""}:${normalizedSlug(metadata.catalogId ?? "")}`;
      const stillWanted = wantedSignatures.has(signature);
      const replacementCreated = resolvedSignatures.has(signature);
      return !stillWanted || replacementCreated;
    })
    .map((item) => item.id);
  if (removeIds.length)
    await companion.deleteEmbeddedDocuments("Item", removeIds);

  await ownerActor.setFlag(FLAG, "lastAutomationSync", {
    companionActorId: companion.id,
    applied,
    skipped,
    timestamp: Date.now(),
    manualCustomizations: [...new Set(manualCustomizations)],
  });
  if (manualCustomizations.length)
    ui.notifications.info(
      `${t("CustomManualSelections")}: ${[...new Set(manualCustomizations)].join(", ")}`,
    );
  if (overSlotCount > 0)
    ui.notifications.warn(`${t("NoSlots")}: ${overSlotCount}`);
  if (skipped > 0)
    ui.notifications.warn(
      `${t("AutomationSkipped")}: ${skipped}. ${t("AutomationSkippedHint")}`,
    );
  return { applied, skipped, companionActorId: companion.id };
}

async function openPackBrowser(collection, actor, query = "") {
  if (!dependency()?.active) {
    ui.notifications.error(t("DependencyMissing"));
    return;
  }
  const packKey = String(collection).startsWith(`${DEPENDENCY_ID}.`)
    ? String(collection).slice(DEPENDENCY_ID.length + 1)
    : "";
  if (!PACKS.some(({ key }) => key === packKey)) {
    ui.notifications.error(t("NoEntries"));
    console.warn(
      `${MODULE_ID} | Refusing to open unapproved Companion Compendia collection: ${collection}`,
    );
    return;
  }
  const pack = game.packs.get(collection);
  if (!isCompatibleItemPack(pack)) {
    ui.notifications.error(`${collection} — ${t("NoEntries")}`);
    return;
  }
  let index;
  try {
    index = await pack.getIndex({
      fields: ["type", "system.slug", "system.category"],
    });
  } catch (error) {
    console.error(`${MODULE_ID} | Could not index ${collection}`, error);
    ui.notifications.error(t("NoEntries"));
    return;
  }
  const drawList = (term) => {
    const needle = term.trim().toLocaleLowerCase();
    const entries = index
      .filter(
        (entry) =>
          !needle ||
          `${entry.name ?? ""} ${entry.system?.slug ?? ""} ${entry.type ?? ""}`
            .toLocaleLowerCase()
            .includes(needle),
      )
      .slice(0, 100);
    return (
      entries
        .map(
          (entry) =>
            `<button type="button" class="sfmtp-entry" data-entry-id="${esc(entry._id)}"><span>${esc(entry.name)}</span><small>${esc(entry.type ?? "Item")}</small></button>`,
        )
        .join("") || `<p>${esc(t("NoEntries"))}</p>`
    );
  };
  const content = `<div class="sfmtp-browser"><p><strong>${esc(packLabel(collection.split(".").pop()))}</strong></p><div class="sfmtp-search-row"><label for="sfmtp-pack-search">${esc(t("Search"))}<input id="sfmtp-pack-search" type="search" name="sfmtp-search" placeholder="${esc(t("Search"))}" value="${esc(query)}"></label></div><div class="sfmtp-entry-list">${drawList(query)}</div><p class="hint">${esc(t("ImportWarning"))}</p></div>`;
  new Dialog(
    {
      title: `${t("Title")} — ${packLabel(collection.split(".").pop())}`,
      content,
      buttons: {
        back: { label: t("Back"), callback: () => openHome(actor) },
        close: { label: t("Close") },
      },
      render: (html) => {
        const refresh = () =>
          html
            .find(".sfmtp-entry-list")
            .html(
              drawList(String(html.find('[name="sfmtp-search"]').val() ?? "")),
            );
        html.find('[name="sfmtp-search"]').on("input", refresh);
        html.on("click", ".sfmtp-entry", async (event) => {
          const id = event.currentTarget.dataset.entryId;
          try {
            const document = await pack.getDocument(id);
            if (!document) return;
            const description =
              await foundry.applications.ux.TextEditor.implementation.enrichHTML(
                document.system?.description?.value ??
                  document.system?.description ??
                  "",
                { relativeTo: document, secrets: document.isOwner },
              );
            const detail = `<div class="sfmtp-item-detail"><h3>${esc(document.name)}</h3><p>${esc(document.type)} · ${esc(slugOf(document))}</p><div class="sfmtp-description">${description}</div></div>`;
            new Dialog(
              {
                title: document.name,
                content: detail,
                buttons: {
                  add: {
                    label: importActionLabel(actor, document),
                    callback: async () => {
                      try {
                        await addCompendiumItem(actor, document);
                      } catch (error) {
                        console.error(
                          `${MODULE_ID} | Item import failed`,
                          error,
                        );
                        ui.notifications.error(t("AddFailed"));
                      }
                    },
                  },
                  back: {
                    label: t("Back"),
                    callback: () =>
                      openPackBrowser(
                        collection,
                        actor,
                        String(html.find('[name="sfmtp-search"]').val() ?? ""),
                      ),
                  },
                },
              },
              { width: 650, height: "auto", resizable: true },
            ).render(true);
          } catch (error) {
            console.error(`${MODULE_ID} | Could not open pack entry`, error);
            ui.notifications.error(t("NoEntries"));
          }
        });
      },
    },
    { width: 620, height: 680, resizable: true },
  ).render(true);
}

async function searchFamiliarItems(actor = activeActor(), query = "familiar") {
  if (!dependency()?.active)
    return ui.notifications.error(t("DependencyMissing"));
  if (!actor) return ui.notifications.warn(t("ActorMissing"));
  // Ищем способности в совместимых паках установленной системы и модулей.
  const packs = [...game.packs].filter(
    (pack) =>
      isCompatibleItemPack(pack) &&
      /feat|feature|ability|familiar/i.test(
        `${pack.collection} ${pack.metadata?.label ?? ""}`,
      ),
  );
  const results = [];
  const q = String(query || "familiar")
    .trim()
    .toLocaleLowerCase();
  for (const pack of packs) {
    try {
      const index = await pack.getIndex({
        fields: [
          "type",
          "system.slug",
          "system.category",
          "system.traits.value",
        ],
      });
      for (const entry of index) {
        const haystack =
          `${entry.name ?? ""} ${entry.system?.slug ?? ""} ${entry.type ?? ""} ${pack.collection}`.toLocaleLowerCase();
        if (
          !q ||
          haystack.includes(q) ||
          (q === "familiar" && /familiar|pet ability/i.test(haystack))
        ) {
          results.push({ pack, entry });
        }
      }
    } catch (error) {
      console.debug(`${MODULE_ID} | Skipping index ${pack.collection}`, error);
    }
  }
  results.sort((a, b) =>
    String(a.entry.name).localeCompare(String(b.entry.name)),
  );
  const visible = results.slice(0, 150);
  const content = `<div class="sfmtp-browser"><div class="sfmtp-search-row"><label for="sfmtp-familiar-search">${esc(t("Search"))}<input id="sfmtp-familiar-search" type="search" name="sfmtp-familiar-search" placeholder="${esc(t("Search"))}" value="${esc(query)}"></label></div><div class="sfmtp-entry-list">${visible.map((r, i) => `<button type="button" class="sfmtp-familiar-entry" data-result="${i}"><span>${esc(r.entry.name)}</span><small>${esc(r.pack.collection)}</small></button>`).join("") || `<p>${esc(t("NoEntries"))}</p>`}</div><p class="hint">${esc(t("ImportWarning"))}</p></div>`;
  new Dialog(
    {
      title: t("FamiliarSearch"),
      content,
      buttons: {
        back: { label: t("Back"), callback: () => openHome(actor) },
        close: { label: t("Close") },
      },
      render: (html) => {
        html
          .find('[name="sfmtp-familiar-search"]')
          .on("keydown", async (event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            searchFamiliarItems(actor, String(event.currentTarget.value ?? ""));
          });
        html.on("click", ".sfmtp-familiar-entry", async (event) => {
          const result = visible[Number(event.currentTarget.dataset.result)];
          if (!result) return;
          try {
            const document = await result.pack.getDocument(result.entry._id);
            if (!document) return;
            const description =
              await foundry.applications.ux.TextEditor.implementation.enrichHTML(
                document.system?.description?.value ?? "",
                { relativeTo: document, secrets: document.isOwner },
              );
            new Dialog(
              {
                title: document.name,
                content: `<h3>${esc(document.name)}</h3><p>${esc(result.pack.collection)} · ${esc(slugOf(document))}</p><div>${description}</div>`,
                buttons: {
                  add: {
                    label: importActionLabel(actor, document),
                    callback: async () => {
                      try {
                        await addCompendiumItem(actor, document);
                      } catch (error) {
                        console.error(
                          `${MODULE_ID} | Familiar feat import failed`,
                          error,
                        );
                        ui.notifications.error(t("AddFailed"));
                      }
                    },
                  },
                  back: {
                    label: t("Back"),
                    callback: () =>
                      searchFamiliarItems(
                        actor,
                        String(
                          html.find('[name="sfmtp-familiar-search"]').val() ??
                            "familiar",
                        ),
                      ),
                  },
                },
              },
              { width: 650, height: "auto", resizable: true },
            ).render(true);
          } catch (error) {
            console.error(error);
            ui.notifications.error(t("NoEntries"));
          }
        });
      },
    },
    { width: 720, height: 680, resizable: true },
  ).render(true);
}

// Единственная точка входа для настройки вместо кнопок на каждом листе.
class TechPetsSettingsMenu extends Dialog {
  constructor() {
    const actors = Array.from(game.actors ?? []).filter(
      (actor) =>
        ["character", "familiar"].includes(actor.type) &&
        actor.isOwner !== false,
    );
    const selected = activeActor()?.id;
    const options = actors
      .map(
        (actor) =>
          `<option value="${esc(actor.id)}" ${actor.id === selected ? "selected" : ""}>${esc(actor.name)}</option>`,
      )
      .join("");
    const pick = (html) =>
      game.actors.get(html.find("[data-sfmtp-actor]").val());
    super(
      {
        title: t("ToolsMenu"),
        content: `<p>${esc(t("ToolsMenuHint"))}</p><label>${esc(t("InlineActor"))}<select data-sfmtp-actor>${options}</select></label>`,
        buttons: {
          robot: {
            label: t("Title"),
            callback: (html) => {
              const actor = pick(html);
              return actor
                ? openHome(actor)
                : ui.notifications.warn(t("ActorMissing"));
            },
          },
          familiar: {
            label: t("FamiliarTitle"),
            callback: (html) => {
              const actor = pick(html);
              return actor
                ? openFamiliarManager(actor)
                : ui.notifications.warn(t("ActorMissing"));
            },
          },
          close: { label: t("Close") },
        },
      },
      { width: 560 },
    );
  }
}

Hooks.once("init", () => {
  registerMinibotEquipmentTrait();
  registerMinibotCreatureTrait();
  game.settings.registerMenu(MODULE_ID, "tools", {
    name: "SFMTP.ToolsMenu",
    label: "SFMTP.ToolsMenuOpen",
    hint: "SFMTP.ToolsMenuHint",
    icon: "fas fa-paw",
    type: TechPetsSettingsMenu,
    restricted: false,
  });
  game.settings.register(MODULE_ID, "slotGrantRules", {
    name: "SFMTP.SlotConfig",
    hint: "SFMTP.SlotConfigHint",
    scope: "world",
    config: true,
    type: String,
    default: "{}",
    onChange: () => ui.notifications.info(t("Save")),
  });
});

Hooks.once("i18nInit", () => {
  void initializeLocalization().catch(() => {});
});

Hooks.once("ready", async () => {
  try {
    await initializeLocalization();
  } catch {
    ui.notifications.error(t("LocalizationLoadFailed"));
    return;
  }
  if (!supportedSystem()) {
    console.warn(
      `${MODULE_ID} | Unsupported system: ${game.system.id}.`,
    );
    if (game.user?.isGM) ui.notifications.error(t("SystemMismatch"));
    return;
  }
  initializeDailiesIntegration();
  registerExocortexDevices();
  const missingPacks = dependency()?.active ? missingCompanionPacks() : [];
  if (missingPacks.length) {
    console.warn(
      `${MODULE_ID} | Required SF2e packs are missing from ${DEPENDENCY_ID}: ${missingPacks.join(", ")}`,
    );
    if (game.user?.isGM) ui.notifications.warn(t("CompendiaPacksMissing"));
  }
  Hooks.on("createItem", (item, _options, userId) => {
    if (userId && userId !== game.user.id) return;
    // Поддерживаем штатный перенос ancestry на character-лист, не только свой браузер.
    void handleCompanionBuildItem(item);
  });
  game.modules.get(MODULE_ID).api = {
    open: (actor = activeActor()) => openHome(actor),
    searchFamiliarItems,
    openFamiliar: (actor = activeActor()) => openFamiliarManager(actor),
    openExocortex: (actor = activeActor()) =>
      openExocortexManager(actor, { openTechPets: openHome }),
    getExocortexData: getExocortexDeviceData,
    updateExocortex: performExocortexOperation,
    getTurretActor,
    rollTurretStrike,
    installExocortexActions,
    createFamiliar,
    linkFamiliar,
    syncFamiliarAbilities,
    getRobotData,
    setRobotData,
    linkActors,
    getModificationSlots: (actor) => robotSummary(actor),
    getLinkedCompanion: linkedCompanion,
    resolveImportTarget: (actor, item) => resolveImportTarget(actor, item),
    addCompendiumItem,
    syncAutomation,
    registerSlotGrant: async (slug, slots = 1) => {
      const rules = parseSlotRules();
      rules[String(slug)] = Math.max(0, Math.floor(Number(slots) || 0));
      await game.settings.set(
        MODULE_ID,
        "slotGrantRules",
        JSON.stringify(rules, null, 2),
      );
      return rules;
    },
    openPack: (key, actor = activeActor()) =>
      openPackBrowser(packId(key), actor),
  };
  registerSheetIntegration({
    renderExocortexSheet,
    getRobotData,
    robotSummary,
    loadCatalog,
    saveModifications: async (controller, companion, modifications) => {
      if (controller.isOwner === false || companion.isOwner === false)
        throw new Error(t("FamiliarAccess"));
      const data = getRobotData(controller);
      if (
        controller.id !== companion.id &&
        (data.companionActorId !== companion.id ||
          getRobotData(companion).ownerActorId !== controller.id)
      )
        throw new Error(t("InvalidActorLink"));
      await controller.setFlag(FLAG, "robot", { ...data, modifications });
      await syncAutomation(controller);
    },
  });
  console.info(
    `${MODULE_ID} | Ready for ${systemId()}; Companion Compendia active: ${Boolean(dependency()?.active)}; missing packs: ${missingPacks.join(", ") || "none"}.`,
  );
});
