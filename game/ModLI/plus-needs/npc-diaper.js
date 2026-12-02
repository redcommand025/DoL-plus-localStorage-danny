/* DoL+ NPC diapers: a World setting ($settings.npcDiaperChance, 0-100, default 0) gives generic adult NPCs a chance to
 * wear a diaper under their clothes. It is rolled once when a generic NPC is generated (generateNPC) and stored on the NPC
 * as plusDiaper. It is NEVER applied to named NPCs, to anyone under 18 or young-adult/student NPCs (npc.teen), to NPCs made
 * in school scenes, or to Danny. The flag is also re-checked whenever it is read, so a stale or hand-edited flag on one of
 * those NPCs is ignored. The only things it changes are two plain lines of text: a note about the NPC's clothing and a
 * mention when the NPC's lower clothing comes off in the existing undress text. Nothing else about the NPC changes. */
(function () {
	"use strict";
	const V = () => (typeof State !== "undefined" ? State.variables : window.V);
	const str = x => (typeof x === "string" ? x : "");

	/* 0-100, whole number. A missing, blank or garbage setting (old saves) counts as 0. */
	window.plusNpcDiaperChance = function () {
		const v = V();
		const n = Number(v && v.settings ? v.settings.npcDiaperChance : 0);
		return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0;
	};
	/* Writes the default into old saves / old settings imports. */
	window.plusNpcDiaperEnsure = function () {
		const v = V();
		if (!v || !v.settings || typeof v.settings !== "object") return;
		if (!Number.isFinite(v.settings.npcDiaperChance)) v.settings.npcDiaperChance = 0;
		v.settings.npcDiaperChance = window.plusNpcDiaperChance();
	};

	/* Named NPCs: anyone in the game's named list (by name, full description or .nam). Danny is always excluded. */
	function isNamed(npc) {
		const v = V();
		const list = v && Array.isArray(v.NPCNameList) ? v.NPCNameList : [];
		const ids = [npc.nam, npc.fullDescription, npc.name].map(str).filter(Boolean);
		if (npc.nam) return true;
		return ids.some(id => list.includes(id) || /danny/i.test(id));
	}
	/* The game's own adult flag is what counts: adult === 1 and not teen. A young adult/student is teen === 1. */
	function isAdult(npc) {
		return npc.adult === 1 && npc.teen !== 1 && !npc.student;
	}
	/* Scenes set in or about the school never get diapered NPCs, whatever the NPC's flags say. */
	function inSchoolScene() {
		const v = V();
		if (!v) return false;
		const where = [str(v.location), str(v.passage), typeof State !== "undefined" && State.passage ? str(State.passage) : ""].join(" ");
		return /school/i.test(where);
	}
	/* May this NPC ever wear one? */
	window.plusNpcDiaperEligible = function (npc) {
		if (!npc || typeof npc !== "object") return false;
		if (!isAdult(npc) || isNamed(npc)) return false;
		if (str(npc.role) && /student|teacher|pupil|school/i.test(npc.role)) return false;
		return true;
	};
	/* Roll for one freshly generated generic NPC and store the result. Always overwrites, because NPC slots are reused. */
	window.plusNpcDiaperRoll = function (npc) {
		if (!npc || typeof npc !== "object") return false;
		let on = false;
		const chance = window.plusNpcDiaperChance();
		if (chance > 0 && window.plusNpcDiaperEligible(npc) && !inSchoolScene()) {
			const roll = typeof random === "function" ? random(1, 100) : Math.floor(Math.random() * 100) + 1;
			on = roll <= chance;
		}
		npc.plusDiaper = on;
		return on;
	};
	/* Is this NPC wearing one right now? Safe on any value, any NPC, any save. */
	window.plusNpcDiapered = function (npc) {
		return !!npc && typeof npc === "object" && npc.plusDiaper === true && window.plusNpcDiaperEligible(npc);
	};
	/* A short clothing note for the description, or "" when the NPC has none. Plain text, no macros. */
	window.plusNpcDiaperNote = function (npc) {
		if (!window.plusNpcDiapered(npc)) return "";
		const his = npc.pronoun === "m" ? "his" : npc.pronoun === "f" ? "her" : "their";
		return `The faint outline of a diaper shows under ${his} clothes.`;
	};
	/* Appended to "<<he>> removes <<his>> jeans" style undress text for the lower body: what is underneath is a diaper. */
	window.plusNpcDiaperUndress = function (npc) {
		return window.plusNpcDiapered(npc) ? ", showing a diaper underneath" : "";
	};
})();
