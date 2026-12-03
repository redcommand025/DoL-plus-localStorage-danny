/* DoL+ NPC accident events: now and then, while the player walks around a public place, a generic ADULT stranger has a
 * bladder or bowel accident nearby. The player may look away, offer help or ignore it. It is non-sexual, has no combat, and
 * never involves a named NPC, a student, anyone under 18, a school scene or Danny.
 *
 * There is no separate setting: the chance rides on the NPC diaper slider ($settings.npcDiaperChance, 0-100, default 0).
 * At 0 there are no events; the chance per eligible passage visit is slider% of MAX_CHANCE (4% at 100, 2% at 50).
 * A cooldown of COOLDOWN game seconds between events keeps it from being spammy. Inside an event the stranger is diapered
 * with probability slider% (rolled by generateNPC, see npc-diaper.js), otherwise they are a non-diapered stranger.
 * Nothing is stored in a save until an event actually fires ($plusNpcAcc, $plusNpcAccNext), so old saves need no migration. */
(function () {
	"use strict";
	const COOLDOWN = 2 * 60 * 60;
	const MAX_CHANCE = 0.04;
	const LEAK_CHANCE = 40;
	/* the 22 walking-around passages of the rumour fix, plus the laundromat and the supermarket */
	const EXTRA_PASSAGES = ["Plus Needs Laundromat", "Supermarket"];
	const NOTICES = [
		"Someone a few steps away stops suddenly and goes very still.",
		"You notice a stranger nearby shift uncomfortably, then freeze with a stricken look.",
		"A stranger ahead of you falters mid-step and glances around, flustered.",
	];
	const V = () => (typeof State !== "undefined" ? State.variables : window.V);
	const str = x => (typeof x === "string" ? x : "");
	window.plusNpcAccidentCooldown = COOLDOWN;
	window.plusNpcAccidentMaxChance = MAX_CHANCE;
	window.plusNpcAccidentLeakChance = LEAK_CHANCE;

	/* The NPC diaper slider, 0-100; a missing or garbage setting (old saves) counts as 0 = off. */
	window.plusNpcAccidentChance = function () {
		const v = V();
		const n = Number(v && v.settings ? v.settings.npcDiaperChance : 0);
		return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0;
	};
	/* chance per eligible passage visit, 0 to MAX_CHANCE */
	window.plusNpcAccidentVisitChance = () => (window.plusNpcAccidentChance() / 100) * MAX_CHANCE;
	window.plusNpcAccidentPassages = function () {
		const walk = window.plusContRepRemarkInfo && Array.isArray(window.plusContRepRemarkInfo.walkPass) ? window.plusContRepRemarkInfo.walkPass : [];
		return [...walk, ...EXTRA_PASSAGES];
	};
	const now = () => (typeof window.plusNowTs === "function" ? window.plusNowTs() : 0);

	/* May an event happen on this passage right now (ignoring the dice and the cooldown)? */
	window.plusNpcAccidentAllowed = function (title) {
		const v = V();
		if (!v || v.combat === 1 || v.intro || v.masturbating === 1) return false;
		const t = title || (typeof State !== "undefined" ? State.passage : "") || "";
		if (!t || /school/i.test(t) || /school/i.test(str(v.location))) return false;
		return window.plusNpcAccidentPassages().includes(t);
	};
	/* Roll for an event. Returns { kind: "wet"|"mess", back } and starts the cooldown, or null. rng is a 0-1 function for tests. */
	window.plusNpcAccidentCheck = function (title, force, rng) {
		const v = V();
		const rand = typeof rng === "function" ? rng : Math.random;
		if (!force) {
			if (window.plusNpcAccidentChance() <= 0 || !window.plusNpcAccidentAllowed(title)) return null;
			if (Number.isFinite(v.plusNpcAccNext) && now() < v.plusNpcAccNext) return null;
			if (rand() >= window.plusNpcAccidentVisitChance()) return null;
		}
		v.plusNpcAccNext = now() + COOLDOWN;
		const kind = rand() < 0.6 ? "wet" : "mess";
		v.plusNpcAcc = { kind, back: title || (typeof State !== "undefined" ? State.passage : "") || "High Street" };
		return v.plusNpcAcc;
	};
	/* Only a generic adult stranger may ever be the one: adult, not teen/student, not named, not Danny, not in a school scene. */
	window.plusNpcAccidentNpcOk = function (npc) {
		const v = V();
		if (!npc || typeof npc !== "object") return false;
		if (npc.adult !== 1 || npc.teen === 1 || npc.student || npc.nam) return false;
		if (/student|teacher|pupil|school/i.test(str(npc.role))) return false;
		const list = v && Array.isArray(v.NPCNameList) ? v.NPCNameList : [];
		if ([npc.fullDescription, npc.name].map(str).some(id => id && (list.includes(id) || /danny/i.test(id)))) return false;
		const where = [str(v && v.location), str(v && v.passage), typeof State !== "undefined" ? str(State.passage) : ""].join(" ");
		return !/school/i.test(where);
	};
	window.plusNpcAccidentNotice = function (rng) {
		const rand = typeof rng === "function" ? rng : Math.random;
		return NOTICES[Math.floor(rand() * NOTICES.length) % NOTICES.length];
	};

	/* Show the notice, with a real SugarCube link into the scene, at the top of the passage. */
	if (typeof $ !== "undefined" && typeof document !== "undefined" && $.fn) {
		$(document).on(":passagerender", function (ev) {
			try {
				const v = V();
				if (!v || v.intro || v.combat === 1 || !ev || !ev.content || !ev.passage) return;
				const ev2 = window.plusNpcAccidentCheck(ev.passage.title);
				if (!ev2) return;
				const div = document.createElement("div");
				div.className = "plus-npc-accident-notice";
				div.innerHTML = `<span class="purple">${window.plusNpcAccidentNotice()}</span> `;
				const link = document.createElement("span");
				$(link).wiki('<<link "Look over">><<goto "Plus NPC Accident">><</link>>');
				div.appendChild(link);
				div.appendChild(document.createElement("br"));
				div.appendChild(document.createElement("br"));
				ev.content.prepend(div);
			} catch (e) {
				console.warn("plusNpcAccident", e);
			}
		});
	}
})();
