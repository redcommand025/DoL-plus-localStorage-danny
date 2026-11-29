import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => readFileSync(join(root, rel), "utf8");

function load(opts = {}) {
	const window = { plusNeedsPassTotal: 0, console };
	const $ = () => ({ on() {} });
	$.on = () => {};
	const State = {
		variables: {
			plusHunger: 2000,
			plusThirst: 2000,
			plusBladder: 2000,
			plusBowels: 2000,
			stress: 0,
			stressmax: 10000,
			location: opts.location || "town",
			fame: { good: 0 },
			schoolrep: { crossdress: 0, herm: 0, continence: 0 },
			settings: {},
			combat: 0,
			intro: 0,
			masturbating: 0,
			plusContRep: 600,
			plusContRepPublic: 600,
			worn: { face: { type: [] } },
			schoolstate: opts.schoolstate || "day",
		},
		temporary: {},
		passage: opts.passage || "Oxford Street",
	};
	const Time = { days: 10, year: 2022, month: 12, monthDay: 1, dayState: "day", date: { timeStamp: 1_000_000 } };
	Math.clamp = (n, min, max) => Math.min(max, Math.max(min, n));
	const context = { window, document: {}, State, Time, Math, console, $, jQuery: $ };
	context.globalThis = context;
	vm.createContext(context);
	vm.runInContext(read("game/ModLI/plus-needs/needs.js"), context, { filename: "needs.js" });
	return { window: context.window, State, Time };
}

describe("town and school rumour comments", () => {
	it("uses substantially lower per-passage chances and a three-hour cooldown", () => {
		const { window } = load();
		const info = window.plusContRepRemarkInfo;
		assert.equal(JSON.stringify([...info.chance]), JSON.stringify([0, 0, 0, 0.02, 0.04, 0.06, 0.1]));
		assert.equal(info.cooldown, 3 * 60 * 60);
		assert.equal(JSON.stringify([...info.schoolChance]), JSON.stringify([0, 0.02, 0.03, 0.05, 0.08, 0.12]));
		assert.equal(info.schoolCooldown, 3 * 60 * 60);
		assert.equal(info.chance[3], 0.02);
		assert.equal(info.chance[6], 0.1);
	});

	it("allows remarks only while walking around open public spaces", () => {
		const { window, State } = load();
		window.plusContRepInit();
		const allowed = (location, passage, extra = {}) => {
			State.variables.location = location;
			State.passage = passage;
			Object.assign(State.variables, extra);
			return window.plusContRepRemarkAllowed(passage);
		};
		const walk = [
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
		assert.equal(JSON.stringify([...window.plusContRepRemarkInfo.walkPass]), JSON.stringify(walk));
		assert.equal(allowed("town", "Oxford Street"), true);
		assert.equal(allowed("town", "High Street"), true);
		assert.equal(allowed("park", "Park"), true);
		assert.equal(allowed("beach", "Beach"), true);
		assert.equal(allowed("market", "Connudatus Markets"), true);
		assert.equal(allowed("alley", "Residential Alleyways"), true);
		assert.equal(allowed("alley", "Commercial Alleyways"), true);
		assert.equal(allowed("alley", "Industrial Alleyways"), true);
		assert.equal(allowed("town", "Domus Alley"), true);
		assert.equal(allowed("docks", "Docks"), true);
		assert.equal(allowed("mer_pier", "Mer Pier"), true);
		for (const passage of walk) {
			assert.equal(allowed("town", passage), true, passage);
		}

		// Cinema/theater reuses $location "town"; comments must not fire while seated there.
		assert.equal(allowed("town", "Robin Walk Cinema"), false);
		assert.equal(allowed("town", "Robin Cinema Popcorn"), false);
		assert.equal(allowed("town", "Robin Cinema Superhero"), false);
		assert.equal(allowed("town", "Robin Cinema Watch"), false);
		assert.equal(allowed("town", "Robin Cinema Romance Watch"), false);
		assert.equal(allowed("town", "Robin Cinema Horror"), false);
		assert.equal(allowed("town", "Robin Cinema Listen"), false);

		assert.equal(allowed("museum", "Museum"), false);
		assert.equal(allowed("museum", "Museum Intro"), false);
		assert.equal(allowed("town", "Library"), false);
		assert.equal(allowed("town", "Temple"), false);
		assert.equal(allowed("town", "Temple Donations"), false);
		assert.equal(allowed("town", "Spa"), false);
		assert.equal(allowed("hospital", "Hospital Foyer"), false);
		assert.equal(allowed("town", "Robin Hospital"), false);
		assert.equal(allowed("arcade", "Arcade"), false);
		assert.equal(allowed("arcade", "Arcade Play"), false);
		assert.equal(allowed("arcade", "Arcade Crane"), false);
		assert.equal(allowed("pub", "Pub"), false);
		assert.equal(allowed("pub", "Pub Drink"), false);
		assert.equal(allowed("pub", "Pub Music"), false);
		assert.equal(allowed("cafe", "Ocean Breeze"), false);
		assert.equal(allowed("cafe", "Cafe Coffee"), false);
		assert.equal(allowed("cafe", "Cafe Eat"), false);
		assert.equal(allowed("cafe", "Chef Work"), false);
		assert.equal(allowed("shopping_centre", "Shopping Centre"), false);
		assert.equal(allowed("shopping_centre", "Clothing Shop"), false);
		assert.equal(allowed("town", "Clothing Shop"), false);
		assert.equal(allowed("pool", "School Girl Changing Room"), false);
		assert.equal(allowed("pool", "School Pool"), false);
		assert.equal(allowed("town", "English Play Attend"), false);
		assert.equal(allowed("town", "Science Fair"), false);
		assert.equal(allowed("beach", "Beach Party"), false);
		assert.equal(allowed("beach", "Beach Volleyball"), false);
		assert.equal(allowed("park", "Park Run"), false);
		assert.equal(allowed("market", "Stall"), false);
		assert.equal(allowed("town", "Bus Station"), false, "indoor waiting hall");
		assert.equal(allowed("town", "Street Kylar Rob"), false);
		assert.equal(allowed("town", "Connudatus Street Bench"), false);

		assert.equal(allowed("school", "Hallways"), false, "school uses the hallway widget only");
		assert.equal(allowed("school", "Oxford Street"), false);
		assert.equal(allowed("home", "Orphanage"), false);
		assert.equal(allowed("home", "Bedroom"), false);
		assert.equal(allowed("orphanage", "Orphanage"), false);
		assert.equal(allowed("flat", "Plus Flat Hallway"), false);
		assert.equal(allowed("flats", "Flats"), false);
		assert.equal(allowed("forest", "Forest"), false);
		assert.equal(allowed("lake", "Lake"), false);
		assert.equal(allowed("office", "Office Lobby"), false);
		assert.equal(allowed("adult_shop", "Adult Shop"), false);
		assert.equal(allowed("asylum", "Asylum"), false);
		assert.equal(allowed("cabin", "Eden Cabin"), false);

		assert.equal(allowed("town", "Bedroom"), false);
		assert.equal(allowed("town", "Public Toilet"), false);
		assert.equal(allowed("town", "Beach Changing Room"), false);
		assert.equal(allowed("town", "Options"), false);
		assert.equal(allowed("town", "Settings"), false);
		assert.equal(allowed("town", "Journal"), false);
		assert.equal(allowed("town", "Social"), false);
		assert.equal(allowed("town", "Adult Shop Store"), false);
		assert.equal(allowed("town", "Pharmacy"), false);
		assert.equal(allowed("town", "Robin Room Naked Sex"), false);
		assert.equal(allowed("park", "Park Encounter"), false);
		assert.equal(allowed("town", "Street Combat"), false);
		assert.equal(allowed("town", "Oxford Street", { combat: 1 }), false);
		assert.equal(allowed("town", "Oxford Street", { intro: 1 }), false);
		assert.equal(allowed("town", "Oxford Street", { masturbating: 1 }), false);
		State.variables.combat = 0;
		State.variables.intro = 0;
		State.variables.masturbating = 0;
		assert.equal(allowed("town", "Plus Needs Toilet"), false);
	});

	it("does not fire a second town remark until the cooldown has elapsed", () => {
		const { window, State, Time } = load();
		window.plusContRepInit();
		State.variables.location = "town";
		State.passage = "Oxford Street";
		const first = window.plusContRepRemarkCheck("Oxford Street", true);
		assert.ok(first.length > 0);
		assert.equal(window.plusContRepRemarkCheck("Oxford Street"), "");
		Time.date.timeStamp += 3 * 60 * 60 - 1;
		assert.equal(window.plusContRepRemarkCheck("Oxford Street"), "");
		Time.date.timeStamp += 2;
		const rand = Math.random;
		Math.random = () => 0;
		try {
			const again = window.plusContRepRemarkCheck("Oxford Street");
			assert.ok(again.length > 0);
		} finally {
			Math.random = rand;
		}
	});

	it("keeps school hallway remarks behind the same lower chance and cooldown", () => {
		const { window, State, Time } = load({ location: "school", passage: "Hallways" });
		window.plusContRepInit();
		State.variables.schoolrep.continence = 4;
		assert.ok(Math.abs(window.plusSchoolContRepRemarkChance() - 0.08) < 1e-9);
		State.variables.fame.good = 400;
		assert.ok(Math.abs(window.plusSchoolContRepRemarkChance() - 0.08 * 0.7) < 1e-9);
		State.variables.fame.good = 0;
		assert.equal(window.plusSchoolContRepRemarkCheck(true), true);
		assert.equal(window.plusSchoolContRepRemarkCheck(), false);
		Time.date.timeStamp += 3 * 60 * 60 + 1;
		const rand = Math.random;
		Math.random = () => 0;
		try {
			assert.equal(window.plusSchoolContRepRemarkCheck(), true);
		} finally {
			Math.random = rand;
		}
		assert.match(read("game/ModLI/plus-needs/widgets.twee"), /plusSchoolContRepRemarkCheck\(\)/);
		assert.doesNotMatch(read("game/ModLI/plus-needs/widgets.twee"), /0\.08, 0\.12, 0\.2, 0\.3, 0\.4/);
		assert.match(read("game/overworld-town/loc-school/hallways.twee"), /<<plusSchoolContRepRemark>>/);
	});

	it("still never has named-NPC accident or diaper remarks", () => {
		assert.doesNotMatch(read("game/ModLI/plus-needs/widgets.twee"), /plusBaileyContRepComment|plusWhitneyContRepDay/);
		assert.doesNotMatch(read("game/ModLI/plus-needs/needs.js"), /C\.npc\.(Robin|Bailey|Whitney|Kylar|Sydney|Avery)/);
	});
});
