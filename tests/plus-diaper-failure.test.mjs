/**
 * Diaper failure: a worn diaper fails when the pee and poo bars are both at 100%, or when one bar has hit 100%
 * and 4-6 more accidents follow (threshold rolled once per diaper, stored on the item, counted only afterwards).
 * A failed diaper leaks everything until it is changed or washed. Old saves and single-use pull-ups are safe.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const widgets = readFileSync(join(root, "game/ModLI/plus-needs/widgets.twee"), "utf8");

function load() {
	const window = { plusNeedsPassTotal: 0, console };
	const $ = () => ({ on() {} });
	const State = {
		variables: {
			plusBladder: 2000,
			plusBowels: 2000,
			stress: 0,
			money: 5000,
			worn: {
				under_lower: { name: "plain panties", type: ["normal"], plusDirt: 0, plusSoiled: 0 },
				lower: { name: "jeans", type: ["normal"], plusDirt: 0, plusSoiled: 0 },
			},
			wardrobe: { under_lower: [] },
			background: {},
			uncomfortable: {},
			lowerwet: 0,
			underlowerwet: 0,
		},
		temporary: {},
		passage: "Start",
	};
	const Time = { days: 10, date: { timeStamp: 1_000_000 }, dayState: "day" };
	class ClothesItem {
		constructor(o) {
			Object.assign(this, o);
		}
	}
	Math.clamp = (n, min, max) => Math.min(max, Math.max(min, n));
	const setup = { clothes: { under_lower: [], lower: [{ name: "jeans", skirt: 0 }] }, moddedClothes: { under_lower: [] } };
	const context = { window, document: {}, State, Time, setup, ClothesItem, Math, console, $, jQuery: $ };
	context.globalThis = context;
	vm.createContext(context);
	vm.runInContext(readFileSync(join(root, "game/ModLI/plus-needs/needs.js"), "utf8"), context, { filename: "needs.js" });
	setup.clothes.under_lower = window.plusDiaperItems();
	const wear = name => {
		const it = JSON.parse(JSON.stringify(window.plusDiaperItems().find(i => i.name === name)));
		window.plusDiaperInit(it);
		State.variables.worn.under_lower = it;
		return it;
	};
	return { window, State, wear, V: State.variables, T: State.temporary };
}
const SMALL = "plastic-backed diaper (Small)"; // 1000 ml / 1 lb
const CLOTH = "cloth diaper (Small)";
const PULLUP = "pull-up (Extra Small)";
const withRandom = (value, fn) => {
	const orig = Math.random;
	Math.random = () => value;
	try {
		return fn();
	} finally {
		Math.random = orig;
	}
};
/* Math.random() -> 0 rolls 4, 0.4 rolls 5, 0.99 rolls 6. */
const ROLL = { 4: 0, 5: 0.4, 6: 0.99 };

describe("diaper failure", () => {
	it("fails at once when the pee and poo bars are both full", () => {
		const { window, wear, T } = load();
		const d = wear(SMALL);
		window.plusDiaperAbsorb("plusBladder", 1000);
		assert.equal(d.plusFailed, undefined, "one bar full is not a failure yet");
		window.plusDiaperAbsorb("plusBowels", 0, 1);
		assert.equal(d.plusFailed, 1);
		assert.equal(T.plusFailedNow, 1);
		assert.equal(T.plusFailReason, "both");
		assert.equal(T.plusLeakPee, 1, "what it holds floods out");
		assert.equal(T.plusLeakPoop, 1);
		assert.equal(T.plusLeakFrac, 1);
		assert.equal(d.plusOverflow, 1, "shows the leak sprites");
	});

	it("fails when both bars fill in a single accident at both ends", () => {
		const { window, wear, T } = load();
		const d = wear(SMALL);
		window.plusDiaperAbsorb("both", 1000, 1);
		assert.equal(d.plusFailed, 1);
		assert.equal(T.plusFailReason, "both");
	});

	for (const n of [4, 5, 6]) {
		it(`one full bar fails after exactly ${n} further accidents (rolled ${n})`, () => {
			const { window, wear, T } = load();
			const d = wear(SMALL);
			assert.equal(d.plusFailAt, undefined, "no threshold before a bar is full");
			// an accident that does not fill a bar is never counted
			window.plusDiaperAbsorb("plusBladder", 300);
			assert.equal(d.plusFailAt, undefined);
			withRandom(ROLL[n], () => window.plusDiaperAbsorb("plusBladder", 700)); // pee hits 100%
			assert.equal(d.plusFailAt, n);
			assert.equal(d.plusFailCount, 0, "the accident that fills the bar is not counted");
			for (let i = 1; i <= n; i++) {
				assert.equal(d.plusFailed, undefined, `still holding before accident ${i}`);
				window.plusDiaperAbsorb("plusBladder", 50);
				assert.equal(d.plusFailCount, i);
			}
			assert.equal(d.plusFailed, 1, `failed on accident ${n}`);
			assert.equal(T.plusFailReason, "count");
			assert.equal(T.plusLeakPee, 1);
		});
	}

	it("counts accidents of the other kind too, and the poo bar works the same way", () => {
		const { window, wear } = load();
		const d = wear(SMALL);
		withRandom(ROLL[4], () => window.plusDiaperAbsorb("plusBowels", 0, 1)); // poo hits 100%
		assert.equal(d.plusFailAt, 4);
		for (let i = 0; i < 3; i++) window.plusDiaperAbsorb(i % 2 ? "plusBowels" : "plusBladder", 20, 0.05);
		assert.equal(d.plusFailCount, 3);
		assert.equal(d.plusFailed, undefined);
		window.plusDiaperAbsorb("plusBladder", 20);
		assert.equal(d.plusFailed, 1);
	});

	it("rolls only within 4-6, once per diaper", () => {
		const { window, wear } = load();
		const seen = new Set();
		for (let i = 0; i < 300; i++) {
			const d = wear(SMALL);
			window.plusDiaperAbsorb("plusBladder", 1000);
			const at = d.plusFailAt;
			assert.ok(Number.isInteger(at) && at >= 4 && at <= 6, `roll ${at}`);
			seen.add(at);
			window.plusDiaperAbsorb("plusBladder", 10);
			assert.equal(d.plusFailAt, at, "the threshold is not re-rolled");
		}
		assert.deepEqual([...seen].sort(), [4, 5, 6]);
	});

	it("persists across a save round trip", () => {
		const { window, wear, V } = load();
		withRandom(ROLL[5], () => (wear(SMALL), window.plusDiaperAbsorb("plusBladder", 1000)));
		window.plusDiaperAbsorb("plusBladder", 10);
		window.plusDiaperAbsorb("plusBladder", 10);
		const saved = JSON.parse(JSON.stringify(V.worn.under_lower));
		window.plusDiaperInit(saved);
		assert.equal(saved.plusFailAt, 5);
		assert.equal(saved.plusFailCount, 2);
		V.worn.under_lower = saved;
		for (let i = 0; i < 3; i++) window.plusDiaperAbsorb("plusBladder", 10);
		assert.equal(saved.plusFailed, 1);
		const again = JSON.parse(JSON.stringify(saved));
		window.plusDiaperInit(again);
		assert.equal(again.plusFailed, 1);
		assert.equal(again.plusOverflow, 1);
	});

	it("is a mega accident: the whole load goes at both ends whatever set it off", () => {
		const { window, wear, T } = load();
		for (const [which, ml, lb] of [
			["plusBladder", 50, 0],
			["plusBowels", 0, 0.05],
		]) {
			const d = wear(SMALL);
			withRandom(ROLL[4], () => window.plusDiaperAbsorb("plusBladder", 1000));
			for (let i = 0; i < 4; i++) window.plusDiaperAbsorb(which, ml, lb);
			assert.equal(d.plusFailed, 1);
			assert.equal(T.plusLeakPee, 1, which);
			assert.equal(T.plusLeakPoop, 1, which);
			assert.equal(T.plusLeakFrac, 1);
		}
		const e = wear(SMALL);
		e.plusMl = e.plusCapMl;
		e.plusLb = e.plusCapLb;
		assert.equal(window.plusDiaperAbsorb("plusBladder", 10), "both", "returns the part that leaks: both ends");
	});

	it("blowout soils and dirties the lower and under-lower items as far as the game allows, skirts too", () => {
		const { window, wear, V } = load();
		wear(SMALL);
		V.worn.lower = { name: "long skirt", type: ["normal"], skirt: 1, plusDirt: 0, plusSoiled: 0 };
		assert.equal(window.plusDiaperBlowout(), 2);
		for (const s of ["under_lower", "lower"]) {
			assert.equal(V.worn[s].plusDirt, 2000, s);
			assert.equal(V.worn[s].plusSoiled, 10, s);
		}
	});

	it("blowout maxima match the clothes system's own DIRT_MAX and SOIL_MAX", () => {
		const src = readFileSync(join(root, "game/ModLI/plus-needs/needs.js"), "utf8");
		assert.match(src, /const DIRT_MAX = 2000;/);
		assert.match(src, /const SOIL_MAX = 10;/);
		assert.match(src, /const BLOWOUT_DIRT = 2000;/);
		assert.match(src, /const BLOWOUT_SOIL = 10;/);
	});

	it("the mess stays on the clothes while the failed diaper is worn: no daily fade, no removal fade", () => {
		const { window, wear, V } = load();
		const d = wear(SMALL);
		window.plusDiaperAbsorb("both", 1000, 1);
		window.plusDiaperBlowout();
		window.plusClothesSync();
		const day = V.worn.lower.plusDay;
		V.worn.lower.plusDay = day - 3; // three days pass
		window.plusClothesSync();
		assert.equal(V.worn.lower.plusSoiled, 10, "failed diaper still on: nothing fades");
		window.plusDiaperReset(d);
		V.worn.lower.plusDay = day - 3;
		window.plusClothesSync();
		assert.ok(V.worn.lower.plusSoiled < 10, "after changing, normal fading resumes (it still needs washing)");
		assert.ok(V.worn.lower.plusSoiled > 0);
	});

	it("a failed diaper holds nothing more and every later accident leaks in full", () => {
		const { window, wear, T, V } = load();
		const d = wear(SMALL);
		window.plusDiaperAbsorb("both", 1000, 1);
		const ml = d.plusMl;
		const stats = V.plusNeedsStats;
		const before = stats.diaperFailures;
		assert.equal(before, 1);
		window.plusDiaperAbsorb("plusBladder", 300);
		assert.equal(T.plusFailedAlready, 1);
		assert.equal(T.plusFailedNow, 0);
		assert.equal(T.plusLeakPee, 1);
		assert.equal(d.plusMl, ml, "nothing more absorbed");
		assert.equal(stats.diaperFailures, before, "failure is counted once");
	});

	it("changing or washing the diaper clears the failure, the counter and the threshold", () => {
		const { window, wear } = load();
		const d = wear(CLOTH);
		withRandom(ROLL[6], () => window.plusDiaperAbsorb("plusBladder", 600));
		assert.equal(d.plusFailAt, 6);
		window.plusDiaperAbsorb("both", 100, 1);
		assert.equal(d.plusFailed, 1);
		window.plusDiaperReset(d);
		for (const k of ["plusFailed", "plusFailAt", "plusFailCount", "plusOverflow"]) assert.equal(d[k], undefined, k);
		assert.equal(d.plusMl, 0);
		assert.equal(window.plusDiaperFailStage(d), 0);
		// a fresh roll on the next fill
		withRandom(ROLL[4], () => window.plusDiaperAbsorb("plusBladder", 600));
		assert.equal(d.plusFailAt, 4);
		assert.equal(d.plusFailCount, 0);
	});

	it("a thrown-away disposable takes its failure with it, and a new one starts clean", () => {
		const { window, wear, V } = load();
		const d = wear(SMALL);
		window.plusDiaperAbsorb("both", 1000, 1);
		assert.equal(window.plusDiaperCanDispose(), true);
		assert.equal(window.plusDiaperDispose(), true);
		const fresh = wear(SMALL);
		assert.equal(V.worn.under_lower, fresh);
		assert.equal(fresh.plusFailed, undefined);
		assert.equal(fresh.plusFailAt, undefined);
		assert.equal(window.plusDiaperFailStage(fresh), 0);
	});

	it("single-use pull-ups are exempt (they are already spent by their first use)", () => {
		const { window, wear } = load();
		const d = wear(PULLUP);
		for (let i = 0; i < 10; i++) window.plusDiaperAbsorb(i % 2 ? "plusBowels" : "plusBladder", 100, 0.1);
		assert.equal(d.plusFailed, undefined);
		assert.equal(d.plusFailAt, undefined);
	});

	it("old saves: diapers without failure fields work, garbage is repaired, a full old diaper starts its countdown on the next accident", () => {
		const { window, wear, T } = load();
		const d = wear(SMALL);
		assert.equal("plusFailAt" in d, false);
		assert.equal("plusFailed" in d, false);
		assert.equal(window.plusDiaperFailStage(d), 0);
		d.plusFailAt = 99;
		d.plusFailCount = "x";
		window.plusDiaperInit(d);
		assert.equal(d.plusFailAt, undefined);
		assert.equal(d.plusFailCount, undefined);
		d.plusFailAt = 5;
		d.plusFailCount = -3;
		window.plusDiaperInit(d);
		assert.equal(d.plusFailCount, 0);
		delete d.plusFailAt;
		delete d.plusFailCount;
		// old save: pee already at 100% from before this update, no threshold stored
		d.plusMl = d.plusCapMl;
		withRandom(ROLL[4], () => window.plusDiaperAbsorb("plusBladder", 10));
		assert.equal(d.plusFailAt, 4);
		assert.equal(d.plusFailCount, 1, "this accident came after the bar was already full");
		// old save: both bars already at 100% and unflagged -> fails at the next accident
		const e = wear(SMALL);
		e.plusMl = e.plusCapMl;
		e.plusLb = e.plusCapLb;
		window.plusDiaperInit(e);
		assert.equal(e.plusFailed, undefined, "loading a save never flips state by itself");
		window.plusDiaperAbsorb("plusBladder", 10);
		assert.equal(e.plusFailed, 1);
		assert.equal(T.plusFailReason, "both");
	});

	it("warning lines escalate and never reveal the number", () => {
		const { window, wear } = load();
		const d = wear(SMALL);
		assert.equal(window.plusDiaperFailLine(d), "");
		withRandom(ROLL[4], () => window.plusDiaperAbsorb("plusBladder", 1000));
		assert.equal(window.plusDiaperFailStage(d), 1);
		assert.match(window.plusDiaperFailLine(d), /strain/);
		for (let i = 0; i < 3; i++) window.plusDiaperAbsorb("plusBladder", 10);
		assert.equal(window.plusDiaperFailStage(d), 2);
		assert.match(window.plusDiaperFailLine(d), /creak/);
		window.plusDiaperAbsorb("plusBladder", 10);
		assert.equal(window.plusDiaperFailStage(d), 3);
		assert.match(window.plusDiaperFailLine(d), /failed and is leaking\. It needs changing/);
		assert.doesNotMatch(window.plusDiaperFailLine(d), /\d/);
		const c = wear(CLOTH);
		c.plusFailed = 1;
		assert.match(window.plusDiaperFailLine(c), /needs washing/);
	});

	it("a failed diaper keeps the lower clothes damp, smells, and shows in the status lines", () => {
		const { window, wear, V } = load();
		const d = wear(SMALL);
		window.plusDiaperAbsorb("both", 1000, 1);
		V.lowerwet = 0;
		window.plusDiaperPinWet();
		assert.equal(V.lowerwet, 200, "lower clothes stay at the game's maximum wetness while it is worn");
		assert.ok(window.plusSmellChance() >= 0.25);
		assert.ok(window.plusClothesStatus().some(([, t]) => /failed and is leaking/.test(t)));
		window.plusDiaperReset(d);
		V.lowerwet = 0;
		window.plusDiaperPinWet();
		assert.equal(V.lowerwet, 0);
	});
});

describe("diaper failure in the accident widget", () => {
	const w = widgets.slice(widgets.indexOf('<<widget "plusNeedsAccident">>'), widgets.indexOf("<</widget>>", widgets.indexOf('<<widget "plusNeedsAccident">>')));
	it("shows a clear failure message and the changed-or-washed instruction", () => {
		assert.match(w, /_pnFailNow/);
		assert.match(w, /It is a total blowout/);
		assert.match(w, /You'll have to take it off, throw it away and clean yourself up/);
		assert.match(w, /It will need washing before it's any use again/);
	});
	it("named NPCs do not react to the failure (the generic public reaction is unchanged)", () => {
		assert.match(w, /<<if not _pnFailNow>><<plusNpcAccidentHook>><<\/if>>/);
		assert.doesNotMatch(w, /Robin|Whitney|Kylar|Sydney|Alex|Gwylan|Danny/);
	});
	it("wets and soils the lower clothes through the existing leak path", () => {
		assert.match(w, /<<set _pnWhich to _pnLeak>>/);
		assert.match(w, /plusClothesAccident\(_pnWhich, _pnPoopFrac\)/);
	});
	it("is a bigger event than a normal accident, scaled from the existing values", () => {
		assert.match(w, /It is a total blowout/);
		assert.match(w, /<<set _pnUL to 200>><<set _pnL to 200>>/, "the game's maximum wetness on both layers");
		assert.match(w, /<<run plusDiaperBlowout\(\)>>/);
		assert.match(w, /<<stress 30>>[\s\S]*<<else>><<stress 12>>/, "30 stress vs the normal 12");
		assert.match(w, /plusAccidentSpotRoll\(false, 2\)/, "twice the chance of being seen");
		assert.match(w, /<<status -10>><<else>><<status -5>>/);
		assert.match(w, /Several people nearby/, "generic onlookers only");
	});
	it("statistics page lists diaper failures", () => {
		assert.match(widgets, /Times a diaper failed: <<print _pns\.diaperFailures or 0>>/);
	});
});
