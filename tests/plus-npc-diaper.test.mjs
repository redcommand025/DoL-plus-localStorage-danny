/**
 * NPC diaper chance: a World setting ($settings.npcDiaperChance, 0-100, default 0). Generic adult NPCs may be rolled as
 * diapered when generated. Never named NPCs, students / young adults / under-18s, school scenes or Danny.
 * Old saves (no setting) behave as 0. It only adds two plain lines of text.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => readFileSync(join(root, rel), "utf8");

function load(settings = {}, vars = {}) {
	const window = {};
	const State = {
		variables: { settings, NPCNameList: ["Robin", "Whitney", "Kylar", "Sydney", "Eden", "Avery"], location: "town", passage: "High Street", ...vars },
		passage: "High Street",
	};
	let seq = 0;
	const context = { window, State, console, Math, random: (a, b) => a + (seq++ % (b - a + 1)) };
	context.globalThis = context;
	vm.createContext(context);
	vm.runInContext(read("game/ModLI/plus-needs/npc-diaper.js"), context, { filename: "npc-diaper.js" });
	return { window, State, V: State.variables };
}
const adult = (extra = {}) => ({ adult: 1, teen: 0, pronoun: "f", name: "Mara", fullDescription: "lithe woman", role: "normal", ...extra });

describe("NPC diaper chance setting", () => {
	it("defaults to 0 and treats a missing or garbage setting (old saves) as 0", () => {
		for (const s of [{}, { npcDiaperChance: undefined }, { npcDiaperChance: "x" }, { npcDiaperChance: NaN }, { npcDiaperChance: -5 }]) {
			const { window } = load(s);
			assert.equal(window.plusNpcDiaperChance(), 0);
			assert.equal(window.plusNpcDiaperRoll(adult()), false);
		}
		const none = load({});
		none.V.settings = undefined;
		assert.equal(none.window.plusNpcDiaperChance(), 0);
		assert.equal(load({ npcDiaperChance: 250 }).window.plusNpcDiaperChance(), 100, "clamped");
		assert.equal(load({ npcDiaperChance: 37.6 }).window.plusNpcDiaperChance(), 38);
	});

	it("plusNpcDiaperEnsure writes the default into an old settings object and keeps a valid value", () => {
		const a = load({});
		a.window.plusNpcDiaperEnsure();
		assert.equal(a.V.settings.npcDiaperChance, 0);
		const b = load({ npcDiaperChance: 40 });
		b.window.plusNpcDiaperEnsure();
		assert.equal(b.V.settings.npcDiaperChance, 40);
		assert.doesNotThrow(() => load({}, { settings: null }).window.plusNpcDiaperEnsure());
	});

	it("at 100 every generic adult NPC is diapered, at 0 none are", () => {
		const hi = load({ npcDiaperChance: 100 });
		for (let i = 0; i < 50; i++) {
			const n = adult();
			assert.equal(hi.window.plusNpcDiaperRoll(n), true);
			assert.equal(n.plusDiaper, true);
			assert.equal(hi.window.plusNpcDiapered(n), true);
		}
		const lo = load({ npcDiaperChance: 0 });
		for (let i = 0; i < 50; i++) {
			const n = adult();
			assert.equal(lo.window.plusNpcDiaperRoll(n), false);
			assert.equal(n.plusDiaper, false);
		}
	});

	it("in between, the roll follows the chance", () => {
		const { window } = load({ npcDiaperChance: 30 });
		let yes = 0;
		for (let i = 0; i < 100; i++) if (window.plusNpcDiaperRoll(adult())) yes++;
		assert.equal(yes, 30, "the stubbed roll cycles 1..100, so exactly 30 of 100 are at or below 30");
	});

	it("a re-used NPC slot is overwritten on every roll, so a stale flag never carries over", () => {
		const hi = load({ npcDiaperChance: 100 });
		const n = adult();
		hi.window.plusNpcDiaperRoll(n);
		assert.equal(n.plusDiaper, true);
		hi.V.settings.npcDiaperChance = 0;
		hi.window.plusNpcDiaperRoll(n);
		assert.equal(n.plusDiaper, false);
	});
});

describe("who can never be diapered", () => {
	const hi = () => load({ npcDiaperChance: 100 });
	it("named NPCs (in the named list, or carrying .nam)", () => {
		const { window } = hi();
		for (const n of [adult({ fullDescription: "Robin" }), adult({ name: "Whitney" }), adult({ nam: "Eden" }), adult({ fullDescription: "Avery" })]) {
			assert.equal(window.plusNpcDiaperRoll(n), false, JSON.stringify(n));
			assert.equal(n.plusDiaper, false);
		}
	});
	it("Danny, under any field", () => {
		const { window } = hi();
		for (const n of [adult({ fullDescription: "Danny" }), adult({ name: "danny" }), adult({ nam: "Danny" })]) assert.equal(window.plusNpcDiaperRoll(n), false);
	});
	it("students, young adults, teens and anyone not flagged adult", () => {
		const { window } = hi();
		for (const n of [
			adult({ teen: 1, adult: 0 }),
			adult({ teen: 1 }),
			adult({ adult: 0 }),
			adult({ adult: undefined, teen: undefined }),
			adult({ student: true }),
			adult({ role: "student" }),
			adult({ role: "teacher" }),
		]) {
			assert.equal(window.plusNpcDiaperRoll(n), false, JSON.stringify(n));
		}
	});
	it("anyone generated in a school scene", () => {
		for (const where of [{ location: "school" }, { passage: "School Library" }, { location: "schoolpool" }]) {
			const { window } = load({ npcDiaperChance: 100 }, where);
			assert.equal(window.plusNpcDiaperRoll(adult()), false, JSON.stringify(where));
		}
	});
	it("a forged or stale flag on an ineligible NPC is ignored when read", () => {
		const { window } = hi();
		for (const n of [
			adult({ teen: 1, plusDiaper: true }),
			adult({ fullDescription: "Robin", plusDiaper: true }),
			adult({ nam: "Eden", plusDiaper: true }),
			{ plusDiaper: true },
		]) {
			assert.equal(window.plusNpcDiapered(n), false);
			assert.equal(window.plusNpcDiaperNote(n), "");
			assert.equal(window.plusNpcDiaperUndress(n), "");
		}
	});
	it("is safe on junk input", () => {
		const { window } = hi();
		for (const bad of [null, undefined, 5, "x", []]) {
			assert.equal(window.plusNpcDiaperRoll(bad), false);
			assert.equal(window.plusNpcDiapered(bad), false);
			assert.equal(window.plusNpcDiaperNote(bad), "");
		}
	});
});

describe("what the player sees", () => {
	it("a diapered generic adult gets a plain, non-explicit clothing note and undress mention; others get nothing", () => {
		const { window } = load({ npcDiaperChance: 100 });
		const f = adult({ plusDiaper: true });
		const m = adult({ plusDiaper: true, pronoun: "m" });
		assert.equal(window.plusNpcDiaperNote(f), "The faint outline of a diaper shows under her clothes.");
		assert.equal(window.plusNpcDiaperNote(m), "The faint outline of a diaper shows under his clothes.");
		assert.equal(window.plusNpcDiaperUndress(f), ", showing a diaper underneath");
		assert.equal(window.plusNpcDiaperNote(adult({ plusDiaper: false })), "");
		assert.equal(window.plusNpcDiaperUndress(adult()), "");
		assert.doesNotMatch(window.plusNpcDiaperNote(f) + window.plusNpcDiaperUndress(f), /sex|erect|naked|nipple|genital|pee|poo|wet|soil/i);
	});
});

describe("wiring", () => {
	const gen = read("game/base-combat/npc-generation.twee");
	const settings = read("game/base-system/settings.twee");
	const text = read("game/base-system/text.twee");
	it("generateNPC rolls it once, after the NPC is built", () => {
		const w = gen.split('<<widget "generateNPC">>')[1].split("<</widget>>")[0];
		assert.match(w, /<<npcattribute _n _gender _lvl>>[\s\S]*plusNpcDiaperRoll\(\$NPCList\[_n\]\)/);
		assert.equal((gen.match(/plusNpcDiaperRoll\(/g) || []).length, 1);
	});
	it("the setting is a 0-100 slider with a default of 0 and an explanation, in the NPC settings", () => {
		assert.match(settings, /<<set \$settings\.npcDiaperChance to 0>>/);
		assert.match(settings, /<<numberslider "\$settings\.npcDiaperChance" \$settings\.npcDiaperChance 0 100 1>>/);
		assert.match(settings, /NPC diaper chance/);
		assert.match(settings, /Never applies to named NPCs, students or anyone under 18/);
		const human = settings.split('<<widget "humanSettings">>')[1].split("<</widget>>")[0];
		assert.match(human, /npcDiaperChance/);
		assert.match(human, /plusNpcDiaperEnsure/);
	});
	it("it persists: it is in the settings export table and the preset list", () => {
		assert.match(read("game/03-JavaScript/save.js"), /npcDiaperChance: \{ min: 0, max: 100, decimals: 0,/);
		assert.match(read("game/04-Variables/presets.twee"), /"npcDiaperChance"/);
	});
	it("the undress text mentions it only for the lower body, via the guarded helper", () => {
		const w = text.split('<<widget "npcUndressText">>')[1].split("<</widget>>")[0];
		assert.equal((w.match(/plusNpcDiaperUndress/g) || []).length, 4, "two guards and two calls");
		assert.match(w, /\$_part is "lower" and typeof plusNpcDiaperUndress/);
	});
	it("the laundromat stranger scene prints the note and never names anyone", () => {
		assert.match(read("game/ModLI/plus-needs/laundry.twee"), /plusNpcDiaperNote\(\$NPCList\[0\]\)/);
	});
	it("no named NPC, student or sexual wording in the new code", () => {
		assert.doesNotMatch(
			read("game/ModLI/plus-needs/npc-diaper.js").replace(/\/\*[\s\S]*?\*\//g, ""),
			/Robin|Whitney|Kylar|Sydney|Alex|Gwylan|\bsex|erect|nipple|genital/
		);
	});
});

describe("slider styling", () => {
	it("shows a % after the value like the other percentage sliders", () => {
		assert.match(read("modules/css/number-slider.css"), /#numberslider-value-settingsnpcdiaperchance::after[\s\S]*?content: "%"/);
	});
});
