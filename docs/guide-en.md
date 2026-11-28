# SF2e Missing Tech Pets user guide

## 1. Install and get started

### Requirements

- Foundry VTT v14, minimum 14.361.
- SF2e 1.7.2+ or PF2e 8.7.0+. SF2e uses the native familiar content; older SF2e versions are unsupported and no module fallback pack is provided.
- PF2e Companion Compendia 7.6.3+ is recommended and is required for robot chassis automation. Familiar and exocortex tools do not require it.
- PF2e mechanic tools require an active SF2e Anachronism installation and its UUID redirects.
- PF2e Dailies 4.23.1 is optional. Babele is optional for translated native compendium display. PF2e Summons Assistant 2.20.6+ is recommended for the native Mine workflow, but not required.

### Install and enable

1. Back up the world and the old module folder. Test the update in a copy of the world first.
2. Install through **Add-on Modules → Install Module** with the stable manifest address, or extract the release `module.zip` into `Data/modules/sf2e-missing-tech-pets/`. The manifest must be directly inside that folder; GitHub source archives are not installation packages.
3. When updating, replace the whole module folder rather than mixing files from different versions.
4. Enable **SF2e Missing Tech Pets** in the world. Enable Companion Compendia for robot chassis, Anachronism for PF2e mechanic tools, and any optional integration you use.
5. Reload the world page.

### Open the tools

Go to **Configure Settings → Module Settings → SF2e Missing Tech Pets → Open tools**. Select an actor, then choose **Tech Pets** or **Familiars**. There are no module buttons in actor-sheet headers.

The **Tech Pets** home window has three areas:

- **Primary actions**: apply selected rules, open **Companion sources and Pet**, open **Familiars**, and open **Mechanic: Exocortex** for a recognized mechanic.
- **Configuration** area, headed **Robot customization & modification slots**: robot chassis, size or Imitator setup, owner/companion links, grade limit, modification slots and tracked modifications.
- **Reference & advanced tools**: Companion Compendia packs, tracked familiar abilities and feat slot configuration. Long reference material is inside disclosures.

Each dialog has one main scroll area. Catalogs use that same scroll area and provide search. Use **Open local document** to inspect the exact Item behind a catalog entry.

### Read this guide in Foundry

Open the **Compendiums** tab and the **SF2e Missing Tech Pets** folder. The **Tech Pets: User Guide / Руководство** pack contains **User Guide (EN)** and **Руководство (RU)**. Each entry has one page for each of the eleven sections in this guide. The same texts are in `docs/guide-en.md` and `docs/guide-ru.md`.

## 2. Robot Companions

### Create and link a robot

1. Create the owner and a **separate actor of type `character`** for the robot. Do not use an NPC actor for the companion.
2. Open **Open tools**, select the owner and choose **Tech Pets**.
3. In **Robot customization & modification slots**, set **Companion actor (the actor receiving automation)** to the robot actor. The link is stored on both actors. Self-links, cycles and a companion already linked to another owner are rejected.
4. Drag a chassis from `robot-chassis` in SF2e or `pf2e-robot-chassis` in PF2e onto the robot's sheet. Module chassis are hidden from the native ancestry picker, so use the compendium drag-and-drop workflow.
5. If the robot already has another ancestry, resolve that conflict manually. The module does not delete an existing ancestry.
6. Return to **Primary actions** and click **Apply selected rules to companion**. Check the robot sheet and any notification about skipped or protected selections.

Without a linked owner, a separate character with a module chassis is treated as a standalone robot companion. Familiar and exocortex tools remain independent of Companion Compendia, but chassis automation needs its companion class.

### Choose a chassis and size

The five chassis are **Agile**, **Imitator**, **Powerful**, **Surveillance** and **Tank**. Their native ancestry fields and Rule Elements supply statistics, senses, skills, Speeds and supported Strikes. The chassis also supplies its Support Benefit; the advanced maneuver is added at Advanced or Superior grade.

For **Imitator**, click **Configure Imitator** in **Robot customization & modification slots**:

1. Choose a living ancestry or an animal from the compatible system or Companion Compendia pack.
2. The source must explicitly provide size, Speeds and an unconditional melee unarmed attack.
3. Choose one attack and confirm.

The robot copies the source's size and Speeds and uses the selected attack's name and damage type, with 1d4 damage and the unarmed, agile and finesse traits. It does not copy the creature's other statistics or Rule Elements. Conditional, calculated and ranged attacks are not accepted. Until configured, Imitator has no generated imitated Strike.

### Choose and save customizations

1. Open the robot actor's **Feats/Abilities** tab.
2. Expand **Robot customizations**.
3. Search or expand entries to read their rules. **Rule Elements** and **Manual effect** labels describe the implementation boundary.
4. Change checkboxes or repeatable counters, then click **Save selection**.
5. Review the resulting bonus feats in the companion's **Bonus Feats/Abilities** group.

Selected customizations are native bonus-category feat Items on the companion, not on the owner. The module preserves their source UUIDs and does not create a second Action or Rule Element copy. A manual note is only slot bookkeeping; it is not a working effect.

### Grade, slots and advancement

- **Highest customization grade** in **Robot customization & modification slots** controls which catalog grades are offered. It does not advance the robot or grant grade feats.
- Apply the actual companion advancement Items from Companion Compendia manually. Burly, deft, specialization choices and their statistics remain under player/GM control.
- **Base modification slots** and **Slots from feats** are shown in **Robot customization & modification slots**. Exact feat slugs can also be configured in **Feat slot grants (JSON)**; an Item flag and a JSON rule do not stack on the same source.
- Slot overages, nonstandard grades, missing `requiresAny` prerequisites and repeatable overages are reported as warnings rather than a stricter module ban. Saved catalog selections are still applied; protected, manual and unavailable-source safeguards continue to apply.
- Reopen **Tech Pets** after changing feats or confirmed repeat counts, then apply the selection again.

Only unchanged module-generated Items with the right controller and control snapshot can be replaced or removed. Manual, edited, foreign and legacy Items are protected. A replacement is created before an old managed Item is deleted, and a temporarily missing source never causes an applied Item to be deleted.

## 3. Drone and Mechanic

### Link a drone

1. Choose **Drone** through the native SF2e exocortex class feature, or use a Mechanic Archetype drone and save its exocortex ChoiceSet. The module recognizes the granted Drone Item and the persisted ChoiceSet.
2. Create and link a separate robot `character` actor as described in the Robot Companions section. The owner and companion links must be reciprocal.
3. Drag the robot chassis onto that companion and apply the selection.
4. Open **Tech Pets → Mechanic: Exocortex**. The **Drone** section shows the linked companion and its available controls.

A standard linked Mechanic Archetype drone has **three commercial slots** in the default setup: one general robot modification slot plus two restricted Drone commercial slots. Changing **Base modification slots** changes the general part of that total. The two Drone slots can pay only for catalog commercial customizations, not higher grades or manual notes.

### Drone grade and customization slots

- The first applicable **Tactical Drone**, **Advanced Drone** or **Superior Drone** selection adds two slots of that grade: one from advancement and one from the feat.
- Repeating the same Drone upgrade does not add those two slots again. In particular, repeated Superior Drone never multiplies slots.
- Each repeatable **Commercial**, **Tactical**, **Advanced** or **Superior Customization** feat adds one slot of its grade per confirmed selection, up to three.
- Duplicate imports do not count as additional selections. Use **Companion sources and Pet → Confirmed selections**, click **Save confirmed selections**, then reopen **Tech Pets** and synchronize.
- Explicit slot rules and Item flags take priority over the calculated source slots and are not added a second time.
- The displayed drone grade is informational. Set **Highest customization grade** and apply the real advancement Items manually.

A GM may approve a nonstandard build. The module reports a warning instead of inventing a stricter gameplay prohibition, while permissions, duplicate protection and data-integrity checks still apply.

### Command and repair reminders

In **Mechanic: Exocortex → Drone**, save whether **Command** costs one or two actions. This is a reminder of the usual two or three drone actions; the module does not spend actions or command tokens.

After the required time or daily preparations, use **Restore drone HP after repair/preparations**. At 0 HP, **Complete 1-minute emergency reboot → 1 HP** is available. These buttons change HP only. They do not advance time, remove conditions or apply shutdown immunity. Control range, exclusive owner control, Desperate Repair, Killbot and critical specialization remain manual checks.

## 4. Familiars in SF2e and PF2e

### Create or link a familiar

1. Open **Open tools**, select the owner and choose **Familiars**.
2. Choose an existing native `familiar` actor without another master, or click **Create native familiar**.
3. Select **Master attribute used by the familiar** and click **Link / save attribute**. You need permission to edit both actors.
4. Click **Open familiar sheet**. The system calculates familiar statistics from the master; the module does not grant a familiar feat or duplicate that engine.

An active Pet profile prevents creating or linking a familiar through this module, and a linked familiar prevents activating a Pet profile. Existing conflicting data is preserved for manual resolution.

### SF2e 1.7.2 and newer

SF2e provides all **38 Tech Core familiar abilities** in `Compendium.sf2e.familiar-abilities`.

1. Open the native familiar sheet.
2. In **Abilities**, use **Browse**.
3. Select abilities and answer the native ChoiceSet prompts.
4. Save and reopen the sheet to confirm the selection.

SF2e owns selection, saving and native Rule Elements. Many native ability documents store prerequisites only in prose, so those requirements remain player/GM checks. The module does not add an SF2e inline ability editor, local daily synchronizer or custom Dailies preparation. It opens the native sheet and preserves existing embedded Items as legacy data; it does not mass-migrate or delete them.

If an old SF2e familiar still has a Dailies delegation flag, the native manager offers **Disconnect** only. Disconnecting restores the previous Dailies setting without preparing or deleting abilities. SF2e older than 1.7.2 is unsupported; update the system before installing 1.9.1. No module fallback is provided.

### PF2e

PF2e keeps the module's 38-entry `pf2e-familiar-abilities` pack and protected local workflow.

1. Open the familiar sheet and expand **Choose familiar abilities** in **Abilities**, or use the **Familiars** manager.
2. Search the catalog and select a daily set. Repeatable **Skilled** uses a numeric counter, and each saved copy is configured through its own native ChoiceSet.
3. Read prerequisites and the **Rule Elements** or **Manual effect** label for each entry.
4. Click **Save daily abilities**. Innate, manual, foreign and edited Items are protected and still count toward the limit.

The allowance is the highest recognized Familiar/Enhanced Familiar/Incredible Familiar limit of 2/4/6 or a positive native capacity, not their sum. An explicit allowance override takes priority. The module checks known prerequisites, capacity and duplicates; requirements that exist only in prose still need review.

With PF2e Dailies 4.23.1, close old preparation windows and use **Prepare in Dailies**, then complete preparation in Dailies. The local editor is hidden while connected. Repeatable **Skilled** entries use `skipUnique`, so multiple copies can be prepared while ordinary abilities remain unique. Use Dailies' normal rest workflow and **Disconnect Dailies integration** to return to the local editor. Other Dailies versions use the local editor. Dailies supports repeatable Skilled selection but does not automate every ability effect.

## 5. Pet profile

The Pet profile is a manual record, not a familiar actor.

1. Open **Tech Pets → Companion sources and Pet** for the owner.
2. Under **Pet: manual profile**, enter **Pet name** and enable **Active Pet (not a familiar)**.
3. Choose exactly two distinct abilities from the **Pet** category and click **Save Pet profile**.
4. Use **Rules and modifiers** for the Pet statistics and restrictions, then record those statistics on a separate sheet manually.

The profile creates no actor, feat, HP, AC, token, action or Rule Element. It does not grant the Pet feat. Natural abilities, replacement, retraining and the prohibition on Strikes remain manual. The module does not silently resolve a Pet/Familiar conflict.

Ordinary users see Pet-category choices. A GM additionally sees Familiar-category abilities in this Pet workflow; those extra choices are GM-only and still require an approved ruling. Devoted Pet Owner is a healing benefit, not a creature grant, and it does not bypass a robot's healing immunity.

To deactivate the profile, clear **Active Pet (not a familiar)** and save. To use a familiar instead, disable the Pet profile first or unlink the familiar after resolving the rules with the GM.

## 6. Minibots

Minibots use their own creature and equipment packs in both systems: `minibot-creature` with `minibots` in SF2e, and `pf2e-minibot-creature` with `pf2e-minibots` in PF2e. The creature has the **minibot** trait. The module supplies 25 equipment Items and the **Direct Minibot** action; Independent Obstructobot is not duplicated because the system already provides it.

1. Drag the Minibot creature into the world when you need an independent NPC statblock.
2. Add the appropriate minibot equipment to the creature or owner as the Item description requires.
3. Use the equipment's activation and native effects. **Direct Minibot** is a one-action manipulate action, once per hour, for a linked minibot.
4. Resolve commands, movement, battery use, targets and active descriptive effects through normal Foundry play.

Rule Elements automate supported passive values and toggle conditions. Bot-facing rules use `self:trait:minibot`, so a Firebot's resistance applies to the minibot rather than the owner. Bellbot Speeds work the same way. Owner-facing rules do not use that gate: Petbot adds its Stealth item bonus to the owner for Conceal an Object, and Beatbot applies its conditional Performance bonus and Stealth penalty to the owner.

A toggle or Rule Element does not perform the activation's narrated action. Read the full equipment description and turn expired toggles off manually.

## 7. Support and Robot Customizations

### Customizations

All 36 customizations are native bonus feats in `robot-customizations` or `pf2e-robot-customizations`. Their catalog labels distinguish native Rule Elements from manual effects.

- Passive examples include Aquatic Adaptation, Armored Plates, Climber, Flier, Burrower, Nightvision Sensors, Olfactory Receptors, Echolocation, Hardened Chassis and Speedster.
- Choice-driven entries keep their native ChoiceSet. For example, Armored Plates offers +1, or +2 for an actual Superior robot. Update the Item's choice when the robot advances.
- **Recharge** is an active customization with a native self-effect. The robot becomes clumsy 1 for 1 round; the battery interaction and action cost are still handled through the normal action workflow.
- Entries marked **Manual effect** supply rules text and a local document without an invented numerical effect.

Possessing a customization does not automate every active effect in its description. Slot cost, grade and known prerequisites inform slot accounting and warnings; overage, nonstandard grade and `requiresAny` problems do not block an otherwise valid saved catalog selection. The system and GM remain the authority for gameplay rulings.

### Support Benefits and advanced maneuvers

The chassis grants its Support Benefit action. At Advanced or Superior grade it also grants the chassis's advanced maneuver.

- **Tank Support** and **Powerful Support** have Effect Items that are applied to the owner manually and toggled while active. Tank Support adds its circumstance bonus to the next qualifying Strike; Powerful Support adds its selected persistent bleed dice while its toggle is active. Reach, qualifying targets and burly/deft choice remain manual.
- Agile, Imitator and Surveillance Support Benefits remain action descriptions. Resolve their movement, positioning, off-guard, dazzled and flanking effects with Foundry's normal tools.
- The five advanced maneuvers are **Surgical Strike**, **Disturbing Display**, **Hydraulic Flipper**, **Blinding Spotlight** and **Ram Slam**. Their Strikes, Demoralize attempts, movement, durations and conditions are not executed automatically.

Click an action to send it to chat or use the native action button. A standalone `*` in a module action description marks a part that requires manual resolution.

## 8. Mechanic and Exocortex

Open **Tech Pets → Mechanic: Exocortex** on a mechanic character. First choose the exocortex through the native class feature. The panel recognizes owned Drone, Mine and Turret variants, including multiple legitimately obtained variants. It does not grant a class, dedication, feat or extra exocortex. **Add missing native actions to my sheet** imports only eligible Modify, Deploy Mine, Detonate Mine, Deploy Turret, Reposition Exocortex and Synchronized Step actions without duplicates.

### Mines

1. Read **Carry capacity**, **Prepared / carried**, **Base damage**, **Burst radius** and **Smart Mine maximum excluded targets**. These values are calculated from the mechanic's level, Intelligence and owned features.
2. Use **Daily preparations: replace mines** only after daily preparations. All unused mines, including deployed ones, expire and are replaced. **Craft up to 2 mines (10 minutes)** records crafting after the required time; it does not advance the clock.
3. Enter an optional **Mine label**, choose a damage type and click **Place mine (1 action)**. Choose a point on the current scene level; Escape or right-click cancels. An active GM handles actor/token creation. A mine is spent only after its token is created.
4. Open a deployed mine from the list to enable Targeting Mine, damage customization and other owned mod toggles. The selected sheet damage type is remembered; an explicit fire/piercing/healing choice in the manager overrides it.
5. To detonate, confirm the action or reaction, range, trigger and active mods, then click **Detonate mine**. The module rolls the native SF2e damage or healing action and removes the mine actor/token after the roll resolves. A failed or cancelled roll leaves the mine recorded.
6. Use **Collect all deployed mines** to return them to the carried count. Collection costs 1 action and preserves an excess over capacity; resolve that excess manually.

Deployed mines do not occupy carried slots. Smart Mine exclusions, targets, saves, reactions, forced movement, conditions and durations remain manual. Healing Mines and Impressive Healing Mines use the progression of the owned features. Conditional notes for Critical Explosion, Maneuvering Mines and Debilitating Exocortex are reminders, not automatic conditions.

With **PF2e Summons Assistant** active, placement clones its Mine actor source and preserves its inherited actions. Native PSA Mine summons are added to the ledger once their summoner is known. Use either the PSA summon or the Tech Pets placement button for a deployment, not both. With PSA, the native Detonate Mine Item is enhanced in place; without PSA, Tech Pets creates its own detonation action. No third-party pack or artwork is redistributed.

### Turret

1. Click **Create turret statblock**. This creates one persistent hazard actor owned by the mechanic. Custom actor and token art is remembered for later placements.
2. Use **Deploy turret within 30 ft (1 action)** and choose a point. **Recall turret (1 action)** removes the token but preserves the actor and its HP. At 0 HP the turret returns to storage.
3. Edit **Current HP** if needed. **Daily preparations: restore turret HP** requires confirmation. At the end of the owner's active combat turn, **End of my turn: recover 5 HP while stored** can be used once for that turn.
4. Choose one of six arrays: Chaingun, Disintegrator, Laser Beam, Thunderclap, Volt Thrower or Zero Emitter. **Save array (10 minutes, or Shift Array)** updates the generated weapon; the panel does not apply a mod's duration.
5. With **Expansive Array**, explicitly choose up to two additional arrays per owned feat, maximum four: Mental, Poison, Vitality and Void.
6. Deploy the turret before using **Turret Strike: no MAP**, **Turret Strike: second attack** or **Turret Strike: third attack**. The separate weapon on the mechanic uses native proficiency, grade/upgrades, damage and shared MAP without ammunition.

Range, cover, visibility and target-dependent modifiers must be checked manually from the turret's square. Use the weapon's normal damage button and **Pinpoint Shot** toggle. The turret actor's **Turret Operation** action mirrors the toggles; values and suboptions synchronize in both directions. A broken turret cannot Strike.

Level, Intelligence, mechanic class DC and owned feats drive generated statistics and actions. Synchronization updates controlled fields and supported damage bonuses, while manual edits to controlled fields and Items are protected. Grade, runes and equipped state remain manual. Placement and recall do not spend character actions automatically.

### Mechanic and archetype boundaries

The panel distinguishes a full mechanic from **Mechanic Dedication**. Dedication alone does not unlock Modify. Mobile Exocortex, Remote Mods, Enduring Mods, Manifold Mods and Instant Mods appear as eligibility, range or reminder information; the archetype Remote Mods range does not gain the full mechanic's level-15 increase. Apply mods, durations, daily targets and once-per-round limits through the normal rules workflow.

PF2e exocortex tools require active SF2e Anachronism. The module does not invent mechanic features when it is absent.

## 9. Additional tools and integrations

### Tools home and catalogs

- **Open tools** selects the actor and opens **Tech Pets** or **Familiars**.
- **Primary actions** contains synchronization, companion sources, familiar and exocortex entry points.
- **Robot customization & modification slots** contains robot links, chassis setup, grade and slots.
- **Reference & advanced tools** contains the Companion Compendia pack browser, tracked familiar abilities and slot configuration.
- **Robot Customizations (Tech Core)** and **Robot Chassis (Tech Core)** are searchable reference catalogs. **Open local document** opens the exact source Item. Chassis are installed by drag-and-drop, not by a catalog selection button.
- **SF2e Compendia from Companion Compendia** opens the dependency packs for the active system when they are available.

### Companion sources and Pet

**Companion sources and Pet** shows recognized Familiar, Enhanced Familiar, Incredible Familiar, Pet, Drone, Drone grade, Customization and Devoted Pet Owner sources. It distinguishes grants, upgrades and care feats, and opens owned or exact native source Items. It does not grant feats, retrain a character or check every prerequisite.

Use **Confirmed selections** only for repeatable Customization feats actually taken multiple times. Duplicate imports are not extra selections. Save the counts, reopen the affected manager and synchronize.

### Dailies, Babele and Summons Assistant

- **PF2e Dailies 4.23.1** is an optional PF2e familiar-preparation adapter. It uses Dailies' public registration API and changes only this owner's standard familiar daily set while connected.
- **Babele** is optional for Russian names and descriptions in native compendium browsing. Module catalogs, local source previews and newly generated Items use built-in localization without it. IDs, slugs, UUIDs and rule keys are never translated.
- **PF2e Summons Assistant 2.20.6+** is recommended for the native Mine source and summon workflow. It is not required for the generated Mine fallback.

Interface text follows the client language. The guide pack deliberately contains separate EN and RU entries; already imported world documents are not translated automatically.

## 10. Automation, GM decisions and manual resolution

### What the system does

PF2e/SF2e calculates actor statistics, proficiency, native attacks and damage, conditions and other supported Rule Element behavior. The native familiar sheet owns SF2e familiar selection and ChoiceSet saving. Use native action and damage buttons for system-resolved rolls.

### What the module does

- Applies the selected chassis, Support, advanced maneuver and customization source Items to the correct companion.
- Keeps synchronization idempotent for one controller/companion and avoids duplicate source Items.
- Calculates modification capacity from base slots, feats, Drone grade slots and confirmed repeat counts.
- Preserves permissions, source UUIDs, valid ChoiceSet values and protected manual or edited Items.
- Tracks Pet profile data without creating a creature.
- Records exocortex mine counts and deployment state, creates/recalls device tokens, synchronizes controlled device statistics, and rolls supported mine/turret actions.

### What remains manual

The module does not spend actions or reactions, choose targets, measure range, judge cover or visibility, apply saves, force movement, apply every condition, advance time, grant feats, advance companion grade, or resolve every active effect in a description. Support Benefits, advanced maneuvers, many customizations, Minibot activations and exocortex mods require normal Foundry tools and GM adjudication.

A `*` in a module action description marks a manual-resolution part. A clickable condition or damage roll is a tool for resolution, not a promise that the module applies the result automatically.

### Warnings are not new rules

Slot overages, nonstandard grades, missing `requiresAny` prerequisites and repeatable overages are warnings rather than a stricter module prohibition. The GM can approve nonstandard gameplay. The module still enforces Foundry permissions, protects user data, prevents duplicate managed Items and refuses to overwrite manual edits.

For device bookkeeping, use one controlling client. Operations are queued for that client and owner, but simultaneous edits from different clients are not transaction-locked.

## 11. FAQ, troubleshooting and upgrading

### Why does my drone show a different number of slots?

Check that the mechanic and robot links are reciprocal and that the Drone feature or saved exocortex ChoiceSet is recognized. The default total is one general commercial slot plus two Drone commercial slots. A changed **Base modification slots** value, explicit JSON rule or Item flag changes the calculation. Duplicate imports do not add slots. Open **Companion sources and Pet**, confirm real repeat counts, save, reopen **Tech Pets** and apply the selection again.

### How do I refresh slots after changing feats?

Save **Confirmed selections** in **Companion sources and Pet**, reopen **Tech Pets**, and click **Apply selected rules to companion**. If you changed advancement Items, also update **Highest customization grade** and the robot's native advancement manually.

### Why is an ability or customization not automatic?

Open its local document and read the **Rule Elements** or **Manual effect** label. A manual entry has no invented numerical effect. A missing source also leaves the selection recorded without deleting an already applied Item. Check notifications for capacity, prerequisites, protected Items or unavailable sources.

### What is module content and what is system content?

Robot chassis, robot customizations, Support, advanced maneuvers and Minibots come from this module's packs. SF2e 1.7.2+ familiar abilities come from `Compendium.sf2e.familiar-abilities`. PF2e familiar abilities remain in the module's `pf2e-familiar-abilities` pack. Native actor statistics and familiar calculations remain system behavior.

### Why does SF2e open the native familiar sheet?

SF2e 1.7.2+ supplies the 38 native abilities and owns their selection workflow. The module intentionally does not provide an SF2e replacement editor or daily synchronizer. Older SF2e versions are unsupported and have no module fallback.

### How do I avoid duplicate Items?

Use the module's selection and synchronization workflow instead of repeatedly dragging the same source. Exact native copies and source UUIDs are recognized where supported. Manually added or edited Items are protected rather than adopted or deleted. Review protected copies before making a deliberate replacement.

### How do I restore Dailies integration?

Use PF2e and Dailies 4.23.1, own both linked actors, close old preparation windows, and reconnect from **Choose familiar abilities**. If temporary abilities from the standard Dailies set remain, complete Dailies' normal rest workflow before connecting. Disconnect restores the local editor without deleting familiar Items. An old SF2e delegation offers only **Disconnect**.

### How should I update from 1.9.0 to 1.9.1?

1. Back up the world and module folder, then replace the whole module folder and reload.
2. Update SF2e to 1.7.2+ before installing 1.9.1; older versions are unsupported.
3. Do not mass-delete old familiar Items. Existing embedded Items are legacy and are not auto-migrated; compare them manually with the native entries.
4. Reopen each robot's **Robot customizations** and save the current selection once. Review any protected legacy Item rather than deleting it in bulk.
5. Recheck drone links, grade, confirmed repeat counts and exocortex devices. Device records and protected manual edits are preserved.
6. Open the new guide pack and use a copy of the world for the first play test.

### What if a window, pack or action does not work?

Confirm the module and required system are enabled, the dependency versions are correct, and you can edit the selected actors. Reload after updating modules. Check **Reference & advanced tools** for missing Companion Compendia packs, and use **Open local document** to distinguish a missing source from a manual effect. Open the browser console with F12 when reporting a problem, and include the Foundry, system and module versions plus the exact steps.
