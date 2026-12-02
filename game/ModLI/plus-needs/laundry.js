/* DoL+ laundry: a wardrobe-style screen. The player picks any clothing they own (from the wardrobes available here)
 * or are wearing, and washes it. Washing clears dirt, soiling and wetness; a cloth diaper is also emptied and loses its
 * failure state. Worn items are cleaned in place (the story has the player wait in a robe or towel and dress again),
 * so nobody is ever left undressed. Disposable diapers cannot be washed (they are thrown away). */
(function () {
	"use strict";
	const SLOTS = ["over_upper", "over_lower", "upper", "lower", "under_upper", "under_lower"];
	const SLOT_LABEL = {
		over_upper: "Over Upper",
		over_lower: "Over Lower",
		upper: "Upper",
		lower: "Lower",
		under_upper: "Under Upper",
		under_lower: "Under Lower",
	};
	/* minutes and pence per wash. The laundromat keeps its original price (window.plusLaundromatCost, 500p) and hour. */
	const MODES = {
		laundromat: { label: "Laundromat", minutes: 60, cost: () => (Number.isFinite(window.plusLaundromatCost) ? window.plusLaundromatCost : 500), stat: true },
		flat: { label: "Bathroom tub", minutes: 40, cost: () => 0 },
		home: { label: "Wash basin", minutes: 40, cost: () => 0 },
	};
	window.plusLaundryModes = MODES;
	window.plusLaundrySlots = SLOTS;
	window.plusLaundrySlotLabel = SLOT_LABEL;

	const V = () => State.variables;
	const real = it => !!it && typeof it === "object" && Array.isArray(it.type) && !it.type.includes("naked");
	const num = (n, d = 0) => (Number.isFinite(n) ? n : d);
	const diaperDef = it => (typeof window.plusDiaperDef === "function" ? window.plusDiaperDef(it) : null);

	/* Wardrobes the player can reach here: the main one, plus the extra wardrobes when the "multiple wardrobes"
	 * setting is on, unlocked, and tied to this location (or to none). Everything is guarded for older saves. */
	window.plusLaundryWardrobes = function () {
		const v = V();
		const out = [];
		if (v && v.wardrobe && typeof v.wardrobe === "object") out.push({ key: "wardrobe", name: "Wardrobe", obj: v.wardrobe });
		const multi = v && v.settings && v.settings.multipleWardrobes;
		if (multi && v.wardrobes && typeof v.wardrobes === "object") {
			for (const k of Object.keys(v.wardrobes)) {
				const w = v.wardrobes[k];
				if (k === "wardrobe" || k === "shopReturn" || !w || typeof w !== "object" || !w.unlocked) continue;
				const req = Array.isArray(w.locationRequirement) ? w.locationRequirement : [];
				if (req.length && !req.includes(v.location)) continue;
				out.push({ key: k, name: w.name || k, obj: w });
			}
		}
		return out;
	};

	/* Every wash candidate as a flat list: worn items first (marked worn), then each wardrobe's items, slot by slot. */
	window.plusLaundryEntries = function () {
		const v = V();
		const out = [];
		if (!v) return out;
		for (const slot of SLOTS) {
			const it = v.worn && v.worn[slot];
			if (real(it)) out.push({ id: "worn:" + slot, slot, worn: true, wardrobe: "", wardrobeName: "Wearing", index: -1, item: it });
		}
		for (const w of window.plusLaundryWardrobes()) {
			for (const slot of SLOTS) {
				const list = w.obj[slot];
				if (!Array.isArray(list)) continue;
				list.forEach((it, index) => {
					if (real(it)) out.push({ id: `w:${w.key}:${slot}:${index}`, slot, worn: false, wardrobe: w.key, wardrobeName: w.name, index, item: it });
				});
			}
		}
		return out;
	};
	window.plusLaundryEntry = id => window.plusLaundryEntries().find(e => e.id === id) || null;

	function wornWetKey(slot) {
		return slot.replace("_", "") + "wet";
	}
	/* Why an entry needs washing, as a list of short tags. */
	window.plusLaundryState = function (e) {
		const it = e.item;
		const tags = [];
		const d = diaperDef(it);
		if (num(it.plusDirt) >= 500) tags.push(num(it.plusDirt) >= 1500 ? "filthy" : num(it.plusDirt) >= 1000 ? "dirty" : "grubby");
		else if (num(it.plusDirt) > 0) tags.push("slightly dirty");
		if (num(it.plusSoiled) > 0) tags.push("soiled");
		if (d && d.cloth) {
			if (it.plusFailed) tags.push("failed");
			if (num(it.plusMl) > 0 || num(it.plusLb) > 0) tags.push("used");
		}
		if (e.worn) {
			const v = V();
			if (num(v[wornWetKey(e.slot)]) > 0) tags.push("wet");
		}
		return tags;
	};
	window.plusLaundryNeeds = e => window.plusLaundryState(e).length > 0;
	/* The game's own Exhibitionism 5 check (the same one wardrobes and changing rooms use). */
	window.plusLaundryExhibitionOk = function () {
		try {
			return typeof window.hasSexStat === "function" && !!window.hasSexStat("exhibitionism", 5);
		} catch (err) {
			return false;
		}
	};
	/* "" = washable, "disposable" = a used disposable (throw it away), "exhibition" = worn and the player is under Exhibitionism 5. */
	window.plusLaundryLock = function (e) {
		const d = diaperDef(e.item);
		if (d && !d.cloth) return "disposable";
		if (e.worn && !window.plusLaundryExhibitionOk()) return "exhibition";
		return "";
	};
	window.plusLaundryCanWash = e => window.plusLaundryLock(e) === "";
	window.plusLaundryName = function (e) {
		try {
			const data = setup.clothes[e.slot][clothesIndex(e.slot, e.item)];
			if (data && data.name_cap) return data.name_cap;
		} catch (err) {}
		const n = String(e.item.name || "Clothing");
		return n.charAt(0).toUpperCase() + n.slice(1);
	};

	/* ---- selection state ($plusLaundry, created on demand so old saves have nothing to migrate) ---- */
	window.plusLaundryOpen = function (mode, back, entry) {
		const v = V();
		v.plusLaundry = { mode: MODES[mode] ? mode : "home", back: back || "", entry: entry || "", sel: {}, tab: "all" };
		return v.plusLaundry;
	};
	window.plusLaundryToggle = function (id, on) {
		const L = window.plusLaundryRef();
		if (on) L.sel[id] = true;
		else delete L.sel[id];
	};
	/* "1:00, £5" or "0:40, free" */
	window.plusLaundryLabel = function () {
		const m = window.plusLaundryMinutes();
		const c = window.plusLaundryCost();
		return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}, ${c > 0 ? "£" + (c / 100).toFixed(c % 100 ? 2 : 0) : "free"}`;
	};
	window.plusLaundryRef = function () {
		const v = V();
		if (!v.plusLaundry || typeof v.plusLaundry !== "object") window.plusLaundryOpen("home", "");
		const L = v.plusLaundry;
		if (!L.sel || typeof L.sel !== "object") L.sel = {};
		if (!MODES[L.mode]) L.mode = "home";
		if (typeof L.tab !== "string") L.tab = "all";
		return L;
	};
	window.plusLaundryTabs = () => [["all", "All"], ["need", "Needs washing"], ...SLOTS.map(s => [s, SLOT_LABEL[s]])];
	window.plusLaundryTab = function (tab) {
		const L = window.plusLaundryRef();
		L.tab = window.plusLaundryTabs().some(t => t[0] === tab) ? tab : "all";
	};
	window.plusLaundryVisible = function () {
		const L = window.plusLaundryRef();
		return window.plusLaundryEntries().filter(e => (L.tab === "all" ? true : L.tab === "need" ? window.plusLaundryNeeds(e) : e.slot === L.tab));
	};
	window.plusLaundrySelect = function (what) {
		const L = window.plusLaundryRef();
		for (const e of window.plusLaundryVisible()) {
			if (!window.plusLaundryCanWash(e)) continue;
			if (what === "clear") delete L.sel[e.id];
			else if (what === "all" || (what === "need" && window.plusLaundryNeeds(e))) L.sel[e.id] = true;
		}
	};
	window.plusLaundrySelectedIds = function () {
		const L = window.plusLaundryRef();
		const live = new Set(
			window
				.plusLaundryEntries()
				.filter(e => window.plusLaundryCanWash(e))
				.map(e => e.id)
		);
		return Object.keys(L.sel).filter(id => L.sel[id] && live.has(id));
	};
	window.plusLaundryCost = () => MODES[window.plusLaundryRef().mode].cost();
	window.plusLaundryMinutes = () => MODES[window.plusLaundryRef().mode].minutes;
	window.plusLaundryCanAfford = () => num(V().money) >= window.plusLaundryCost();

	/* Clean one item in place. Worn items also lose the slot's wetness; a cloth diaper is emptied and its failure cleared. */
	function cleanEntry(e) {
		const it = e.item;
		const v = V();
		it.plusDirt = 0;
		it.plusSoiled = 0;
		const d = diaperDef(it);
		if (d && d.cloth && typeof window.plusDiaperReset === "function") window.plusDiaperReset(it);
		if (e.worn) {
			const k = wornWetKey(e.slot);
			if (Number.isFinite(v[k])) v[k] = 0;
			if (Number.isFinite(v[k.replace("wet", "wetstage")])) v[k.replace("wet", "wetstage")] = 0;
		}
	}
	/* Wash everything selected. Returns { ok, reason, washed:[names], worn:n, cost, minutes }. Time is passed by the passage. */
	window.plusLaundryWash = function () {
		const v = V();
		const L = window.plusLaundryRef();
		const mode = MODES[L.mode];
		const ids = window.plusLaundrySelectedIds();
		if (!ids.length) return { ok: false, reason: "none", washed: [], worn: 0, cost: 0, minutes: 0 };
		const cost = mode.cost();
		if (num(v.money) < cost) return { ok: false, reason: "money", washed: [], worn: 0, cost, minutes: 0 };
		const washed = [];
		let worn = 0;
		for (const id of ids) {
			const e = window.plusLaundryEntry(id);
			if (!e || !window.plusLaundryCanWash(e)) continue;
			washed.push(window.plusLaundryName(e));
			if (e.worn) worn++;
			cleanEntry(e);
		}
		if (!washed.length) return { ok: false, reason: "none", washed, worn: 0, cost: 0, minutes: 0 };
		v.money = num(v.money) - cost;
		if (mode.stat && typeof window.plusNeedsStats === "function") window.plusNeedsStats().laundromat++;
		L.sel = {};
		if (typeof window.plusBusJacketClear === "function") window.plusBusJacketClear();
		return { ok: true, reason: "", washed, worn, cost, minutes: mode.minutes };
	};
})();
