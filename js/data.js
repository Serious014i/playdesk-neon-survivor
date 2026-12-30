/* Game content: weapons, mods, enemies, waves, bosses, permanent upgrades. */
(function (root) {
  "use strict";

  var HB = (root.HB = root.HB || {});

  HB.ARENA_R = 1500;
  HB.RUN_TIME = 360;
  HB.WAVE_TIME = 30;
  HB.MAX_WEAPONS = 4;
  HB.MAX_MODS = 4;
  HB.WEAPON_MAX = 5;

  /*
   * Order matters: the seven weapons sit on a circular dial and each one
   * resonates with its two neighbours. Index 5 of every stat array is the
   * overdriven version.
   */
  HB.WEAPONS = [
    {
      id: "dart",
      name: "Pulse Dart",
      color: "#5af0ff",
      link: "gain",
      blurb: "Fires darts at the nearest enemy.",
      overName: "Rail Choir",
      overBlurb: "Huge darts that pierce everything in line.",
      dmg: [11, 12, 14, 16, 19, 26],
      cd: [0.6, 0.58, 0.54, 0.52, 0.48, 0.42],
      count: [1, 2, 2, 3, 3, 4],
      pierce: [0, 0, 1, 1, 2, 99]
    },
    {
      id: "arc",
      name: "Arc Coil",
      color: "#ffe14d",
      link: "tempo",
      blurb: "Lightning that jumps between enemies.",
      overName: "Storm Coil",
      overBlurb: "Every strike forks into two chains.",
      dmg: [15, 18, 22, 26, 31, 38],
      cd: [1.3, 1.2, 1.1, 1.0, 0.9, 0.8],
      count: [3, 4, 5, 6, 7, 8]
    },
    {
      id: "bass",
      name: "Bass Drop",
      color: "#c08bff",
      link: "bandwidth",
      blurb: "A shockwave that shoves the crowd back.",
      overName: "Subwoofer",
      overBlurb: "Hits twice, wider each time.",
      dmg: [20, 26, 33, 41, 51, 60],
      cd: [2.4, 2.25, 2.1, 1.95, 1.8, 1.7],
      radius: [112, 124, 138, 152, 168, 190]
    },
    {
      id: "dial",
      name: "Orbit Dial",
      color: "#6b97ff",
      link: "drift",
      blurb: "Orbs circle you and grind anything close.",
      overName: "Double Dial",
      overBlurb: "Adds a second ring spinning the other way.",
      dmg: [14, 18, 23, 28, 35, 42],
      count: [2, 3, 3, 4, 5, 6],
      radius: [80, 86, 92, 98, 106, 112],
      spin: [2.6, 2.7, 2.9, 3.1, 3.3, 3.6]
    },
    {
      id: "chirp",
      name: "Homing Chirps",
      color: "#6bff9b",
      link: "harmonic",
      blurb: "Small seekers that hunt on their own.",
      overName: "Full Flock",
      overBlurb: "A swarm of seekers with every call.",
      dmg: [15, 19, 23, 28, 34, 40],
      cd: [1.5, 1.4, 1.3, 1.2, 1.1, 0.95],
      count: [2, 2, 3, 4, 5, 8]
    },
    {
      id: "mine",
      name: "Echo Mine",
      color: "#ffab4d",
      link: "antenna",
      blurb: "Drops mines that burst when enemies get near.",
      overName: "Cluster Echo",
      overBlurb: "Each blast throws four smaller blasts.",
      dmg: [30, 38, 48, 60, 74, 90],
      cd: [1.9, 1.8, 1.7, 1.55, 1.4, 1.25],
      count: [1, 1, 2, 2, 3, 3],
      radius: [64, 70, 76, 82, 90, 100]
    },
    {
      id: "sweep",
      name: "Sweep Beam",
      color: "#e4ff70",
      link: "shielding",
      blurb: "A beam that turns around you like a radar.",
      overName: "Twin Sweep",
      overBlurb: "Two longer beams, back to back.",
      dmg: [10, 13, 16, 20, 25, 30],
      count: [1, 1, 1, 1, 1, 2],
      radius: [180, 200, 220, 245, 270, 310],
      spin: [1.7, 1.8, 1.9, 2.0, 2.15, 2.3]
    }
  ];

  HB.MODS = [
    { id: "gain", name: "Gain", max: 4, color: "#ff8f70", text: "+12% damage" },
    { id: "tempo", name: "Tempo", max: 4, color: "#ffe14d", text: "Weapons fire 8% faster" },
    { id: "bandwidth", name: "Bandwidth", max: 4, color: "#c08bff", text: "+11% area and reach" },
    { id: "drift", name: "Drift", max: 4, color: "#6b97ff", text: "+8% move speed" },
    { id: "harmonic", name: "Harmonic", max: 2, color: "#6bff9b", text: "+1 projectile, orb, mine or jump" },
    { id: "antenna", name: "Antenna", max: 4, color: "#ffab4d", text: "+30% pickup range, +6% XP" },
    { id: "shielding", name: "Shielding", max: 4, color: "#8fd0ff", text: "+20 max health, +0.3 repair/s, -1 damage taken" }
  ];

  HB.RESONANCES = [
    { id: "livewire", name: "Live Wire", a: "dart", b: "arc", text: "Darts that hit have a 25% chance to set off lightning." },
    { id: "thunderclap", name: "Thunderclap", a: "arc", b: "bass", text: "Every shockwave calls lightning on six enemies it hits." },
    { id: "undertow", name: "Undertow", a: "bass", b: "dial", text: "Each orb sends out its own small shockwave." },
    { id: "flightpath", name: "Flight Path", a: "dial", b: "chirp", text: "Orbs release seekers while they spin." },
    { id: "nest", name: "Nest", a: "chirp", b: "mine", text: "Every mine blast hatches two seekers." },
    { id: "burnline", name: "Burn Line", a: "mine", b: "sweep", text: "Enemies cut down by the beam explode." },
    { id: "refraction", name: "Refraction", a: "sweep", b: "dart", text: "The beam throws darts from its tip." }
  ];

  HB.ENEMIES = {
    crackle: { hp: 10, spd: 62, dmg: 7, r: 11, xp: 1, mass: 1, score: 10 },
    hiss: { hp: 8, spd: 116, dmg: 6, r: 9, xp: 1, mass: 0.7, score: 12 },
    popper: { hp: 27, spd: 58, dmg: 10, r: 15, xp: 2, mass: 1.6, score: 25 },
    bit: { hp: 6, spd: 98, dmg: 5, r: 7, xp: 1, mass: 0.5, score: 5 },
    hum: { hp: 62, spd: 42, dmg: 15, r: 20, xp: 4, mass: 4, score: 40 },
    buzzer: { hp: 22, spd: 56, dmg: 8, r: 13, xp: 2, mass: 1.2, score: 30 },
    jammer: { hp: 46, spd: 52, dmg: 17, r: 16, xp: 3, mass: 2.6, score: 40 },
    crosstalk: { hp: 1150, spd: 70, dmg: 16, r: 40, xp: 40, mass: 60, score: 1500, boss: true, title: "Crosstalk" },
    feedback: { hp: 7000, spd: 66, dmg: 24, r: 48, xp: 80, mass: 80, score: 3000, boss: true, title: "Feedback" },
    deadair: { hp: 21000, spd: 60, dmg: 30, r: 62, xp: 0, mass: 120, score: 8000, boss: true, title: "Dead Air" }
  };

  /* rate: spawns per second. cap: living enemies. mix: relative weights. */
  HB.WAVES = [
    { rate: 1.6, cap: 36, mix: { crackle: 1 } },
    { rate: 2.4, cap: 58, mix: { crackle: 5, hiss: 1 } },
    { rate: 3.3, cap: 88, mix: { crackle: 5, hiss: 2, popper: 1 }, ring: "crackle" },
    { rate: 4.4, cap: 120, mix: { crackle: 4, hiss: 2, popper: 1.5, buzzer: 0.6 }, elite: "popper", boss: "crosstalk" },
    { rate: 5.8, cap: 165, mix: { crackle: 5, hiss: 3, popper: 1.5, hum: 0.8, buzzer: 0.6 } },
    { rate: 7, cap: 210, mix: { crackle: 4, hiss: 5, popper: 2, hum: 1, buzzer: 0.8 }, ring: "hiss", elite: "hum" },
    { rate: 8.4, cap: 260, mix: { crackle: 5, hiss: 3, popper: 2, hum: 1.4, buzzer: 1, jammer: 0.7 } },
    { rate: 9.6, cap: 300, mix: { crackle: 5, hiss: 3, popper: 3, hum: 1.4, buzzer: 1, jammer: 1 }, elite: "jammer", boss: "feedback" },
    { rate: 11.5, cap: 370, mix: { crackle: 6, hiss: 4, popper: 2.5, hum: 2, buzzer: 1, jammer: 1 }, ring: "popper" },
    { rate: 13.5, cap: 440, mix: { crackle: 5, hiss: 6, popper: 3, hum: 2, buzzer: 1.2, jammer: 1.4 }, elite: "hum" },
    { rate: 15.5, cap: 510, mix: { crackle: 6, hiss: 5, popper: 3, hum: 3, buzzer: 1.2, jammer: 1.6 }, ring: "jammer" },
    { rate: 17.5, cap: 580, mix: { crackle: 7, hiss: 6, popper: 4, hum: 3, buzzer: 1.4, jammer: 2 }, elite: "popper", ring: "hiss" }
  ];

  HB.BANDS = [
    { name: "Band I", hp: 1, dmg: 1, spd: 1, watts: 1 },
    { name: "Band II", hp: 1.3, dmg: 1.15, spd: 1.03, watts: 1.4 },
    { name: "Band III", hp: 1.65, dmg: 1.3, spd: 1.06, watts: 1.8 },
    { name: "Band IV", hp: 2.1, dmg: 1.45, spd: 1.09, watts: 2.4 },
    { name: "Band V", hp: 2.7, dmg: 1.6, spd: 1.12, watts: 3.2 }
  ];

  HB.META = [
    { id: "power", name: "Core Power", max: 5, base: 30, step: 30, text: "+5% damage" },
    { id: "plating", name: "Plating", max: 5, base: 25, step: 25, text: "+8 max health" },
    { id: "thrust", name: "Thrusters", max: 4, base: 30, step: 35, text: "+3% move speed" },
    { id: "receiver", name: "Receiver", max: 4, base: 20, step: 20, text: "+12% pickup range" },
    { id: "retune", name: "Retune", max: 3, base: 40, step: 50, text: "+1 card reroll per run" },
    { id: "salvage", name: "Salvage", max: 5, base: 35, step: 30, text: "+10% watts earned" },
    { id: "backup", name: "Backup Cell", max: 1, base: 260, step: 0, text: "Restart once when destroyed" }
  ];

  /* Starting weapons other than the dart are earned, never bought. */
  HB.STARTERS = [
    { id: "dart", need: "", test: function () { return true; } },
    { id: "dial", need: "Reach level 10", test: function (s) { return s.bestLevel >= 10; } },
    { id: "arc", need: "Defeat Crosstalk", test: function (s) { return s.bossKills.crosstalk > 0; } },
    { id: "chirp", need: "Destroy 1,000 enemies in total", test: function (s) { return s.totalKills >= 1000; } },
    { id: "mine", need: "Survive 4 minutes", test: function (s) { return s.bestTime >= 240; } },
    { id: "bass", need: "Defeat Feedback", test: function (s) { return s.bossKills.feedback > 0; } },
    { id: "sweep", need: "Clear Band I", test: function (s) { return s.wins > 0; } }
  ];

  function indexById(list) {
    var map = Object.create(null);
    list.forEach(function (item, i) {
      item.index = i;
      map[item.id] = item;
    });
    return map;
  }

  HB.weaponById = indexById(HB.WEAPONS);
  HB.modById = indexById(HB.MODS);
  HB.resById = indexById(HB.RESONANCES);
  HB.metaById = indexById(HB.META);

  HB.metaCost = function (id, rank) {
    var item = HB.metaById[id];
    return item.base + item.step * rank;
  };

  HB.xpNeed = function (level) {
    return Math.floor(4 + level * 3.4 + Math.pow(level, 2.05) * 0.95);
  };
})(typeof window !== "undefined" ? window : globalThis);
