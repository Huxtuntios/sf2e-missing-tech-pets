# 1.9.1 — Native SF2e familiars, warning-only checks and device automation

Release candidate prepared on 2026-11-28. This document does not claim a published GitHub Release, tag or automatic Foundry update.

## Highlights

- Gameplay restrictions now follow system behavior: slot overage, nonstandard grade, `requiresAny` and GM choices produce warnings instead of module-only blockers. Saved catalog selections are still applied, while manual, edited and third-party Items remain protected. Pet ability additions are restricted to GMs, and auto-granted class Items no longer produce a negative `skipped` count.
- A Mechanic Archetype with a persisted Exocortex Drone selection correctly reaches three commercial customization slots in total. Duplicate sources and explicit slot overrides do not stack.
- SF2e 1.7.2+ familiars use the native `Compendium.sf2e.familiar-abilities` documents and system sheet. The declared SF2e minimum is raised to 1.7.2; older versions are unsupported and no fallback pack is provided. The duplicate SF2e pack, inline editor, daily synchronizer and custom Dailies delegation are removed. PF2e keeps its local 38-ability pack, stable IDs/UUIDs, repeatable Skilled counters and optional Dailies 4.23.1 adapter.
- Mines and turrets use real actors and tokens with placement, recall, resources, native detonation and synchronized stats/weapons. Manual edits are protected; range, cover, visibility and target-dependent modifiers remain manual. Summons Assistant 2.20.6 is recommended, not required.
- Tools are grouped by primary actions, configuration and reference/advanced tools. DialogV2 has one vertical scroll owner, catalogs use the main content area and search, and existing actions, permissions, keyboard access, async feedback and EN/RU text are retained.
- A bilingual user guide adds separate English and Russian JournalEntry documents with 11 pages each. The release contains 14 LevelDB packs and 202 source documents, including the two guide entries.

## Automated verification

| Command | Result |
| --- | --- |
| `npm run check` | PASS — 235 JSON files, 62 ES modules, 432 matching EN/RU keys |
| `npm test` | PASS — 432/432 |
| `npm run package` | PASS — 14 LevelDB packs, 200 game sources + 2 guide sources |
| `npm run verify:release -- dist v1.9.1` | PASS — manifest, checksums, ZIP integrity, runtime files, packs, guide and localization |
| `python -m zipfile -t dist/module.zip` | PASS — archive integrity |

The release ZIP has `module.json` at its root, includes all imported runtime modules and ready-to-use LevelDB packs, excludes development files and transient LevelDB artifacts, retains every PF2e pack, and contains no duplicate SF2e familiar pack.

## Live verification

Runtime code at `756a52d` was exercised in Foundry **14.371** / SF2e **1.7.2**, world **sekrety-roya / Секреты Роя**, with independent **Gamemaster2** and **Player3** clients. The manifest still reported 1.9.0 during T-007 because that task prohibited a version bump; release preparation changes only version and documentation files.

| Area | Result |
| --- | --- |
| Scenario matrix | 85 total — 81 PASS, 4 BLOCKED |
| GM/player permissions | PASS — real Player3 OWNER operation accepted, observer operation denied |
| UI and guide | PASS — 1280×720 and 500×800, EN/RU, light/dark, keyboard/search, 22 guide pages |
| Packs | PASS — 14/14 `CURRENT → MANIFEST`, guide present, old SF2e familiar pack absent |
| World cleanup | PASS — baseline restored: 186 actors, 289 embedded Items, 1 world Item, 11 journals, 3 macros; no T-007 fixtures remain |

Confirmed live fixes include the negative `skipped` count, initial chassis ChoiceSet profile synchronization, weapon fingerprint normalization for Foundry schema defaults, and `worldSchemaVersion` stamping for new device actors. The proposed skip-on-overcapacity behavior was rejected: saved selections are applied with a warning, matching the approved system-compatible contract.

## CodeRabbit review

Seven confirmed findings across the initial review, repeat reviews and retained architecture concerns were fixed with regression tests:

- Legacy familiar import now matches `data-sfmtp-id` and fills numeric repeatable counts instead of leaving them at zero.
- Familiar save quantity-validation errors now reach the existing notification handler.
- Repeatable robot customization counts have a technical allocation ceiling of 1000, mirrored in the numeric input. The previous gameplay cap of 50 is not restored; counts such as 60 remain valid.
- Nonstandard-grade robot entries remain selectable and show the warning label instead of being disabled; ownership and familiar locks remain enforced.
- Reducing a repeatable familiar ability to a smaller nonzero count no longer revisits deleted surplus copies during the upgrade/ChoiceSet phase.
- PF2e familiar selection, Dailies rows and synchronization now share an operational budget of 1000 ability copies, enforced before expansion or Item batch creation. This is independent of the gameplay allowance and does not restore a gameplay cap.
- Dailies can select additional protected repeatable abilities and includes their protected counts in the requested totals; nonrepeatable protected abilities remain protected.

The legacy familiar inventory concern is retained as an intentional manual-review boundary, not a new automatic migration feature. The rollback concern is documented explicitly: restore the module and matching world snapshot together; module-only rollback is unsupported with normalized device fingerprints.

### Remaining BLOCKED gates

1. **PF2e familiar live** — no PF2e world was loaded.
2. **Anachronism live** — Anachronism 2.5.2 was inactive and no PF2e world was available.
3. **Dailies live** — Dailies 4.23.1 was inactive; the PF2e adapter is covered by unit tests only.
4. **MAP live Strike roll** — the no-target UI/API attempt timed out indeterminate; MAP variant wiring and unit selection passed.

Multi-client race stress was not performed. Native SF2e Familiar/Enhanced Familiar source rules were empty in the installed 1.7.2 build, so native selection UI was exercised with an explicit four-slot test effect; this is not evidence that the empty source rules grant capacity.

## Compatibility and data safety

| Area | Status |
| --- | --- |
| Foundry | Manifest minimum 14.361, `verified` 14, maximum 14 unchanged; live 14.371 |
| SF2e | Declared minimum 1.7.2; native familiar content required; live 1.7.2; no fallback pack |
| PF2e | Declared 8.7.0+; source/mock/fixture coverage retained; live world BLOCKED |
| Anachronism | Redirects source-reviewed; live combination BLOCKED |
| Companion Compendia | Declared recommended minimum 7.6.3; contracts reviewed against 7.7.3 |
| Summons Assistant | 2.20.6 active in the live world |
| Dailies | 4.23.1 adapter unit-tested; live PF2e preparation BLOCKED |
| Babele | Registration and stable-ID translations validated; no new live Babele claim |

Existing SF2e familiar embedded Items are **not deleted, rewritten or mass-migrated**. Differences in native Rule Elements make automatic replacement ambiguous, so legacy Items remain for deliberate review. Old SF2e Dailies delegation can be disconnected without preparing or deleting abilities. Existing UUIDs, IDs, slugs, flags and rule keys remain stable; manual and third-party Items are protected.

Rollback must restore both the pre-update module folder and the matching pre-update world snapshot. A module-only rollback is unsupported because 1.9.1 normalizes device control fingerprints; older code can then mistake unchanged generated Items for manual edits and skip synchronization.

Before testing an upgrade, back up the world and installed module. Install the matching `module.zip`, not GitHub's automatic source archive, and reload the world. Do not raise manifest `verified` or publish a release until the remaining gates required by the maintainer are completed.

## Installation endpoints

The stable endpoint continues to serve the latest actually published regular release:

```text
https://github.com/Huxtuntios/sf2e-missing-tech-pets/releases/latest/download/module.json
```

After a maintainer publishes `v1.9.1` with its assets, the version-specific endpoints will be:

```text
https://github.com/Huxtuntios/sf2e-missing-tech-pets/releases/download/v1.9.1/module.json
https://github.com/Huxtuntios/sf2e-missing-tech-pets/releases/download/v1.9.1/module.zip
```

Preparing files, pushing a branch, opening a PR or receiving review does not make these assets available. Do not merge, tag or publish automatically.

## Кратко по-русски

1.9.1 переводит SF2e-фамильяров на нативные документы 1.7.2 и повышает минимальную версию SF2e до 1.7.2 без fallback-пака, сохраняет PF2e-пак и Dailies, делает проверки слотов/ступени/требований предупреждениями без блокировки сохранённого выбора, исправляет подсчёт трёх коммерческих слотов Mechanic Archetype и добавляет реальные актёры мин/турели. Tools используют одну область прокрутки; добавлен двуязычный гайд. Автоматические проверки: 432/432 теста, 235 JSON, 62 ES modules, 432 EN/RU-ключей, 14 LevelDB-паков и 202 исходника. Live-матрица Foundry 14.371 / SF2e 1.7.2: 81 PASS и 4 BLOCKED (PF2e familiar, Anachronism, Dailies, боевой MAP Strike). Старые embedded Items и пользовательские данные не удаляются; массовой миграции нет. PR, push и локальный ZIP не означают публикацию.
