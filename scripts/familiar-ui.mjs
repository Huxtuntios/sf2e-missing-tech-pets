import { t } from "./i18n.mjs";
import { openCatalogSource } from "./catalog-sources.mjs";
import { abilityRow, bindAbilityRows } from "./ability-row.mjs";
import { enrichRowBodies } from "./rich-text.mjs";
import {
  dailiesState,
  dailiesControls,
  bindDailiesControls,
} from "./dailies.mjs";
import { openCompanionSources } from "./companion-sources-ui.mjs";
import { sourceWarnings } from "./companion-sources.mjs";
import { systemId } from "./system-context.mjs";
import { nativeFamiliarAbilitiesAvailable } from "./familiar-sources.mjs";
// Панель не заменяет системный лист: все броски и подготовка характеристик остаются в SF2e.
import { TechPetsDialog } from "./dialog.mjs";
import { MODULE_ID, escapeHTML as esc } from "./item-sources.mjs";
import {
  assertFamiliarAccess,
  familiarOwner,
  linkedFamiliars,
  linkFamiliar,
  createFamiliar,
  familiarAllowance,
  familiarAbilityItems,
  familiarCanRemove,
  familiarCatalog,
  familiarSelectionIds,
  syncFamiliarAbilities,
  setInnateFamiliarItems,
} from "./familiars.mjs";

export async function openFamiliarManager(actor, chosenId = "") {
  try {
    assertFamiliarAccess(actor);
  } catch (error) {
    return ui.notifications.error(error.message);
  }
  const owner = familiarOwner(actor);
  if (!owner) return ui.notifications.warn(t("FamiliarNoMaster"));
  const linked = linkedFamiliars(owner);
  const familiar =
    actor.type === "familiar"
      ? actor
      : (linked.find((a) => a.id === chosenId) ??
        (linked.length === 1 ? linked[0] : null));
  if (systemId() === "sf2e")
    return openNativeFamiliarManager(owner, familiar, linked);
  const usingDailies = familiar && dailiesState(owner, familiar).delegated;
  const catalog = await familiarCatalog();
  const all = familiar ? familiarAbilityItems(familiar) : [];
  const innate = familiar?.getFlag(MODULE_ID, "innateFamiliarItems") ?? [];
  const ability = familiar?.system?.master?.ability ?? "int";
  const candidates = Array.from(game.actors).filter(
    (a) =>
      a.type === "familiar" &&
      a.isOwner !== false &&
      (!a.system?.master?.id || a.system.master.id === owner.id),
  );
  const attributes = Object.keys(owner.system?.abilities ?? {}).filter((key) =>
    ["str", "dex", "con", "int", "wis", "cha"].includes(key),
  );
  const installed = all
    .map((item) =>
      abilityRow({
        rowId: item.id,
        icon: item.img,
        name: item.name,
        controls: `<label class="sfmtp-row-select"><input type="checkbox" data-innate="${esc(item.id)}" ${innate.includes(item.id) ? "checked" : ""} aria-label="${esc(t("FamiliarInnate"))}"></label><button type="button" data-familiar-item="${esc(item.id)}">${esc(t("FamiliarOpenItem"))}</button><button type="button" data-familiar-chat="${esc(item.id)}">${esc(t("SendToChat"))}</button>`,
        body: `<div class="sfmtp-rules-text" data-sfmtp-enrich data-sfmtp-relative="${esc(item.uuid)}">${item.system?.description?.value ?? ""}</div>`,
      }),
    )
    .join("");
  const visibleCatalog = catalog.map((entry) => ({ ...entry, ...entry.display }));
  const rows = visibleCatalog
    .map((entry) => {
      const matches = all.filter((item) => item.system?.slug === entry.id);
      const protectedItem = matches.some(
        (item) => !familiarCanRemove(item, owner, familiar),
      );
      const meta = [
        esc(t(`Category.${entry.category}`)),
        esc(t(entry.automation === "rules" ? "FamiliarRulesShort" : "FamiliarManualShort")),
        ...(protectedItem ? [esc(t("FamiliarProtected"))] : []),
      ];
      const protectedCount = matches.filter(
        (item) => !familiarCanRemove(item, owner, familiar),
      ).length;
      const controls = entry.repeatable
        ? `<input type="number" name="familiar-selection" value="${matches.length}" min="${protectedCount}" step="1" data-sfmtp-id="${esc(entry.id)}" ${!familiar ? "disabled" : ""} aria-label="${esc(entry.name)}">`
        : `<label class="sfmtp-row-select"><input type="checkbox" name="familiar-selection" value="${esc(entry.id)}" data-sfmtp-id="${esc(entry.id)}" ${matches.length ? "checked" : ""} ${protectedItem || !familiar ? "disabled" : ""} aria-label="${esc(entry.name)}"></label>`;
      const prereq = entry.prerequisites.length
        ? `<p>${esc(t("FamiliarRequires"))}: ${entry.prerequisites.map((id) => esc(visibleCatalog.find((e) => e.id === id)?.name ?? id)).join(", ")}</p>`
        : "";
      const body = `<div class="sfmtp-rules-text" data-sfmtp-enrich>${esc(entry.description)}</div><p class="hint">${esc(t(entry.automation === "rules" ? "FamiliarRules" : "FamiliarManual"))}</p>${prereq}<button type="button" data-familiar-source="${esc(entry.id)}">${esc(t("SourcePage"))}</button>`;
      return abilityRow({
        rowId: entry.id,
        name: entry.name,
        meta,
        controls,
        body,
        rowAttrs: `data-familiar-row="${esc(entry.name.toLowerCase())}"`,
      });
    })
    .join("");
  const warnings = sourceWarnings(owner)
    .map((key) => `<p class="hint">${esc(t(key))}</p>`)
    .join("");
  const familiarActions = `<div class="sfmtp-action-row"><button type="button" data-familiar-link>${esc(t("FamiliarLink"))}</button><button type="button" data-familiar-create ${linked.length ? "disabled" : ""}>${esc(t("FamiliarCreate"))}</button>${familiar ? `<button type="button" data-familiar-sheet>${esc(t("FamiliarOpenSheet"))}</button>` : ""}<button type="button" data-companion-sources>${esc(t("SourceTitle"))}</button></div>`;
  const familiarConfiguration = familiar
    ? `<section class="sfmtp-tool-section" data-sfmtp-section="configuration"><h3>${esc(t("Configuration"))}</h3><p>${esc(t("FamiliarSlots"))}: ${all.length} / ${familiarAllowance(owner, familiar)}</p><label for="sfmtp-familiar-allowance">${esc(t("FamiliarOverride"))} <input id="sfmtp-familiar-allowance" name="familiar-allowance" type="number" min="0" value="${esc(familiar.getFlag(MODULE_ID, "familiarAllowance") ?? "")}" placeholder="${familiarAllowance(owner, familiar)}"></label><button type="button" data-familiar-allowance>${esc(t("FamiliarSaveAllowance"))}</button><p class="hint">${esc(t("FamiliarAllowanceHint"))}</p><h4>${esc(t("FamiliarAbilitiesChosen"))}</h4>${installed}<button type="button" data-save-innate>${esc(t("FamiliarSaveInnate"))}</button><p class="hint">${esc(t("FamiliarInnateHint"))}</p></section>`
    : "";
  const content = `<div class="sfmtp-familiars">
    <section class="sfmtp-tool-section" data-sfmtp-section="primary"><h3>${esc(owner.name)}</h3>${warnings}${linked.length > 1 && !familiar ? `<p>${esc(t("FamiliarAmbiguous"))}</p>` : ""}<div class="form-group"><label for="sfmtp-native-familiar">${esc(t("FamiliarActor"))}</label><select id="sfmtp-native-familiar" name="native-familiar"><option value="">—</option>${candidates.map((a) => `<option value="${esc(a.id)}" ${a.id === familiar?.id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></div><div class="form-group"><label for="sfmtp-familiar-attribute">${esc(t("FamiliarAttribute"))}</label><select id="sfmtp-familiar-attribute" name="familiar-attribute">${attributes.map((key) => `<option value="${key}" ${key === ability ? "selected" : ""}>${esc(t(`FamiliarAttributes.${key}`))}</option>`).join("")}</select></div>${familiarActions}</section>
    ${familiarConfiguration}
    <section class="sfmtp-tool-section" data-sfmtp-section="reference"><div class="sfmtp-search-row"><label for="sfmtp-familiar-query">${esc(t("Search"))} <input id="sfmtp-familiar-query" type="search" name="familiar-query"></label></div><div class="sfmtp-familiar-list">${rows}</div><p class="hint">${esc(t("FamiliarSelectionHint"))}</p><details class="sfmtp-disclosure"><summary>${esc(t("SourcesDiagnostics"))}</summary><p>${esc(t("FamiliarNativeHint"))}</p><button type="button" data-familiar-legacy>${esc(t("FamiliarLegacy"))}</button></details></section>
  </div>`;
  new TechPetsDialog(
    {
      title: t("FamiliarTitle"),
      content,
      buttons: {
        ...(!usingDailies
          ? {
              save: {
                label: t("FamiliarSaveDaily"),
                callback: async (html) => {
                  if (!familiar)
                    return ui.notifications.warn(t("FamiliarNoMaster"));
                  if (dailiesState(owner, familiar).delegated)
                    return ui.notifications.warn(t("DailiesConnected"));
                  const root = html.nodes[0];
                  try {
                    const selected = familiarSelectionIds(
                      root.querySelectorAll('[name="familiar-selection"]'),
                      familiarAllowance(owner, familiar),
                    );
                    const result = await syncFamiliarAbilities(
                      owner,
                      familiar,
                      selected,
                    );
                    ui.notifications.info(
                      `${t("FamiliarSaved")} (+${result.created} / −${result.removed})`,
                    );
                  } catch (error) {
                    ui.notifications.error(error.message);
                  }
                },
              },
            }
          : {}),
        close: { label: t("Close") },
      },
      render: (html) => {
        html
          .find("[data-companion-sources]")
          .on("click", () => openCompanionSources(owner));
        html.find("[data-familiar-source]").on("click", (event) => {
          const entry = catalog.find((item) => item.id === event.currentTarget.dataset.familiarSource);
          if (entry)
            void openCatalogSource("familiar-abilities", entry).catch((error) =>
              ui.notifications.error(error.message),
            );
        });
        const root = html.nodes[0];
        bindAbilityRows(root);
        void enrichRowBodies(root, { secrets: familiar?.isOwner !== false });
        const run = async (fn) => {
          try {
            await fn();
          } catch (error) {
            ui.notifications.error(error.message);
          }
        };
        const reopen = () => openFamiliarManager(owner, familiar?.id);
        if (familiar) {
          const container = root.querySelector(".sfmtp-familiars") ?? root;
          container.insertAdjacentHTML(
            "afterbegin",
            dailiesControls(owner, familiar),
          );
          bindDailiesControls(root, owner, familiar, reopen);
          if (usingDailies) {
            root
              .querySelector('[name="familiar-query"]')
              ?.closest(".sfmtp-search-row")
              ?.remove();
            root.querySelector(".sfmtp-familiar-list")?.remove();
            root.querySelector("[data-familiar-legacy]")?.remove();
            const hint = [...root.querySelectorAll(".hint")].find(
              (element) => element.textContent === t("FamiliarSelectionHint"),
            );
            if (hint) hint.textContent = t("DailiesConnected");
          }
        }
        html.find('[name="native-familiar"]').on("change", (event) => {
          const next = game.actors.get(event.currentTarget.value);
          if (next?.system.master.id === owner.id)
            return openFamiliarManager(owner, next.id);
        });
        html.find("[data-familiar-link]").on("click", () =>
          run(async () => {
            const target = game.actors.get(
              html.find('[name="native-familiar"]').val(),
            );
            await linkFamiliar(
              owner,
              target,
              html.find('[name="familiar-attribute"]').val(),
            );
            await openFamiliarManager(owner, target.id);
          }),
        );
        html.find("[data-familiar-create]").on("click", () =>
          run(async () => {
            const target = await createFamiliar(
              owner,
              html.find('[name="familiar-attribute"]').val(),
            );
            await openFamiliarManager(owner, target.id);
          }),
        );
        html
          .find("[data-familiar-sheet]")
          .on("click", () => familiar?.sheet.render(true));
        html
          .find("[data-familiar-item]")
          .on("click", (event) =>
            familiar.items
              .get(event.currentTarget.dataset.familiarItem)
              ?.sheet.render(true),
          );
        html
          .find("[data-familiar-chat]")
          .on("click", (event) =>
            familiar.items
              .get(event.currentTarget.dataset.familiarChat)
              ?.toMessage(),
          );
        html.find("[data-save-innate]").on("click", () =>
          run(async () => {
            await setInnateFamiliarItems(
              familiar,
              [...root.querySelectorAll("[data-innate]:checked")].map(
                (e) => e.dataset.innate,
              ),
            );
            await reopen();
          }),
        );
        html.find("[data-familiar-allowance]").on("click", () =>
          run(async () => {
            const value = html.find('[name="familiar-allowance"]').val().trim();
            if (!value)
              await familiar.unsetFlag(MODULE_ID, "familiarAllowance");
            else {
              const n = Number(value);
              if (!Number.isSafeInteger(n) || n < 0)
                throw new Error(t("FamiliarSelectionInvalid"));
              await familiar.setFlag(MODULE_ID, "familiarAllowance", n);
            }
            await reopen();
          }),
        );
        html.find('[name="familiar-query"]').on("input", (event) => {
          for (const row of root.querySelectorAll("[data-familiar-row]"))
            row.hidden = !row.dataset.familiarRow.includes(
              event.currentTarget.value.trim().toLowerCase(),
            );
        });
        html.find("[data-familiar-legacy]").on("click", () => {
          const old =
            owner.getFlag(MODULE_ID, "robot")?.familiarAbilities ?? [];
          for (const input of root.querySelectorAll(
            '[name="familiar-selection"]',
          )) {
            if (input.disabled) continue;
            const imported = old.filter(
              (entry) => entry.catalogId === input.dataset.sfmtpId,
            ).length;
            if (!imported) continue;
            if (input.type === "number")
              input.value = String(
                Math.max(
                  Number(input.value) || 0,
                  Number(input.min) || 0,
                  imported,
                ),
              );
            else input.checked = true;
          }
          ui.notifications.info(t("FamiliarLegacyHint"));
        });
      },
    },
    { width: 850, height: 720 },
  ).render(true);
}

async function openNativeFamiliarManager(owner, familiar, linked) {
  const available = await nativeFamiliarAbilitiesAvailable();
  const legacyDailies = familiar && dailiesState(owner, familiar).enabled;
  const ability = familiar?.system?.master?.ability ?? "int";
  const candidates = Array.from(game.actors).filter(
    (actor) =>
      actor.type === "familiar" &&
      actor.isOwner !== false &&
      (!actor.system?.master?.id || actor.system.master.id === owner.id),
  );
  const attributes = Object.keys(owner.system?.abilities ?? {}).filter((key) =>
    ["str", "dex", "con", "int", "wis", "cha"].includes(key),
  );
  const warnings = sourceWarnings(owner)
    .map((key) => `<p class="hint">${esc(t(key))}</p>`)
    .join("");
  const content = `<div class="sfmtp-familiars">
    <section class="sfmtp-tool-section" data-sfmtp-section="primary"><h3>${esc(owner.name)}</h3>${available ? "" : `<p class="hint">${esc(t("FamiliarNativeSystemRequired"))}</p>`}${warnings}${linked.length > 1 && !familiar ? `<p>${esc(t("FamiliarAmbiguous"))}</p>` : ""}<div class="form-group"><label for="sfmtp-native-familiar">${esc(t("FamiliarActor"))}</label><select id="sfmtp-native-familiar" name="native-familiar"><option value="">—</option>${candidates.map((actor) => `<option value="${esc(actor.id)}" ${actor.id === familiar?.id ? "selected" : ""}>${esc(actor.name)}</option>`).join("")}</select></div><div class="form-group"><label for="sfmtp-familiar-attribute">${esc(t("FamiliarAttribute"))}</label><select id="sfmtp-familiar-attribute" name="familiar-attribute">${attributes.map((key) => `<option value="${key}" ${key === ability ? "selected" : ""}>${esc(t(`FamiliarAttributes.${key}`))}</option>`).join("")}</select></div><div class="sfmtp-action-row"><button type="button" data-familiar-link>${esc(t("FamiliarLink"))}</button><button type="button" data-familiar-create ${linked.length ? "disabled" : ""}>${esc(t("FamiliarCreate"))}</button>${familiar ? `<button type="button" data-familiar-sheet>${esc(t("FamiliarOpenSheet"))}</button>` : ""}<button type="button" data-companion-sources>${esc(t("SourceTitle"))}</button></div></section>
    <details class="sfmtp-disclosure"><summary>${esc(t("SourcesDiagnostics"))}</summary><p>${esc(t("FamiliarNativeHint"))}</p></details>
  </div>`;
  return new TechPetsDialog(
    {
      title: t("FamiliarTitle"),
      content,
      buttons: { close: { label: t("Close") } },
      render: (html) => {
        html
          .find("[data-companion-sources]")
          .on("click", () => openCompanionSources(owner));
        const run = async (fn) => {
          try {
            await fn();
          } catch (error) {
            ui.notifications.error(error.message);
          }
        };
        const reopen = () => openFamiliarManager(owner, familiar?.id);
        html.find('[name="native-familiar"]').on("change", (event) => {
          const next = game.actors.get(event.currentTarget.value);
          if (next?.system.master.id === owner.id)
            return openFamiliarManager(owner, next.id);
        });
        html.find("[data-familiar-link]").on("click", () =>
          run(async () => {
            const target = game.actors.get(
              html.find('[name="native-familiar"]').val(),
            );
            await linkFamiliar(
              owner,
              target,
              html.find('[name="familiar-attribute"]').val(),
            );
            await reopen();
          }),
        );
        html.find("[data-familiar-create]").on("click", () =>
          run(async () => {
            const target = await createFamiliar(
              owner,
              html.find('[name="familiar-attribute"]').val(),
            );
            await openFamiliarManager(owner, target.id);
          }),
        );
        html
          .find("[data-familiar-sheet]")
          .on("click", () => familiar?.sheet.render(true));
        if (legacyDailies) {
          const container =
            html.nodes[0].querySelector(".sfmtp-familiars") ?? html.nodes[0];
          container.insertAdjacentHTML(
            "afterbegin",
            dailiesControls(owner, familiar),
          );
          bindDailiesControls(html.nodes[0], owner, familiar, reopen);
        }
      },
    },
    { width: 650, height: "auto", resizable: true },
  ).render(true);
}
