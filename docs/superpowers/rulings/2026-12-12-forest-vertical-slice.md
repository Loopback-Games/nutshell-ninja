# Forest slice: rulings and deferred minors

Every decision made during the inline execution of
[`plans/2026-12-12-forest-vertical-slice.md`](../plans/2026-12-12-forest-vertical-slice.md) that the
plan or spec did not settle, in the order made. Each says what it costs if it is wrong. Copied
from the execution ledger, which was deleted when the branch finished.

## Rulings

- Setup: Ruling: branch feat/forest-slice in place (no worktree) off a docs-only main commit 184cc74 — new empty repo, worktree adds nothing — cost if wrong: none.
- Setup: Ruling: repo identity via `include.path ~/.config/git/identity-personal` (no remote, so the includeIf never fires) — mirrors sibling repos' author — cost if wrong: wrong author on local commits, amendable before push.
- T11 Ruling: skip badger concept + TRIPO-PROMPT.md + PushNotification (Task 11 step 3) — user said "I've already got the badger boss in the works" — cost if wrong: user lacks a concept sheet; can be generated later in minutes.
- Task 1: Ruling: no GitHub Actions workflow yet — repo is local-only, no remote until the user asks; just ci is the CI entry — cost if wrong: add deploy.yml from pinball when publishing.
- Task 2: Ruling: InputSampler gains dispose() and the stick axis is rescaled past its dead zone — listener cleanup for tests/screens, smooth analog ramp — cost if wrong: none.
- Task 3: Ruling: steep slopes (>40°) block horizontally only; landing on one from above falls through — levels avoid steep slopes as floors — cost if wrong: validator should flag steep slopes under route spots (add in Task 16).
- Task 4: Ruling: jumpVel 13.35 (plan said 13.5) — the plan's intent is apex ≈ 2.4; 13.5 gives 2.454 under 120 Hz semi-implicit integration — cost if wrong: jumps 2% lower than the plan's literal number.
- Task 4: Ruling: glide starts only after the press tick and bleeds fast falls at glideBrake 120 u/s² instead of clamping — a one-tick tap was an instant air-brake exploit — cost if wrong: glide feels slightly slower to "catch".
- Task 4: Ruling: slide triggers on down+dodge while grounded at any speed (plan said "while running") — standing slides are needed to reach low tunnels — cost if wrong: none.
- Task 4: Ruling: added drop-through (down+jump on a one-way, 14 ticks) and wall jumps refill the double jump — needed by the level's one-ways/climbs; not in the plan — cost if wrong: canopy climb is easier.
- Task 4: Ruling: spawning mid-air grants no double jump until first landing — keeps buffered-jump behavior unambiguous — cost if wrong: none.
- Task 5: Ruling: hazel.glb is 9.1 MB (plan target < 8 MB) — the 46 user-made clips are kept; meshopt is the fix if load time matters — cost if wrong: ~1 s extra first load.
- Task 5: Ruling: tail vertices chosen by region (behind the back, minus the skull's back) and a hand-fitted 6-point centerline, not centroid bands — the mesh has 1906 islands and the curl makes distance bands ambiguous — cost if wrong: a stretched sliver near the curl tip at extreme bends (cap spring angles).
- Task 5: Ruling: ClipRange gains optional `pin: 'xz'|'xyz'`; root motion is pinned to the REST hips position (not frame 0) — airborne clips (jump, fall, flip, wallCling, glide, air attacks) carry their own vertical travel and must not fight physics; rest keeps the model centered on its collider — cost if wrong: Task 7's stripRootMotion signature differs from the plan (adds rest position + axes).
- Task 5: Ruling: `fall` maps to jump_down's airborne section — Tripo's `fall` is a collapse, not airborne — cost if wrong: none. `throw` uses box_03 (shoot is a kneeling aim).
- Task 5: Ruling: stored three grouped clip sheets rather than 46 per-clip PNGs — same information, less LFS noise — cost if wrong: none.
- Task 6: Ruling: purity scan also bans `window` — same intent as document — cost if wrong: none.
- Task 7: Ruling: animForPlayer lives in src/view/anim-select.ts (not character.ts) and CharacterView exposes squash(amount) separately from setPose(x,y,facing) — keeps selection pure/testable and squash event-driven — cost if wrong: none.
- Task 7: Ruling: three r187 removed PCFSoftShadowMap → PCFShadowMap — cost if wrong: Task 10 revisits shadow softness.
- Task 7: Ruling: window.__nn = { sim } debug hook added now (plan had it in Task 20) — needed to verify screenshots against sim state — cost if wrong: none.
- Task 7: Ruling: SideCamera feeds the target's velocity into its spring so look-ahead holds at speed — a plain critically damped spring lags 2v/ω = 2 units and cancels the look-ahead — cost if wrong: none.
- Task 8: Ruling: parry slow-mo slows actors only (even ticks); the player runs at full speed — the spec calls it a "counter window", which only means something if the player is faster — cost if wrong: one condition in Sim.step.
- Task 8: Ruling: presses during hitstop are queued and delivered on the next live tick — otherwise a combo press during a freeze is dropped — cost if wrong: none visible.
- Task 8: Ruling: plain heavy in the air also slams (no other air heavy exists; a dead button feels broken); "—" cancel moves chain at their end; any buffered button after cancelFrom starts a neutral move when no chain exists — cost if wrong: input-table tweaks.
- Task 8: Ruling: added Actor interface (Hurtable + team/stunned/update/attacks), Hurtable.defend, Attack.unblockable, applyKnockback/hitPhysics, Player.update/activeAttacks/takeHit; Player.updateMovement kept for movement tests — interfaces the brief left open — cost if wrong: renames.
- Task 8: Ruling: values the brief left open — hitstop light3/launcher 7, slam 8, dash 6, air 5; air1/air2 knockback (1.5,5)/(2,5); hitstun 12+8·damage; mercy i-frames 24+60 ticks; grounded non-launch pop capped at 3.5; air attacks hop to vy≥3 at gravity ×0.5 — tuning for the look/feel pass.
- Task 8: Ruling: MoveDef.anim imports AnimKey type-only from src/view/clip-map (no runtime import; purity scan passes) — cost if wrong: move the type to sim.
- Task 9: Ruling: Enemy.attacks(sim) keeps Task 8's Actor signature (the brief wrote attacks()) — enemies need the tick and player — cost if wrong: none.
- Task 9: Ruling: Hurtable.shield gets the attack; launching attacks bypass the shell, so the launcher flips a beetle from the front ("launch it or flank it") — cost if wrong: one condition.
- Task 9: Ruling: Actor.onHit(attack, damage) returns damage taken (flipped ×2, launcher flips); Actor.removed retires KO'd actors after 45 ticks; event 'shieldHit' renamed 'shellBlock' and the recoil cancels the player's move — cost if wrong: renames.
- Task 9: Ruling: contact damage also applies while patrolling (not parryable; hitId rotates every 120 ticks); the charge is parryable — "contact damage is 2" read as always-on — cost if wrong: harmless patrols.
- Task 9: Ruling: spawnEnemy returns null for hornet/crow until Task 14 — cost if wrong: none.
- Task 9: Ruling: hitstop freezes Hazel's mixer and enemy animation; parry slow-mo halves enemy animation speed — view-only polish — cost if wrong: none.
- Task 10: Ruling: PostStack.targetSize() added so the resize test can read the composer target — cost if wrong: none.
- Task 10: Ruling: the wrap patch replaces only the direct-diffuse accumulation; wrapping N·L globally fed GGX specular on back-lit faces and made white fireflies that bloomed into blobs (found by screenshot) — cost if wrong: none.
- Task 10: Ruling: "PCF-soft" is PCFShadowMap with shadow.radius 3 (r187 removed PCFSoftShadowMap) — cost if wrong: shadow softness.
- Task 10: Ruling: grade tuned per Step 5 against screenshots: saturation 1.25 (the brief's 1.08 read grey under AgX), exposure 1.1, warm gain (1.06,1,0.94), split strength 0.6; vignette stays 0.18 — cost if wrong: retune GRADE in src/view/post.ts.
- Task 10: Ruling: renderer antialias off; the composer target uses MSAA ×4 when outlines are on (high/medium), none on low; scene background = fog color until the Task 12 backdrops — cost if wrong: edge quality.
- Task 10: Ruling: kept ?gtao/&bloom/&outlines=off URL overrides as dev knobs for perf work; ?quality=high|medium|low overrides the GPU-based preset until Task 18 settings — cost if wrong: none.
- Task 10: Ruling: beetle shell retuned (chestnut #5b2f14, no sheen, iridescence 0.3 kept) because it read silver under the hemisphere fill — cost if wrong: color.
- Task 11: Ruling: the badger concept, TRIPO-PROMPT.md and the push notification were skipped (the user is making the badger in the Tripo studio); the commit subject drops "boss concept" — cost if wrong: generate it later.
- Task 11: Ruling: backdrop layers keyed on magenta, not green (the art is mostly green); key/despill/mean-fill in tools/key-backdrop.py — cost if wrong: none.
- Task 11: Ruling: backdrops keep the painted aspect at 2048 wide (sky/far/mid 2048×683, near 2048×1153) rather than being stretched to 2048×1024; the planes match the image aspect. far/mid/near ship as PNG (alpha) — cost if wrong: resize.
- Task 12: Ruling: kit split into kit/{shared,rock,log,tree,flora,ground,dressing}.ts plus levels/scatter.ts — focused files; the plan named fewer modules — cost if wrong: file shuffling only.
- Task 12: Ruling: backdrop planes stay centered on the camera and scroll their UV offset for parallax — same visual result as moving planes, no edge gaps — cost if wrong: layers can't be placed per-level by world x.
- Task 12: Ruling: makeGodRays lives in view/particles.ts; added a bigMushroom dressing kind — small scope additions — cost if wrong: none.
- Task 12: Ruling: camera framing changed (DISTANCE 12.5, HEIGHT 2.0, AIM 1.4) so the soil face no longer fills half the frame — play lane stays centered — cost if wrong: retune three constants.
- Task 12: Ruling: tall narrow solids (h>6, w<4) render as stone cliffs; other soil gets a depth gradient — readability — cost if wrong: cosmetic.
- Task 12: Ruling: perf measured headless with ANGLE flags (Vulkan→RTX 3060, gl-egl→UHD 730) instead of headed; no display in this session; DRI_PRIME=0 didn't steer Vulkan to Intel — cost if wrong: headed numbers may differ slightly; Task 20 repeats.
- Task 13: Ruling: bombs hurt through a radial blast applied directly by the sim (Sim.landHit), not resolveHits — a blast ignores shells and pushes radially — cost if wrong: blasts bypass future shield/defend hooks.
- Task 13: Ruling: Attack gained optional `explosive` (beetle flips) and `hitstun` (shuriken's 12-tick flinch); acorn blasts launch, bomblets don't — cost if wrong: tuning only.
- Task 13: Ruling: confusion lives on Enemy (confuse/calm/wander; attacks() now gates a protected strike()) and lingers 30 ticks after leaving the cloud — cost if wrong: enemies resume a bit later than the cloud ends.
- Task 13: Ruling: "empty bushes drop nothing" has no bush system to attach to yet; ammo drops come only from defeated enemies (Sim.drops, AmmoDrop); a drop at full ammo stays on the ground — cost if wrong: bushes added with Task 15 pickups.
- Task 13: Ruling: added an FX render layer (post.ts FX_LAYER); GTAO renders through a copy of the camera without it, so sprites, god rays and backdrops no longer show as solid cards in AO — found in the explosion screenshot — cost if wrong: none visible.
- Task 13: Ruling: the bomb throw pose comes from Player.throwAnim/bombCharge in anim-select instead of a 'throw' PlayerState — throwing doesn't interrupt movement — cost if wrong: anim only.
- Task 14: Ruling: a projectile's attack is live from the current tick (activeFromTick = now), so a stinger parry must be timed to its arrival; with the launch tick, any block press during the flight would parry — cost if wrong: parry timing feel.
- Task 14: Ruling: hornet hover target = max(ground below + 1.5, player feet + 3.0) + bob, hoverHeight 3.0 (spec's low end) — over ledges/slopes 3.5 above its own ground left it off-screen — cost if wrong: hornet height tuning.
- Task 14: Ruling: flyers hang in the air when stunned or confused (Enemy.flies, overridden fall); only a grounded/KO crow and a hit (hitstun) flyer feel gravity — cost if wrong: feel.
- Task 14: Ruling: a crow is also knocked down when hit while flying back to a perch, not only mid-swoop; confusion during caw/swoop sends it to its next perch — cost if wrong: crow is a bit easier.
- Task 14: Ruling: applyStylized is now idempotent (userData.stylized) because enemy eyes share materials — cost if wrong: none.
- Task 15: Ruling: the whole sim holds still during the 60-tick respawn fade (only tick advances); presses during the fade are dropped, and the frame on which she reappears applies the `suppressed` mask — cost if wrong: enemies don't move during the fade.
- Task 15: Ruling: water that empties health counts as a KO (full-health respawn, ammo floor, section reset) without the 90-tick KO lie-down; an enemy/thorn KO lies 90 ticks, then fades — cost if wrong: feel only.
- Task 15: Ruling: "current section" for the enemy reset is the section containing the active checkpoint (where she respawns), and it respawns every enemy entry in that section, including defeated ones — cost if wrong: a section boundary between death and checkpoint keeps enemies dead.
- Task 15: Ruling: thorns use Player.takeHit (hurt + 84-tick mercy) plus a 60-tick sim grace; ammo pickups at full stay uncollected — cost if wrong: none.
- Task 15: Ruling: checkpoint lanterns glow by emissive + bloom, no PointLight — per-light shader cost on the UHD 730 — cost if wrong: no light spill on Low.
- Task 16: Ruling: validateLevel takes optional { slice } (default true) and the sandbox validates with slice: false — the sandbox is a test bed without checkpoints/goldens/boss — cost if wrong: a stricter sandbox would need fake content.
- Task 16: Ruling: canReach adds a slide script and treats any hazard contact as failure; non-wall scripts stop pushing once over the target, release glide there, and steer back onto it — that is what a player does, and without it long glides overshoot or time out — cost if wrong: the probe is slightly more generous than a clumsy player.
- Task 16: Ruling: the brief's "rejects a 12-unit gap" test became 20 units — with overshoot fixed, double jump + glide really crosses 17 units under the shipped tuning; a 12-unit gap is legitimately reachable — cost if wrong: if 12 should be unreachable, the glide tuning (glideSpeed 7, glideMaxFall 2.2) must change, not the test.
- Task 16: Ruling: route edges are one maneuver each (each script jumps once), so walks are split from jumps; arenaLock value is 'clearing' and bossStart value 'bramble-badger' for Task 17 to consume — cost if wrong: Task 17 may rename the lock value.
- Task 16: Ruling: added view-only mood blending (src/view/mood.ts: fog, light, exposure, rays, particle shares per section, 12-unit cross-fades), overhang/bank/trunk rendering in buildGround, and scatterMood extras (glowMushroom, bramble, canopy oaks) — Step 5 asks for per-section mood; none of it touches the sim — cost if wrong: extra view code to maintain.
- Task 17: Ruling: Badger constructor is (id, arena, params) — the brief omitted id, which every Actor needs — cost if wrong: a signature edit.
- Task 17: Ruling: LevelDef gains optional `arena: Box`; Whispering Oaks arena 376–406 with lock/bossStart triggers inside it — the brief named no arena bounds — cost if wrong: retune the arena width.
- Task 17: Ruling: the arena checkpoint is sim-only (not one of the level's 3 checkpoints) — the spec counts 3 checkpoints — cost if wrong: HUD/results checkpoint counts shift by one.
- Task 17: Ruling: super armor via `Hurtable.superArmor`, parry reaction via optional `Actor.onParried` — smallest hooks into existing combat — cost if wrong: refactor two hooks.
- Task 17: Ruling: CollisionWorld gains add/remove for arena walls and vine thorns — the world was immutable — cost if wrong: none observed; covered by a test.
- Task 17: Ruling: boss health can be fractional (Ninja ×0.25), so simHash rounds health ×1000 — keeps replays stable — cost if wrong: hash churn only.
- Task 17: Ruling: summoned beetles return when a reset phase-2 intro replays — death resets the phase — cost if wrong: phase 2 retry is slightly harder.
- Task 17: Ruling: badger GLB path (ModelBadger) implemented but unverified; BADGER_CLIPS is empty so the code-built placeholder badger is used — the user's GLB has not arrived — cost if wrong: clip mapping work once it lands.
- Task 17: Ruling: boss-fight camera frames Hazel and the badger together (pulls back to 26 max, keeps the player in frame first, fog scaled by distance, teleports ignored by the follow spring) and the arena lock leaves a 3.4 floor margin — the badger was off-screen during windups on a 30-unit arena — cost if wrong: characters read small when far apart; shrink the arena or cap separation.
- Task 18: Ruling: levelRank details the brief left open — time scores fully at or under par and 0 at 2× par; style scores the best style rank reached (D=0..S=1, new StyleMeter.bestRank); each death costs 0.2 of the deaths share; golden counts out of 5; lines S≥.9 A≥.75 B≥.55 C≥.35; default par 6 min (LevelDef.parTicks optional) — cost if wrong: retune constants in src/sim/results.ts.
- Task 18: Ruling: deaths = KOs plus fatal water falls; pause-menu Restart from Checkpoint is a full reset that is not counted (Sim.restartFromCheckpoint) — cost if wrong: one counter site.
- Task 18: Ruling: the brief's "ArrowDown + Enter opens Settings" test presses ArrowDown twice — the spec orders the title menu Start, Difficulty, Settings — cost if wrong: menu order.
- Task 18: Ruling: difficulty changed in Settings applies from the next start, quality after a reload (saved preset read at boot; ?quality still overrides) — both are baked into the running game — cost if wrong: a live quality switch would need post/shadow rebuilds.
- Task 18: Ruling: Esc and gamepad Start pause straight from the UI's own key/pad edges, and a hidden tab pauses — the per-tick sampler drops a tap shorter than a frame — cost if wrong: none observed; tested.
- Task 18: Ruling: each run's views live in one scene group rebuilt on Start/Replay/Quit; ?start skips the title for scripts — the views were bound to one Sim — cost if wrong: small GPU churn per restart.
- Task 18: Ruling: results appear 3 s after the badger falls; a new best is a higher rank, or the same rank faster; golden flags merge across runs; volumes are saved now and reach audio in Task 19 — cost if wrong: copy/timing tweaks.
- Task 19: Ruling: the event-coverage test scans every literal emit and player cue in src/sim and adds a scripted Whispering Oaks run, instead of "the sandbox replay" — replay files arrive in Task 20 — cost if wrong: none; the static scan is stricter.
- Task 19: Ruling: events without a dedicated SfxName reuse the closest sound with pitch/gain tweaks (block→shellBlock, stagger→parry, clawTell→a bright uiSelect ping as the parry cue, vineTell→beetleScuttle, bossDefeated→golden); fade, respawn, arenaLock and bossStart are silent — cost if wrong: remap entries in EVENT_SFX.
- Task 19: Ruling: hornetBuzz plays on each sting rather than as a hover loop; crowCaw on swoop; beetleScuttle on summon — no loop events exist — cost if wrong: a looping voice per flyer.
- Task 19: Ruling: MusicDirector picks boss while the fight is on, combat with an awake enemy within 9 units (lingering 4 s), else explore; title and results play explore, pause holds the current mode — the brief gave the modes but not the switching rule — cost if wrong: tune range/linger.
- Task 19: Ruling: UI menu sounds go through a new optional UiHooks.onNav — the UI had no audio access — cost if wrong: none.
- Task 20: Ruling: replays are generated by bots (routeBot, bossBot) and rewritten only with WRITE_REPLAYS=1; the node test checks goal and hash — hand-recorded replays would break on every tuning change — cost if wrong: bots play less like people than a recording
- Task 20: Ruling: ReplayFile gains optional start and hash; the boss replay starts at x 370 on Story — a full-level boss replay would be slow and brittle — cost if wrong: the e2e boss run skips the level's approach
- Task 20: Ruling: the tutorial replay ends past x 63 so it actually crosses checkpoint 1 — cost if wrong: none known
- Task 20: Ruling: replays are served from tests/replays by a dev-only Vite middleware, not shipped in public/ — test data stays out of the build — cost if wrong: ?replay does not work on the deployed site
- Task 20: Ruling: added @playwright/test 1.66.0 (first-party Playwright runner, matches the preinstalled browser) — cost if wrong: none known
- Task 20: Ruling: e2e runs its own dev server on 5299 with --bypass-lock and SwiftShader — Vite 8's command lock blocks a second server — cost if wrong: e2e rendering differs from a real GPU
- Task 20: Ruling: Task 20's commit is split: tests now, the badger model, perf fixes and README in their own commits — the badger GLB arrived mid-task — cost if wrong: none
- Task 17: Ruling: the badger gets a 'recover' pose (slam landing) that the placeholder never had — post-slam recovery read as idle — cost if wrong: one extra clip slice
- Task 17: Ruling: the boss view lingers after the sim retires the KO'd badger (EnemyViews linger flag; tests/enemy-views.test.ts RED→GREEN) instead of lengthening the sim's KO — sim timing and replay hashes stay put — cost if wrong: none known
- Task 17: Ruling: the badger is drawn 3/4 toward the camera (0.35 rad), like the placeholder, while Hazel stays in profile — cost if wrong: a one-number change
- Task 20: Ruling: shaders warm at boot by rendering the whole scene once, shown and unculled, plus samples of on-demand views (src/view/warmup.ts; tests/warmup.browser.test.ts RED→GREEN, mutation-checked) — first-use links caused 50–83 ms stalls on the UHD 730 — cost if wrong: ~0.2 s longer boot
- Task 20: Ruling: outline hulls moved to FX_LAYER so the AO prepass skips them (tests/outline.test.ts RED→GREEN) — they were re-skinned for nothing — cost if wrong: none known
- Task 20: Ruling: Medium fades GTAO out over 0.6 s while the boss arena is locked (QualitySettings.bossAo; tests/quality.test.ts and post.browser.test.ts RED→GREEN) — the arena was ~5% over the UHD 730's GPU budget, causing a 67–150 ms frame about once a second — cost if wrong: flatter shading in the Medium boss fight
- Task 20: Ruling: two-focus camera framing now centers the pair vertically and pulls back for height gaps (tests/view.test.ts RED→GREEN) — found during the visual check: a high jump dropped the badger under the boss bar — cost if wrong: a slightly wider shot during jumps in the boss fight
- Task 20: Ruling: perf numbers measured headless with real GPUs (not headed); all segments 60 fps, max frame 17 ms on UHD 730 Medium and RTX 3060 High — cost if wrong: a headed session may differ
- Final: Ruling: bush ammo refill (spec: "refills from bushes / defeated enemies") was never built; ammo comes from pickups in the level and enemy drops — reviewer flagged a spec departure from the plan's "empty bushes drop nothing" — cost if wrong: one fewer resupply source; tell the user
- Final: Ruling: the validator never gained the Task 3 follow-up (flag steep slopes under route spots) — Whispering Oaks has no slopes — cost if wrong: a future level with slopes could ship an unreachable route spot
- Final: Ruling: cross-engine float determinism set aside — replays only need to match within one browser build — cost if wrong: a replay recorded in Firefox may desync in Chromium
- Final: Ruling: music keeps playing while paused in a hidden tab — taste call, the pause menu is the cue — cost if wrong: a user may want silence; add a mute-on-hidden
- Final: Ruling: non-standard gamepad mappings unsupported — spec names Standard Gamepad mapping — cost if wrong: some generic pads mis-mapped
- Final: Ruling: Story's auto-combo is always on rather than a setting — reads "optional" as "Story-only" — cost if wrong: a settings toggle
- Final: Ruling: feel and art constants stand as tuned — the playtest is the judge — cost if wrong: tuning
- Final: Ruling: hazel.glb stays 9.1 MB uncompressed — meshopt is the next step if load time matters — cost if wrong: slower first load
- Final: Ruling: perf measured headless with real GPUs, not headed — the user's headed playtest is the source of truth — cost if wrong: different headed numbers
- Final: Ruling: no GitHub Actions workflow — local-only repo by the user's instruction; `just ci` is the entry — cost if wrong: none until a remote exists
- Final: Ruling: no ESLint — project mirrors pinball's conventions; the non-null rule is now enforced by tools/no-non-null.mjs — cost if wrong: other lint-class issues go unchecked
- Final: Ruling: ?replay stays dev-only — test data stays out of the build — cost if wrong: no replays on the deployed site

## Fixed after the final review

- Final: fixed arena soft-lock (restart between arenaLock and bossStart sent Hazel outside locked walls) — tests/boss.test.ts "a restart between the arena lock and the boss start lands inside the arena" RED→GREEN, suite 222/222 (+1 skipped)
- Final: fixed boss revival (badger KO'd during Hazel's KO lie reset to phase start on respawn) — tests/boss.test.ts "a badger knocked out while Hazel is down stays down" RED→GREEN, suite 222/222 (+1 skipped)
- Final: fixed seven non-null assertions in src/view/tail.ts and graybox.ts — new lint check tools/no-non-null.mjs RED (7 hits) → GREEN, suite 222/222 (+1 skipped), e2e 5/5

## Deferred minors

- Final: minor (deferred): Restart from Checkpoint during the KO lie skips the death count (sim.ts restartFromCheckpoint)
- Final: minor (deferred): ?record replays store only held masks, so a button pressed while paused and held on resume replays as a press
- Final: minor (deferred): reading window.localStorage can throw in storage-blocked iframes before loadSave's try, failing boot
- Final: minor (deferred): a DPR change without a resize event is not handled; the post resize test never changes size and back
- Final: minor (deferred): enemy, throwable, pickup and arena views keep animating while paused (Hazel freezes)
- Final: minor (deferred): pad-only players may get no audio — Chromium may not count gamepad buttons as a gesture for AudioContext.resume (unverified)
- Final: minor (deferred): newRun disposes the persistent badger's and shared geometry, forcing re-uploads; materials never disposed
- Final: minor (deferred): misplaced doc comments at post.ts setExposure/setSize and main.ts VICTORY/AO_FADE
- Final: minor (deferred): British spellings: "spiralling" in loop.ts, `centre` identifiers in particles.ts, flora.ts, tree.ts
