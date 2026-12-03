/**
 * NPC accident events: occasional, adults-only, non-sexual strangers' accidents while walking around public places.
 * Chance rides on the NPC diaper slider $settings.npcDiaperChance (0-100, 0 = off, up to 4% per visit), a 2 hour cooldown, old saves untouched until an event fires.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => readFileSync(join(root, rel), "utf8");
const twee = read("game/ModLI/plus-needs/npc-accident.twee");
const js = read("game/ModLI/plus-needs/npc-accident.js");

const WALK = [
	"High Street",
	"Oxford Street",
	"Elk Street",
	"Domus Street",
	"Connudatus Street",
	"Danube Street",
	"Nightingale Street",
	"Starfish Street",
	"Cliff Street",
	"Harvest Street",
	"Barb Street",
	"Mer Street",
	"Wolf Street",
	"Park",
	"Beach",
	"Connudatus Markets",
	"Residential Alleyways",
	"Commercial Alleyways",
	"Industrial Alleyways",
	"Domus Alley",
	"Docks",
	"Mer Pier",
];

function load(settings = {}, vars = {}) {
	const window = { plusContRepRemarkInfo: { walkPass: WALK }, plusNowTs: () => State.variables.__now };
	const State = { variables: { settings, NPCNameList: ["Robin", "Whitney", "Kylar"], location: "town", __now: 100000, ...vars }, passage: "High Street" };
	const context = { window, State, console, Math, document: {} };
	context.globalThis = context;
	vm.createContext(context);
	vm.runInContext(js, context, { filename: "npc-accident.js" });
	return { window, State, V: State.variables };
}
const adult = (x = {}) => ({ adult: 1, teen: 0, name: "Mara", fullDescription: "lithe woman", role: "normal", ...x });

describe("setting and frequency", () => {
	it("defaults to off: a missing or garbage setting (old saves) is 0 and nothing ever fires", () => {
		for (const s of [{}, { npcDiaperChance: undefined }, { npcDiaperChance: "x" }, { npcDiaperChance: -3 }]) {
			const { window, V } = load(s);
			assert.equal(window.plusNpcAccidentChance(), 0);
			assert.equal(
				window.plusNpcAccidentCheck("High Street", false, () => 0),
				null
			);
			assert.equal(V.plusNpcAcc, undefined, "nothing is written to the save");
			assert.equal(V.plusNpcAccNext, undefined);
		}
		const none = load({});
		none.V.settings = undefined;
		assert.equal(none.window.plusNpcAccidentChance(), 0);
		assert.equal(load({ npcDiaperChance: 999 }).window.plusNpcAccidentChance(), 100);
	});
	it("the per-visit chance scales with the diaper slider from 0 up to 4%", () => {
		assert.equal(load({ npcDiaperChance: 0 }).window.plusNpcAccidentVisitChance(), 0);
		assert.equal(load({ npcDiaperChance: 100 }).window.plusNpcAccidentVisitChance(), 0.04);
		assert.ok(Math.abs(load({ npcDiaperChance: 50 }).window.plusNpcAccidentVisitChance() - 0.02) < 1e-9);
	});
	it("fires only when the dice allow, picks wet or mess, and remembers where to return", () => {
		const { window, V } = load({ npcDiaperChance: 100 });
		assert.equal(
			window.plusNpcAccidentCheck("High Street", false, () => 0.5),
			null,
			"0.5 is above 0.04"
		);
		const ev = window.plusNpcAccidentCheck("High Street", false, () => 0.03);
		assert.equal(ev.kind, "wet");
		assert.equal(ev.back, "High Street");
		assert.equal(V.plusNpcAccNext, 100000 + 7200);
		V.plusNpcAccNext = 0;
		assert.equal(window.plusNpcAccidentCheck("High Street", false, () => 0.03).kind, "wet");
		V.plusNpcAccNext = 0;
		const seq = [0.03, 0.9];
		assert.equal(window.plusNpcAccidentCheck("Park", false, () => seq.shift()).kind, "mess");
	});
	it("has a 2 hour cooldown", () => {
		const { window, V } = load({ npcDiaperChance: 100 });
		assert.equal(window.plusNpcAccidentCooldown, 7200);
		assert.ok(window.plusNpcAccidentCheck("High Street", false, () => 0));
		for (const dt of [0, 60, 3600, 7199]) {
			V.__now = 100000 + dt;
			assert.equal(
				window.plusNpcAccidentCheck("High Street", false, () => 0),
				null,
				`still cooling at +${dt}s`
			);
		}
		V.__now = 100000 + 7200;
		assert.ok(
			window.plusNpcAccidentCheck("High Street", false, () => 0),
			"free again after 2 hours"
		);
	});
});

describe("where it can happen", () => {
	it("is the 22 walking-around passages plus the laundromat and the supermarket", () => {
		const { window } = load({ npcDiaperChance: 100 });
		const list = window.plusNpcAccidentPassages();
		assert.equal(list.length, 24);
		for (const p of [...WALK, "Plus Needs Laundromat", "Supermarket"]) assert.equal(window.plusNpcAccidentAllowed(p), true, p);
	});
	it("never inside venues, activities, school, combat or intro scenes", () => {
		const { window, V } = load({ npcDiaperChance: 100 });
		for (const p of ["Robin's Cinema", "Bedroom", "School Library", "Maths Lesson", "Clothing Shop", "Adult Shop", "Brothel", "Orphanage", "Wardrobe"])
			assert.equal(window.plusNpcAccidentAllowed(p), false, p);
		V.location = "school";
		assert.equal(window.plusNpcAccidentAllowed("High Street"), false);
		V.location = "town";
		for (const k of [{ combat: 1 }, { intro: 1 }, { masturbating: 1 }]) {
			Object.assign(V, k);
			assert.equal(window.plusNpcAccidentAllowed("High Street"), false, JSON.stringify(k));
			for (const key of Object.keys(k)) delete V[key];
		}
	});
});

describe("who can be the stranger", () => {
	it("only a generic adult: never named, student, young adult, under 18, school-related or Danny", () => {
		const { window, V } = load({ npcDiaperChance: 100 });
		assert.equal(window.plusNpcAccidentNpcOk(adult()), true);
		for (const bad of [
			adult({ fullDescription: "Robin" }),
			adult({ name: "Whitney" }),
			adult({ nam: "Kylar" }),
			adult({ fullDescription: "Danny" }),
			adult({ name: "danny" }),
			adult({ teen: 1 }),
			adult({ adult: 0 }),
			adult({ adult: undefined }),
			adult({ student: true }),
			adult({ role: "student" }),
			adult({ role: "teacher" }),
			null,
			undefined,
			5,
			"x",
			[],
		]) {
			assert.equal(window.plusNpcAccidentNpcOk(bad), false, JSON.stringify(bad));
		}
		V.location = "school";
		assert.equal(window.plusNpcAccidentNpcOk(adult()), false, "not in a school scene");
	});
});

describe("the scenes", () => {
	const entry = twee.split(":: Plus NPC Accident [plusneeds]")[1].split("\n:: ")[0];
	it("covers wet and mess, each diapered-contained, diapered-leaking and non-diapered", () => {
		for (const kind of ["wet", "mess"]) {
			const block = entry.split(kind === "wet" ? '$plusNpcAcc.kind is "wet"' : "<<else>>\n\t\t<<if _plD and !_plLeak>>\n\t\t\tA <<person>> grimaces")[
				kind === "wet" ? 1 : 0
			];
			assert.ok(block, kind);
		}
		const outcomes = [...entry.matchAll(/<<if _plD and !_plLeak>>|<<elseif _plD>>/g)];
		assert.equal(outcomes.length, 4, "contained + leaking for both wet and mess");
		assert.match(entry, /nothing shows at all/);
		assert.match(entry, /diaper is full and has had enough/);
		assert.match(entry, /dark patch spreads across the front of <<his>> trousers and down one leg/);
		assert.match(entry, /The diaper holds, though/);
		assert.match(entry, /diaper gives way at the back/);
		assert.match(entry, /stain spreads across the seat of <<his>> trousers/);
		assert.match(entry, /mortified/);
	});
	it("diapered variants follow the slider's flag; leaks are only possible when diapered", () => {
		assert.match(entry, /<<set _plD to plusNpcDiapered\(\$NPCList\[0\]\)>>/);
		assert.match(entry, /_plLeak to \(_plD and random\(1, 100\) lte plusNpcAccidentLeakChance\)/);
		assert.match(entry, /<<generate1>>/);
		assert.doesNotMatch(entry, /<<generatey|<<generatev|<<generateNPC [^>]*t/);
	});
	it("guards the stranger with the adult check before showing anything", () => {
		assert.match(entry, /<<if !plusNpcAccidentNpcOk\(\$NPCList\[0\]\)>>/);
	});
	it("offers look away, kindness and ignore, and the kind choice has a small existing stat effect", () => {
		for (const p of ["Plus NPC Accident Look", "Plus NPC Accident Help", "Plus NPC Accident Ignore"]) assert.ok(twee.includes(`:: ${p} [plusneeds]`), p);
		const help = twee.split(":: Plus NPC Accident Help [plusneeds]")[1].split("\n:: ")[0];
		assert.match(help, /<<stress -2>><<lstress>><<famegood 1>>/);
		assert.match(help, /tissues/);
		for (const p of ["Look", "Ignore"])
			assert.doesNotMatch(twee.split(`:: Plus NPC Accident ${p} [plusneeds]`)[1].split("\n:: ")[0], /<<stress|<<famegood|<<trauma/);
	});
	it("every scene returns to where the player was, clears the NPC, and links only to real passages", () => {
		for (const p of ["Look", "Help", "Ignore"]) {
			const b = twee.split(`:: Plus NPC Accident ${p} [plusneeds]`)[1].split("\n:: ")[0];
			assert.match(b, /<<endevent>>/);
			assert.match(b, /\[\[Next\|\$plusNpcAcc\.back\]\]/);
		}
		const names = new Set([...twee.matchAll(/^:: ([^\[\n]+?)\s*\[/gm)].map(m => m[1]));
		for (const m of entry.matchAll(/\[\[[^|\]]+\|(Plus [^\]]+)\]\]/g)) assert.ok(names.has(m[1]), m[1]);
		assert.match(js, /<<goto "Plus NPC Accident">>/);
		assert.ok(names.has("Plus NPC Accident"));
	});
	it("is non-sexual: no sex, combat, arousal or named people, and no student or school wording", () => {
		const body = twee.replace(/\/\*[\s\S]*?\*\//g, "");
		assert.doesNotMatch(body, /<<(sex|combat|rape|fight|arousal|orgasm|sub|def)\b|\$fightstart|<<link[^>]*Fight/i);
		assert.doesNotMatch(body, /\b(sex|rape|molest|grope|erect|nipple|genital|fetish|aroused|naked|lewd)/i);
		assert.doesNotMatch(body, /Robin|Whitney|Kylar|Sydney|Alex|Gwylan|Danny|Landlord|Neighbour|student|school|teen/i);
	});
});

describe("wiring", () => {
	const settings = read("game/base-system/settings.twee");
	it("has no separate setting: nothing about accidents is added to settings, export, presets or CSS", () => {
		for (const f of ["game/base-system/settings.twee", "game/03-JavaScript/save.js", "game/04-Variables/presets.twee", "modules/css/number-slider.css"]) {
			assert.doesNotMatch(read(f), /npcAccident/i, f);
		}
		assert.match(settings, /<<numberslider "\$settings\.npcDiaperChance"/);
		assert.match(js, /settings\.npcDiaperChance/);
	});
	it("hooks the passage render with a real SugarCube link and writes nothing on its own", () => {
		assert.match(js, /\$\(document\)\.on\(":passagerender"/);
		assert.match(js, /\.wiki\('<<link "Look over">>/);
	});
});
