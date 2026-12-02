/* DoL+ laundry: a wardrobe-style screen. The player picks any clothing they own (from the wardrobes available here)
 * or are wearing, and washes it. Washing clears dirt, soiling and wetness; a cloth diaper is also emptied and loses its
 * failure state. A machine holds at most 10 pieces per wash.
 * Washing clothes you are wearing means waiting without them, so each worn row needs the game's own Exhibitionism
 * (hasSexStat): 3 for over-upper, upper, over-lower and lower, 5 for underwear (a worn cloth diaper counts as underwear).
 * The orphanage loft is private and needs none. Stored clothes never need any.
 * A wash that includes worn items raises exhibitionism with the game's own <<exhibitionismN>> widget, by how exposed the
 * player ends up (underwear washed = fully bare, otherwise partly exposed), except at the loft. At the laundromat an
 * exposed player may be walked in on by a generic stranger (a non-sexual embarrassment scene); the wash still completes.
 * Disposable diapers cannot be washed (they are thrown away). */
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
	const MAX_ITEMS = 10;
	/* worn-item Exhibitionism levels by slot; anything not listed (and the loft) needs none */
	const SLOT_LEVEL = { over_upper: 3, upper: 3, over_lower: 3, lower: 3, under_upper: 5, under_lower: 5 };
	/* minutes and pence per wash. The laundromat keeps its original price (window.plusLaundromatCost, 500p) and hour. */
	const MODES = {
		laundromat: { label: "Laundromat", minutes: 60, cost: () => (Number.isFinite(window.plusLaundromatCost) ? window.plusLaundromatCost : 500), stat: true },
		flat: { label: "Bathroom tub", minutes: 40, cost: () => 0 },
		home: { label: "Wash basin", minutes: 40, cost: () => 0 },
		/* the orphanage loft: private, so no Exhibitionism needed, no gain and no encounter */
		loft: { label: "Loft basin", minutes: 40, cost: () => 0, exempt: true },
	};
	/* chance (out of 100) that someone walks in on an exposed player at the laundromat: partly exposed, fully bare */
	const ENCOUNTER_CHANCE = { 1: 12, 2: 35 };
	window.plusLaundryMax = MAX_ITEMS;
	window.plusLaundrySlotLevel = SLOT_LEVEL;
	window.plusLaundryEncounterChance = ENCOUNTER_CHANCE;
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
	/* The game's own Exhibitionism check (the same one wardrobes and changing rooms use). */
	window.plusLaundryExhibitionOk = function (level) {
		try {
			return typeof window.hasSexStat === "function" && !!window.hasSexStat("exhibitionism", level || 5);
		} catch (err) {
			return false;
		}
	};
	/* Exhibitionism a worn entry needs here: 3 (outer layers) or 5 (underwear, diapers); 0 for stored clothes or at the loft. */
	window.plusLaundryNeedLevel = function (e) {
		if (!e.worn) return 0;
		const mode = MODES[window.plusLaundryRef().mode];
		if (mode && mode.exempt) return 0;
		return SLOT_LEVEL[e.slot] || 5;
	};
	/* "" = washable, "disposable" = a used disposable (throw it away), "exhibition" = worn and the player is under that row's level. */
	window.plusLaundryLock = function (e) {
		const d = diaperDef(e.item);
		if (d && !d.cloth) return "disposable";
		const need = window.plusLaundryNeedLevel(e);
		if (need && !window.plusLaundryExhibitionOk(need)) return "exhibition";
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
	/* Returns false (and selects nothing) when the machine already holds 10. */
	window.plusLaundryToggle = function (id, on) {
		const L = window.plusLaundryRef();
		let ok = true;
		if (on) {
			if (!L.sel[id] && window.plusLaundrySelectedIds().length >= MAX_ITEMS) ok = false;
			else L.sel[id] = true;
		} else delete L.sel[id];
		window.plusLaundryRefreshCount();
		return ok;
	};
	/* "7/10" */
	window.plusLaundryCount = () => `${window.plusLaundrySelectedIds().length}/${MAX_ITEMS}`;
	window.plusLaundryFull = () => window.plusLaundrySelectedIds().length >= MAX_ITEMS;
	/* Keep every on-screen counter in step with the selection without redrawing the list. */
	window.plusLaundryRefreshCount = function () {
		if (typeof document === "undefined" || !document || typeof document.querySelectorAll !== "function") return;
		const text = window.plusLaundryCount();
		const full = window.plusLaundryFull();
		document.querySelectorAll(".plus-laundry-count").forEach(el => {
			el.textContent = text;
			el.classList.toggle("red", full);
		});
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
		let count = window.plusLaundrySelectedIds().length;
		for (const e of window.plusLaundryVisible()) {
			if (!window.plusLaundryCanWash(e)) continue;
			if (what === "clear") delete L.sel[e.id];
			else if ((what === "all" || (what === "need" && window.plusLaundryNeeds(e))) && !L.sel[e.id]) {
				if (count >= MAX_ITEMS) break;
				L.sel[e.id] = true;
				count++;
			}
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
		return Object.keys(L.sel)
			.filter(id => L.sel[id] && live.has(id))
			.slice(0, MAX_ITEMS);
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
	/* How exposed the player is left by washing these worn entries: 0 none worn, 1 partly (outer layers only),
	 * 2 fully bare (any underwear or diaper in the wash). */
	window.plusLaundryExposure = function (entries) {
		const worn = entries.filter(e => e && e.worn);
		if (!worn.length) return 0;
		return worn.some(e => e.slot === "under_upper" || e.slot === "under_lower") ? 2 : 1;
	};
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
		const done = [];
		for (const id of ids) {
			const e = window.plusLaundryEntry(id);
			if (!e || !window.plusLaundryCanWash(e)) continue;
			washed.push(window.plusLaundryName(e));
			if (e.worn) worn++;
			done.push(e);
			cleanEntry(e);
		}
		if (!washed.length) return { ok: false, reason: "none", washed, worn: 0, cost: 0, minutes: 0 };
		v.money = num(v.money) - cost;
		if (mode.stat && typeof window.plusNeedsStats === "function") window.plusNeedsStats().laundromat++;
		L.sel = {};
		if (typeof window.plusBusJacketClear === "function") window.plusBusJacketClear();
		const exposure = mode.exempt ? 0 : window.plusLaundryExposure(done);
		/* the loft is private: worn washes there never raise exhibitionism or draw a visitor, so exposure stays 0 */
		const chance = mode.stat && exposure ? ENCOUNTER_CHANCE[exposure] || 0 : 0;
		return { ok: true, reason: "", washed, worn, cost, minutes: mode.minutes, exposure, chance, private: !!mode.exempt };
	};
})();
