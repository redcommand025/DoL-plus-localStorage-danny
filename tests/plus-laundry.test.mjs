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
	const window = {
		plusNeedsPassTotal: 0,
		console,
		hasSexStat: (name, level) => name === "exhibitionism" && level <= (exhibition === true ? 5 : exhibition === false ? 0 : exhibition),
	};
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

	it("worn rows are gated per slot: 3 for outer layers, 5 for underwear and cloth diapers; stored ones never", () => {
		const level = { over_upper: 3, upper: 3, over_lower: 3, lower: 3, under_upper: 5, under_lower: 5 };
		assert.deepEqual({ ...load().window.plusLaundrySlotLevel }, level);
		const { window, V, diaper } = load({}, { exhibition: 0 });
		V.worn.over_upper = { name: "coat", type: ["normal"] };
		V.worn.under_lower = diaper("cloth diaper (Small)");
		window.plusLaundryOpen("flat", "x", "y");
		const worn = window.plusLaundryEntries().filter(y => y.worn);
		assert.ok(worn.length >= 4);
		for (const x of worn) {
			assert.equal(window.plusLaundryNeedLevel(x), level[x.slot], x.slot);
			assert.equal(window.plusLaundryLock(x), "exhibition", x.slot);
		}
		for (const x of window.plusLaundryEntries().filter(y => !y.worn)) {
			assert.equal(window.plusLaundryNeedLevel(x), 0);
			assert.equal(window.plusLaundryCanWash(x), true, x.item.name);
		}
		for (const [stat, open, shut] of [
			[3, ["over_upper", "upper", "lower"], ["under_lower"]],
			[5, ["over_upper", "upper", "lower", "under_lower"], []],
			[4, ["upper", "lower"], ["under_lower"]],
		]) {
			const w = load({}, { exhibition: stat });
			w.V.worn.over_upper = { name: "coat", type: ["normal"] };
			w.V.worn.under_lower = w.diaper("cloth diaper (Small)");
			w.window.plusLaundryOpen("flat", "x", "y");
			const by = Object.fromEntries(
				w.window
					.plusLaundryEntries()
					.filter(y => y.worn)
					.map(y => [y.slot, w.window.plusLaundryCanWash(y)])
			);
			for (const sl of open) assert.equal(by[sl], true, `${sl} open at ${stat}`);
			for (const sl of shut) assert.equal(by[sl], false, `${sl} shut at ${stat}`);
		}
	});

	it("a locked worn item cannot be selected or washed; stored items still can", () => {
		const { window, V } = load({}, { exhibition: 3 });
		window.plusLaundryOpen("flat", "x", "y");
		window.plusLaundrySelect("all");
		window.plusLaundryToggle("worn:under_lower", true);
		const ids = window.plusLaundrySelectedIds();
		assert.ok(!ids.includes("worn:under_lower"), "underwear is locked at Exhibitionism 3");
		assert.ok(ids.includes("worn:lower") && ids.includes("worn:upper"));
		const r = window.plusLaundryWash();
		assert.equal(r.ok, true);
		assert.equal(V.worn.under_lower.plusDirt, 600, "locked underwear untouched");
		assert.equal(V.worn.lower.plusDirt, 0);
		assert.equal(V.wardrobe.upper[0].plusDirt, 0);
		const only = load({}, { exhibition: false });
		only.window.plusLaundryOpen("flat", "x", "y");
		only.window.plusLaundryToggle("worn:lower", true);
		assert.equal(only.window.plusLaundryWash().reason, "none");
		assert.equal(only.window.plusLaundryExhibitionOk(), false);
		assert.equal(load().window.plusLaundryExhibitionOk(), true);
	});

	it("the loft needs no Exhibitionism for any slot and never gains exhibitionism or draws a visitor", () => {
		const { window, V } = load({}, { exhibition: false });
		window.plusLaundryOpen("loft", "Orphanage Loft", "Plus Loft Laundry");
		for (const x of window.plusLaundryEntries().filter(y => y.worn)) {
			assert.equal(window.plusLaundryNeedLevel(x), 0, x.slot);
			assert.equal(window.plusLaundryCanWash(x), true, x.slot);
		}
		window.plusLaundrySelect("all");
		const r = window.plusLaundryWash();
		assert.equal(r.ok, true);
		assert.ok(r.worn >= 3);
		assert.equal(r.exposure, 0, "no exposure, so no exhibitionism gain");
		assert.equal(r.chance, 0, "no encounter chance");
		assert.equal(r.private, true);
		assert.equal(r.cost, 0);
		assert.equal(r.minutes, 40);
		assert.equal(V.worn.under_lower.plusDirt, 0);
		assert.equal(V.lowerwet, 0);
	});

	it("exposure is partial for outer layers and full as soon as underwear is washed; only the laundromat can draw a visitor", () => {
		const { window } = load();
		window.plusLaundryOpen("laundromat", "High Street", "Plus Needs Laundromat");
		window.plusLaundryToggle("worn:lower", true);
		let r = window.plusLaundryWash();
		assert.equal(r.exposure, 1);
		assert.equal(r.chance, window.plusLaundryEncounterChance[1]);
		window.plusLaundryToggle("worn:lower", true);
		window.plusLaundryToggle("worn:under_lower", true);
		r = window.plusLaundryWash();
		assert.equal(r.exposure, 2);
		assert.equal(r.chance, window.plusLaundryEncounterChance[2]);
		assert.ok(window.plusLaundryEncounterChance[2] >= 30 && window.plusLaundryEncounterChance[2] <= 40);
		assert.ok(window.plusLaundryEncounterChance[1] < window.plusLaundryEncounterChance[2]);
		for (const mode of ["flat", "home"]) {
			window.plusLaundryOpen(mode, "x", "y");
			window.plusLaundryToggle("worn:lower", true);
			window.plusLaundryToggle("worn:under_lower", true);
			r = window.plusLaundryWash();
			assert.equal(r.exposure, 2, mode + " still raises exhibitionism");
			assert.equal(r.chance, 0, mode + " has no encounter");
		}
		window.plusLaundryOpen("laundromat", "High Street", "Plus Needs Laundromat");
		window.plusLaundrySelect("all");
		const stored = load();
		stored.window.plusLaundryOpen("laundromat", "x", "y");
		stored.window.plusLaundryToggle("w:wardrobe:upper:0", true);
		r = stored.window.plusLaundryWash();
		assert.equal(r.exposure, 0, "stored clothes only: nobody is exposed");
		assert.equal(r.chance, 0);
	});

	it("a wash holds at most 10 pieces: extra picks are refused and select-all stops at 10", () => {
		const many = Array.from({ length: 14 }, (_, i) => ({ name: "tee " + i, type: ["normal"], plusDirt: 500 + i }));
		const { window, V } = load({ wardrobe: { upper: many, lower: [], under_lower: [] } });
		window.plusLaundryOpen("flat", "x", "y");
		assert.equal(window.plusLaundryMax, 10);
		assert.equal(window.plusLaundryCount(), "0/10");
		window.plusLaundrySelect("all");
		assert.equal(window.plusLaundrySelectedIds().length, 10);
		assert.equal(window.plusLaundryCount(), "10/10");
		assert.equal(window.plusLaundryFull(), true);
		const first = window
			.plusLaundryEntries()
			.filter(e => window.plusLaundryCanWash(e))
			.slice(0, 10)
			.map(e => e.id);
		same(window.plusLaundrySelectedIds().sort(), first.sort(), "the first 10 shown are taken");
		const extra = window.plusLaundryEntries().find(e => !window.plusLaundrySelectedIds().includes(e.id));
		assert.equal(window.plusLaundryToggle(extra.id, true), false, "an 11th piece is refused");
		assert.equal(window.plusLaundrySelectedIds().length, 10);
		assert.equal(window.plusLaundryToggle(first[0], false), true);
		assert.equal(window.plusLaundryCount(), "9/10");
		assert.equal(window.plusLaundryToggle(extra.id, true), true, "room again after unticking one");
		window.plusLaundrySelect("clear");
		assert.equal(window.plusLaundryCount(), "0/10");
		window.plusLaundrySelect("need");
		assert.equal(window.plusLaundrySelectedIds().length, 10);
		V.plusLaundry.sel = Object.fromEntries(window.plusLaundryEntries().map(e => [e.id, true]));
		assert.equal(window.plusLaundrySelectedIds().length, 10, "a hand-edited selection is capped too");
		const r = window.plusLaundryWash();
		assert.equal(r.washed.length, 10);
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
			["Plus Loft Laundry", "loft"],
		]) {
			const body = all.split(`:: ${name}`)[1].split("\n:: ")[0];
			assert.match(body, new RegExp(`plusLaundryOpen\\("${mode}"`), name);
			assert.match(body, /<<plusLaundryScreen>>/, name);
		}
		const links = [...laundryTwee.matchAll(/(?:\||")(Plus [A-Za-z ]+?)(?:\]\]|")/g)].map(m => m[1]);
		assert.ok(links.length >= 3);
		for (const l of links) assert.ok(passages.has(l), `link to missing passage ${l}`);
	});

	it("worn clothes are gated per slot with the game's own check, with a locked note carrying the right level and no named NPC", () => {
		assert.doesNotMatch(laundryTwee + laundryJs, /take (them|it) off first|need to be taken off/i);
		assert.match(laundryJs, /hasSexStat\("exhibitionism", level \|\| 5\)/);
		assert.match(laundryTwee, /locked: you would be .* while it washes\. Needs Exhibitionism <<print plusLaundryNeedLevel\(_plE\)>>/);
		assert.match(laundryTwee, /need Exhibitionism 3[\s\S]*need Exhibitionism 5/);
		assert.match(laundryTwee, /\(Wearing\)/);
		assert.match(laundryTwee, /<<exhibitionism5>>[\s\S]*<<exhibitionism3>>/);
		assert.doesNotMatch(laundryTwee + laundryJs, /Robin|Whitney|Kylar|Sydney|Alex|Gwylan|Danny|Landlord|Neighbour/);
	});

	it("shows the 7/10 counter and refuses an 11th tick on the screen", () => {
		assert.match(laundryTwee, /plus-laundry-count/);
		assert.match(laundryTwee, /plusLaundryCount\(\)/);
		assert.match(laundryTwee, /if \(!plusLaundryToggle\(this\.dataset\.id, this\.checked\)\) this\.checked = false/);
	});

	it("the loft has a wash entry that is reachable from the loft hub and opens the loft mode", () => {
		const loft = read("game/overworld-town/loc-home/loft.twee").split(":: Orphanage Loft Spray")[0];
		assert.match(loft, /<<plusLoftLaundryLink>>/);
		assert.match(laundryTwee, /widget "plusLoftLaundryLink"[\s\S]*Plus Loft Laundry/);
		const body = laundryTwee.split(":: Plus Loft Laundry")[1].split("\n:: ")[0];
		assert.match(body, /plusLaundryOpen\("loft", "Orphanage Loft"/);
		assert.match(body, /<<plusLaundryScreen>>/);
		assert.ok(passages.has("Plus Loft Laundry"));
	});

	it("the laundromat encounter is generic, non-sexual, optional to cover, and the wash still completes", () => {
		for (const p of ["Plus Laundromat Caught", "Plus Laundromat Caught Cover", "Plus Laundromat Caught Wait", "Plus Laundromat Caught End"])
			assert.ok(passages.has(p), p);
		const wash = laundryTwee.split(":: Plus Laundry Wash")[1].split("\n:: ")[0];
		assert.match(wash, /plusLaundryWash\(\)[\s\S]*random\(1, 100\) lte _plR\.chance/, "the wash runs before the roll");
		const scene = laundryTwee.split(":: Plus Laundromat Caught [")[1];
		assert.match(scene, /<<generate1>><<person1>>/);
		assert.match(scene, /Cover up/);
		assert.match(scene, /wait it out/);
		assert.match(scene, /<<stress /);
		assert.match(scene, /<<trauma /);
		assert.match(scene, /<<fameexhibitionism /);
		assert.doesNotMatch(scene, /<<(sex|combat|rape|fight|arousal|orgasm|sub|def)\b|\$fightstart|<<link[^>]*Fight/i);
		assert.doesNotMatch(scene, /\b(sex|rape|molest|grope|touch(es|ed) you|erect|nipple|genital)/i);
	});

	it("keeps the compatibility functions that other code and tests use", () => {
		const needs = read("game/ModLI/plus-needs/needs.js");
		assert.match(needs, /window\.plusLaundromatWash = /);
		assert.match(read("game/ModLI/plus-needs/content.js"), /window\.plusHomeWash = /);
	});
});
