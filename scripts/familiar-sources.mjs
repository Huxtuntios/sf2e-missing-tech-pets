// PF2e-способности фамильяров: описание не выдаётся за выполненный игровой эффект.
// SF2e 1.7.2+ использует системные документы и запрещает создание модульных копий.
import { MODULE_ID, escapeHTML, adaptRulesToSystem } from "./item-sources.mjs";
import { ownPackName, systemId } from "./system-context.mjs";

const nativeSource = (itemId) => ({
  itemId,
  uuid: `Compendium.sf2e.familiar-abilities.Item.${itemId}`,
});
export const NATIVE_SF2E_FAMILIAR_SOURCES = Object.freeze({
  accompanist: nativeSource("92lgSEPFIDLvKOCF"),
  amphibious: nativeSource("A0C86V3MUECpX5jd"),
  burrower: nativeSource("uy15sDBuYNK48N3v"),
  climber: nativeSource("dWTfO5WbLkD5mw2H"),
  construct: nativeSource("5eqcXtPsYunphMOZ"),
  "damage-avoidance": nativeSource("mK3mAUWiRLZZYNdz"),
  darkvision: nativeSource("0Xrkk46IM43iI1Fv"),
  dragon: nativeSource("embGS7NjgydDw8KO"),
  echolocation: nativeSource("jfCmKk6pXcINVROk"),
  elemental: nativeSource("ch6nFcRJO1fm8B4D"),
  "fast-movement": nativeSource("BXssJhTJjKrfojwG"),
  flier: nativeSource("ZHSzNt3NxkXbj1mI"),
  "focused-rejuvenation": nativeSource("O5TIjqXAuta8iVSz"),
  fungus: nativeSource("jew52aXGdNyR4N5B"),
  independent: nativeSource("2fiQzoEKu6YUnrU9"),
  kinspeech: nativeSource("qTxH8mSOvc4PMzrP"),
  "manual-dexterity": nativeSource("cT5octWchU4gjrhP"),
  "masters-form": nativeSource("JRP2bdkdCdj2JDrq"),
  "partner-in-crime": nativeSource("v7zE3tKQb9G6PaYU"),
  plant: nativeSource("lLWkoGiNLNIEm5Sp"),
  "plant-form": nativeSource("57b8u8s3fV0UCrgJ"),
  resistance: nativeSource("FcQQLMAJMgOLjnSv"),
  scent: nativeSource("FlRUb8U13Crj3NaA"),
  skilled: nativeSource("jevzf9JbJJibpqaI"),
  speech: nativeSource("zyMRLQnFCQVpltiR"),
  spellcasting: nativeSource("asOhEdyF8CWFbR96"),
  toolbearer: nativeSource("uUrsZ4WvhjKjFjnt"),
  "touch-telepathy": nativeSource("XCqYnlVbLGqEGPeX"),
  tough: nativeSource("Le8UWr5BU8rV3iBf"),
  valet: nativeSource("9PsptrEoCC4QdM23"),
  "cantrip-connection": nativeSource("rs4Awf4k1e0Mj797"),
  "familiar-focus": nativeSource("jdlefpPcSCIe27vO"),
  "innate-surge": nativeSource("D0ltNUJnN7UjJpA1"),
  lifelink: nativeSource("deC1yIM2S5szGdzT"),
  "share-senses": nativeSource("gPceRQqO847lvSnb"),
  "spell-battery": nativeSource("Xanjwv4YU0CBnsMw"),
  "spell-delivery": nativeSource("wOgvBymJOVQDSm1Q"),
  "vital-bond": nativeSource("AoZMs910sBhmdFsM"),
});

export async function nativeFamiliarAbilitiesAvailable() {
  if (systemId() !== "sf2e") return false;
  const pack = globalThis.game?.packs?.get("sf2e.familiar-abilities");
  if (!pack?.getIndex) return false;
  try {
    const index = await pack.getIndex({ fields: ["_id"] });
    const ids = new Set(index.map((entry) => entry._id));
    return Object.values(NATIVE_SF2E_FAMILIAR_SOURCES).every(({ itemId }) =>
      ids.has(itemId),
    );
  } catch {
    return false;
  }
}

export function buildFamiliarSource(entry, system = "sf2e") {
  if (system === "sf2e")
    throw new Error("SF2e familiar abilities use native system content");
  return {
    _id: entry.itemId,
    name: entry.name,
    type: "action",
    img: `systems/${system}/icons/actions/Passive.webp`,
    system: {
      slug: entry.id,
      actionType: {
        value: entry.id === "familiar-focus" ? "action" : "passive",
      },
      actions: { value: entry.id === "familiar-focus" ? 2 : null },
      category: "familiar",
      description: {
        value: `<p>${escapeHTML(entry.description)}</p>`,
      },
      publication: {
        title: "Tech Core",
        authors: "",
        license: "ORC",
        remaster: true,
      },
      traits: { rarity: "common", value: [] },
      rules: adaptRulesToSystem(entry.rules, system),
    },
    flags: {
      core: {
        sourceId: `Compendium.${MODULE_ID}.${ownPackName("familiar-abilities", system)}.Item.${entry.itemId}`,
      },
      [MODULE_ID]: {
        familiarAbility: true,
        catalogId: entry.id,
        abilityCategory: entry.category,
        automation: entry.automation,
      },
    },
    effects: [],
  };
}
