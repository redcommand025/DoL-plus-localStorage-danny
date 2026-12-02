/**
 * Laundry: a wardrobe-style screen. Any clothing the player owns (wardrobes available here) or is wearing can be
 * selected and washed. Worn items are cleaned in place. Cloth diapers are emptied and lose their failure state.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => readFileSync(join(root, rel), "utf8");
const laundryTwee = read("game/ModLI/plus-needs/laundry.twee");
const laundryJs = read("game/ModLI/plus-needs/laundry.js");

function load(vars = {}, { exhibition = true } = {}) {
	const window = { plusNeedsPassTotal: 0, console, hasSexStat: (name, level) => name === "exhibitionism" && exhibition && level <= 5 };
	const $ = () => ({ on() {} });
	const State = {
		variables: {
			money: 5000,
			location: "town",
			settings: {},
			worn: {
				upper: { name: "t-shirt", type: ["normal"], plusDirt: 1200, plusSoiled: 2 },
				lower: { name: "shorts", type: ["normal"], plusDirt: 1800, plusSoiled: 6 },
				under_upper: { name: "naked", type: ["naked"] },
				under_lower: { name: "briefs", type: ["normal"], plusDirt: 600, plusSoiled: 0 },
				over_upper: { name: "naked", type: ["naked"] },
				over_lower: { name: "naked", type: ["naked"] },
			},
			lowerwet: 200,
			lowerwetstage: 3,
			underlowerwet: 80,
			wardrobe: {
				upper: [
					{ name: "school shirt", type: ["normal"], plusDirt: 900, plusSoiled: 0 },
					{ name: "pyjama shirt", type: ["normal"] },
				],
				lower: [{ name: "school shorts", type: ["normal"], plusDirt: 300, plusSoiled: 1 }],
				under_lower: [],
			},
			wardrobes: { shopReturn: "wardrobe", wardrobe: { NOTE: "x" } },
			...vars,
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
	const setup = { clothes: { under_lower: [], lower: [], upper: [] }, moddedClothes: { under_lower: [] } };
	const context = { window, document: {}, State, Time, setup, ClothesItem, Math, console, $, jQuery: $ };
	context.globalThis = context;
	vm.createContext(context);
	for (const f of ["needs.js", "laundry.js"]) vm.runInContext(read("game/ModLI/plus-needs/" + f), context, { filename: f });
	setup.clothes.under_lower = window.plusDiaperItems();
	const diaper = (name, extra = {}) => {
		const it = JSON.parse(JSON.stringify(window.plusDiaperItems().find(i => i.name === name)));
		window.plusDiaperInit(it);
		return Object.assign(it, extra);
	};
	return { window, State, V: State.variables, diaper };
}
const same = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);
const FAILED = { plusFailed: 1, plusFailAt: 5, plusFailCount: 5, plusOverflow: 1 };

describe("laundry screen", () => {
	it("lists worn items (marked worn) and every wardrobe item, and nothing that is naked", () => {
		const { window } = load();
		const e = window.plusLaundryEntries();
		const worn = e.filter(x => x.worn).map(x => x.item.name);
		same(worn.sort(), ["briefs", "shorts", "t-shirt"]);
		same(
			e
				.filter(x => !x.worn)
				.map(x => x.item.name)
				.sort(),
			["pyjama shirt", "school shirt", "school shorts"]
		);
		assert.ok(e.every(x => x.id));
		assert.equal(new Set(e.map(x => x.id)).size, e.length, "ids are unique");
	});

	it("worn items are selectable and washed in place; nothing is ever taken off", () => {
		const { window, V } = load();
		const before = { ...V.worn };
		window.plusLaundryOpen("flat", "Plus Flat Bedroom", "Plus Flat Laundry");
		window.plusLaundryToggle("worn:lower", true);
		window.plusLaundryToggle("worn:upper", true);
		const r = window.plusLaundryWash();
		assert.equal(r.ok, true);
		assert.equal(r.worn, 2);
		for (const s of Object.keys(before)) assert.equal(V.worn[s], before[s], `${s} is still the same item, still worn`);
		assert.equal(V.worn.lower.plusDirt, 0);
		assert.equal(V.worn.lower.plusSoiled, 0);
		assert.equal(V.worn.upper.plusDirt, 0);
		assert.equal(V.lowerwet, 0, "the slot's wetness is cleared");
		assert.equal(V.lowerwetstage, 0);
		assert.equal(V.worn.under_lower.plusDirt, 600, "unselected items are untouched");
		assert.equal(V.underlowerwet, 80);
	});

	it("washing what you are wearing needs Exhibitionism 5: below it worn items are locked, stored ones are not", () => {
		const { window, V } = load({}, { exhibition: false });
		assert.equal(window.plusLaundryExhibitionOk(), false);
		const e = window.plusLaundryEntries();
		for (const x of e.filter(y => y.worn)) {
			assert.equal(window.plusLaundryLock(x), "exhibition", x.item.name);
			assert.equal(window.plusLaundryCanWash(x), false);
		}
		for (const x of e.filter(y => !y.worn)) assert.equal(window.plusLaundryCanWash(x), true, x.item.name);
		window.plusLaundryOpen("flat", "x", "y");
		window.plusLaundrySelect("all");
		window.plusLaundryToggle("worn:lower", true);
		assert.ok(
			window.plusLaundrySelectedIds().every(id => !id.startsWith("worn:")),
			"worn ids are never selectable"
		);
		const r = window.plusLaundryWash();
		assert.equal(r.ok, true);
		assert.equal(r.worn, 0);
		assert.equal(V.worn.lower.plusDirt, 1800, "worn clothes untouched");
		assert.equal(V.lowerwet, 200);
		assert.equal(V.wardrobe.upper[0].plusDirt, 0, "stored clothes washed with no requirement");
		const only = load({}, { exhibition: false });
		only.window.plusLaundryOpen("flat", "x", "y");
		only.window.plusLaundryToggle("worn:lower", true);
		assert.equal(only.window.plusLaundryWash().reason, "none");
		const ok = load({}, { exhibition: true });
		assert.equal(ok.window.plusLaundryExhibitionOk(), true);
		assert.equal(ok.window.plusLaundryLock(ok.window.plusLaundryEntries().find(y => y.worn)), "");
	});

	it("a missing hasSexStat (older builds) counts as locked rather than throwing", () => {
		const { window } = load();
		delete window.hasSexStat;
		assert.equal(window.plusLaundryExhibitionOk(), false);
		window.hasSexStat = () => {
			throw new Error("boom");
		};
		assert.equal(window.plusLaundryExhibitionOk(), false);
	});

	it("wardrobe items are washed too", () => {
		const { window, V } = load();
		window.plusLaundryOpen("home", "Wardrobe", "Plus Home Laundry");
		window.plusLaundryToggle("w:wardrobe:upper:0", true);
		window.plusLaundryToggle("w:wardrobe:lower:0", true);
		const r = window.plusLaundryWash();
		assert.equal(r.washed.length, 2);
		assert.equal(V.wardrobe.upper[0].plusDirt, 0);
		assert.equal(V.wardrobe.lower[0].plusSoiled, 0);
	});

	it("a washed cloth diaper (worn or in the wardrobe) is emptied and its failure state cleared", () => {
		const { window, V, diaper } = load();
		V.worn.under_lower = diaper("cloth diaper (Small)", { plusMl: 400, plusLb: 0.3, plusDirt: 1500, ...FAILED });
		V.wardrobe.under_lower.push(diaper("cloth diaper (Medium)", { plusMl: 500, plusLb: 0.4, plusDirt: 900, ...FAILED }));
		window.plusLaundryOpen("laundromat", "High Street", "Plus Needs Laundromat");
		window.plusLaundrySelect("need");
		const ids = window.plusLaundrySelectedIds();
		assert.ok(ids.includes("worn:under_lower") && ids.includes("w:wardrobe:under_lower:0"));
		assert.equal(window.plusLaundryWash().ok, true);
		for (const d of [V.worn.under_lower, V.wardrobe.under_lower[0]]) {
			assert.equal(d.plusMl, 0);
			assert.equal(d.plusLb, 0);
			for (const k of ["plusFailed", "plusFailAt", "plusFailCount", "plusOverflow"]) assert.equal(d[k], undefined, k);
			assert.equal(d.plusDirt, 0);
		}
	});

	it("disposable diapers cannot be washed or selected", () => {
		const { window, V, diaper } = load();
		const d = diaper("plastic-backed diaper (Small)", { plusMl: 300 });
		V.wardrobe.under_lower.push(d);
		window.plusLaundryOpen("flat", "x", "y");
		const e = window.plusLaundryEntries().find(x => x.item === d);
		assert.equal(window.plusLaundryCanWash(e), false);
		window.plusLaundrySelect("all");
		window.plusLaundryToggle(e.id, true);
		assert.equal(window.plusLaundrySelectedIds().includes(e.id), false);
		window.plusLaundryWash();
		assert.equal(d.plusMl, 300);
	});

	it("charges the laundromat price and an hour, the flat and home washes are free for 40 minutes", () => {
		const { window, V, State } = load();
		window.plusLaundryOpen("laundromat", "High Street", "p");
		assert.equal(window.plusLaundryCost(), 500);
		assert.equal(window.plusLaundryMinutes(), 60);
		assert.equal(window.plusLaundryLabel(), "1:00, £5");
		window.plusLaundryToggle("worn:lower", true);
		const r = window.plusLaundryWash();
		assert.equal(r.cost, 500);
		assert.equal(r.minutes, 60);
		assert.equal(V.money, 4500);
		assert.equal(V.plusNeedsStats.laundromat, 1);
		for (const m of ["flat", "home"]) {
			window.plusLaundryOpen(m, "x", "y");
			assert.equal(window.plusLaundryCost(), 0);
			assert.equal(window.plusLaundryMinutes(), 40);
			assert.equal(window.plusLaundryLabel(), "0:40, free");
		}
		assert.ok(State);
	});

	it("is refused, with nothing washed, when the player can't afford the laundromat or chose nothing", () => {
		const { window, V } = load({ money: 100 });
		window.plusLaundryOpen("laundromat", "High Street", "p");
		assert.equal(window.plusLaundryCanAfford(), false);
		assert.equal(window.plusLaundryWash().reason, "none");
		window.plusLaundryToggle("worn:lower", true);
		const r = window.plusLaundryWash();
		assert.equal(r.ok, false);
		assert.equal(r.reason, "money");
		assert.equal(V.worn.lower.plusDirt, 1800);
		assert.equal(V.money, 100);
	});

	it("tabs filter the list; select-all-that-need-washing skips clean items; clear empties the selection", () => {
		const { window } = load();
		window.plusLaundryOpen("home", "w", "e");
		window.plusLaundryTab("lower");
		same(
			window
				.plusLaundryVisible()
				.map(e => e.item.name)
				.sort(),
			["school shorts", "shorts"]
		);
		window.plusLaundryTab("need");
		assert.ok(window.plusLaundryVisible().every(e => window.plusLaundryNeeds(e)));
		assert.ok(!window.plusLaundryVisible().some(e => e.item.name === "pyjama shirt"), "a clean item is not listed under 'needs washing'");
		window.plusLaundryTab("nonsense");
		assert.equal(window.plusLaundryRef().tab, "all");
		window.plusLaundrySelect("need");
		assert.ok(window.plusLaundrySelectedIds().length >= 4);
		window.plusLaundrySelect("clear");
		assert.equal(window.plusLaundrySelectedIds().length, 0);
	});

	it("other wardrobes only count when the multiple-wardrobes setting is on, unlocked and tied to this place", () => {
		const extra = {
			unlocked: true,
			name: "Locker",
			locationRequirement: ["school"],
			upper: [{ name: "gym top", type: ["normal"] }],
		};
		const off = load({ wardrobes: { shopReturn: "wardrobe", wardrobe: {}, locker: extra } });
		assert.equal(off.window.plusLaundryWardrobes().length, 1);
		const wrongPlace = load({ settings: { multipleWardrobes: "all" }, wardrobes: { shopReturn: "wardrobe", wardrobe: {}, locker: extra } });
		assert.equal(wrongPlace.window.plusLaundryWardrobes().length, 1);
		const ok = load({
			settings: { multipleWardrobes: "all" },
			location: "school",
			wardrobes: { shopReturn: "wardrobe", wardrobe: {}, locker: extra, locked: { ...extra, unlocked: false } },
		});
		same(
			ok.window.plusLaundryWardrobes().map(w => w.key),
			["wardrobe", "locker"]
		);
		assert.ok(ok.window.plusLaundryEntries().some(e => e.item.name === "gym top" && e.wardrobeName === "Locker"));
	});

	it("is safe on old saves: no $plusLaundry, missing wardrobe arrays and settings, items without Plus fields", () => {
		const { window, V } = load({
			settings: undefined,
			wardrobes: undefined,
			wardrobe: { upper: null, lower: [{ name: "plain jeans", type: ["normal"] }] },
			lowerwet: undefined,
		});
		assert.equal(V.plusLaundry, undefined);
		assert.doesNotThrow(() => window.plusLaundryEntries());
		window.plusLaundryTab("all");
		assert.ok(V.plusLaundry, "created on demand");
		const e = window.plusLaundryEntries().find(x => x.item.name === "plain jeans");
		same(window.plusLaundryState(e), []);
		window.plusLaundryToggle(e.id, true);
		window.plusLaundryToggle("worn:lower", true);
		const r = window.plusLaundryWash();
		assert.equal(r.ok, true);
		assert.equal(e.item.plusDirt, 0);
	});

	it("a stale selection (an item that no longer exists) is ignored", () => {
		const { window, V } = load();
		window.plusLaundryOpen("home", "w", "e");
		window.plusLaundryToggle("w:wardrobe:upper:9", true);
		window.plusLaundryToggle("worn:over_upper", true);
		assert.equal(window.plusLaundrySelectedIds().length, 0);
		assert.equal(window.plusLaundryWash().reason, "none");
		assert.equal(V.money, 5000);
	});
});

describe("laundry passages and links", () => {
	const all = [
		"game/ModLI/plus-needs/widgets.twee",
		"game/ModLI/plus-needs/content.twee",
		"game/ModLI/plus-needs/laundry.twee",
		"game/base-clothing/wardrobes.twee",
		"game/overworld-town/loc-street/high.twee",
	]
		.map(read)
		.join("\n");
	const passages = new Set([...all.matchAll(/^:: ([^\[\{\n]+?)\s*(?:\[|\{|$)/gm)].map(m => m[1].trim()));

	it("every laundry passage exists and the old wash-the-worn-clothes passages are gone", () => {
		for (const p of ["Plus Needs Laundromat", "Plus Flat Laundry", "Plus Home Laundry", "Plus Laundry Wash"]) assert.ok(passages.has(p), p);
		assert.ok(!passages.has("Plus Needs Laundromat Wash"));
		assert.ok(!passages.has("Plus Flat Laundry Wash"));
	});

	it("is reachable from the laundromat, the flat bedroom and both wardrobes", () => {
		assert.match(read("game/overworld-town/loc-street/high.twee"), /plusLaundromatLink/);
		assert.match(read("game/ModLI/plus-needs/widgets.twee"), /Wash clothes \(0:01\)\|Plus Flat Laundry/);
		const w = read("game/base-clothing/wardrobes.twee");
		const wardrobe = w.split(":: Wardrobe [exitCheckBypass]")[1].split("\n:: ")[0];
		assert.match(wardrobe, /<<plusLaundryWardrobeLink>>/);
		const flat = read("game/ModLI/plus-needs/widgets.twee").split(":: Plus Flat Wardrobe [plusneeds]")[1].split("\n:: ")[0];
		assert.match(flat, /<<plusLaundryWardrobeLink>>/);
		assert.match(laundryTwee, /Plus Flat Wardrobe[\s\S]*Plus Flat Laundry[\s\S]*Plus Home Laundry/);
	});

	it("each entry passage opens the screen, and every link target is a real passage", () => {
		for (const [name, mode] of [
			["Plus Needs Laundromat", "laundromat"],
			["Plus Flat Laundry", "flat"],
			["Plus Home Laundry", "home"],
		]) {
			const body = all.split(`:: ${name}`)[1].split("\n:: ")[0];
			assert.match(body, new RegExp(`plusLaundryOpen\\("${mode}"`), name);
			assert.match(body, /<<plusLaundryScreen>>/, name);
		}
		const links = [...laundryTwee.matchAll(/(?:\||")(Plus [A-Za-z ]+?)(?:\]\]|")/g)].map(m => m[1]);
		assert.ok(links.length >= 3);
		for (const l of links) assert.ok(passages.has(l), `link to missing passage ${l}`);
	});

	it("worn clothes are offered but gated on Exhibitionism 5 (the game's own check), with a locked note and no named NPC", () => {
		assert.doesNotMatch(laundryTwee + laundryJs, /take (them|it) off first|need to be taken off/i);
		assert.match(laundryJs, /hasSexStat\("exhibitionism", 5\)/);
		assert.match(laundryTwee, /locked: you would be naked while it washes\. Needs Exhibitionism 5/);
		assert.match(laundryTwee, /<<exhibitionist5>>/);
		assert.match(laundryTwee, /\(Wearing\)/);
		assert.doesNotMatch(laundryTwee + laundryJs, /Robin|Whitney|Kylar|Sydney|Alex|Gwylan|Danny|Landlord|Neighbour/);
	});

	it("keeps the compatibility functions that other code and tests use", () => {
		const needs = read("game/ModLI/plus-needs/needs.js");
		assert.match(needs, /window\.plusLaundromatWash = /);
		assert.match(read("game/ModLI/plus-needs/content.js"), /window\.plusHomeWash = /);
	});
});
