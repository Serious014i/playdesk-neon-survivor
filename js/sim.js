/*
 * The whole game simulation, with no DOM access. It advances in fixed steps of
 * HB.STEP seconds and reports what happened through sim.events, which the
 * renderer and the audio engine drain once per frame.
 */
(function (root) {
  "use strict";

  var HB = root.HB;
  var TAU = Math.PI * 2;
  var ARENA_R = HB.ARENA_R;

  HB.STEP = 1 / 60;

  var CELL = 56;
  var GRID_N = Math.ceil((ARENA_R * 2 + CELL * 4) / CELL);
  var GRID_OFF = ARENA_R + CELL * 2;
  var MAX_BODY_R = 36;
  var FADE_AFTER = 75;

  var CAPS = { enemies: 720, darts: 260, seekers: 140, mines: 60, shots: 360, gems: 420, items: 12, rings: 40, queue: 160, events: 700 };

  function fillPool(size, make) {
    var list = new Array(size);
    for (var i = 0; i < size; i += 1) {
      list[i] = make();
    }
    list.n = 0;
    return list;
  }

  /* Pools stay packed: removing swaps the dead object past the live range. */
  function removeAt(pool, i) {
    pool.n -= 1;
    var dead = pool[i];
    pool[i] = pool[pool.n];
    pool[pool.n] = dead;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function Sim(options) {
    var opt = options || {};
    var meta = opt.meta || {};
    var i;
    this.rng = makeRng(opt.seed === undefined ? (Math.random() * 4294967296) >>> 0 : opt.seed);
    this.bandIndex = opt.band || 0;
    this.band = HB.BANDS[this.bandIndex];
    this.metaRanks = meta;
    this.viewHW = 560;
    this.viewHH = 320;

    this.time = 0;
    this.state = "play";
    this.won = false;
    this.overtime = 0;
    this.fading = false;
    this.waveIndex = -1;
    this.spawnAcc = 0;
    this.kills = 0;
    this.score = 0;
    this.combo = 0;
    this.comboT = 0;
    this.bestCombo = 0;
    this.bossKills = { crosstalk: 0, feedback: 0, deadair: 0 };
    this.bossCount = 0;
    this.finalSpawned = false;
    this.eliteTimer = -1;
    this.ringTimer = -1;
    this.damageBy = Object.create(null);

    this.level = 1;
    this.xp = 0;
    this.xpNext = HB.xpNeed(1);
    this.pendingPicks = 0;
    this.pickReason = "level";
    this.rerolls = meta.retune || 0;
    this.backups = meta.backup || 0;
    this.revived = false;

    this.weapons = Object.create(null);
    this.weaponList = [];
    this.mods = Object.create(null);
    this.modList = [];
    this.res = Object.create(null);
    this.resList = [];

    this.player = {
      x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, r: 10, face: -Math.PI / 2,
      hp: 100, maxHp: 100, invuln: 1, hurtT: 0, moving: false
    };
    this.input = { x: 0, y: 0 };

    this.enemies = fillPool(CAPS.enemies, function () {
      return {
        uid: 0, type: "", def: null, x: 0, y: 0, px: 0, py: 0, kx: 0, ky: 0, hp: 0, maxHp: 0, r: 0, spd: 0,
        dmg: 0, mass: 1, rot: 0, spin: 0, flash: 0, slow: 0, tDial: 0, tSweep: 0, phase: 0, timer: 0,
        mode: 0, ax: 0, ay: 0, shotA: 0, elite: false, boss: false, dead: false, age: 0
      };
    });
    this.darts = fillPool(CAPS.darts, function () {
      return { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, life: 0, dmg: 0, pierce: 0, r: 0, big: false, src: "", hits: [] };
    });
    this.seekers = fillPool(CAPS.seekers, function () {
      return { x: 0, y: 0, px: 0, py: 0, a: 0, spd: 0, life: 0, dmg: 0, target: null, targetUid: 0, think: 0 };
    });
    this.mines = fillPool(CAPS.mines, function () {
      return { x: 0, y: 0, age: 0, life: 0, dmg: 0, radius: 0, cluster: false };
    });
    this.shots = fillPool(CAPS.shots, function () {
      return { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, life: 0, dmg: 0, r: 0 };
    });
    this.gems = fillPool(CAPS.gems, function () {
      return { x: 0, y: 0, px: 0, py: 0, v: 0, vx: 0, vy: 0, pull: false, spd: 0, phase: 0 };
    });
    this.items = fillPool(CAPS.items, function () {
      return { x: 0, y: 0, kind: "", age: 0, picks: 0 };
    });
    this.rings = fillPool(CAPS.rings, function () {
      return { x: 0, y: 0, r: 0, max: 0, spd: 0, dmg: 0, delay: 0, kb: 0, clap: 0, src: "", mark: 0 };
    });
    this.queue = fillPool(CAPS.queue, function () {
      return { kind: 0, x: 0, y: 0, r: 0, dmg: 0, n: 0, src: "", delay: 0 };
    });
    this.events = fillPool(CAPS.events, function () {
      return { t: "", x: 0, y: 0, a: 0, b: 0, s: "" };
    });
    this.arcs = [];
    this.bosses = [];

    this.uid = 1;
    this.ringMark = 1;
    this.head = new Int32Array(GRID_N * GRID_N);
    this.next = new Int32Array(CAPS.enemies);
    this.found = new Array(CAPS.enemies);
    this.tick = 0;
    this.dialA = 0;
    this.sweepA = 0;
    this.dialR = 0;
    this.dialN = 0;
    this.sweepLen = 0;
    this.timers = { dart: 0.3, arc: 0.6, bass: 0.8, chirp: 0.5, mine: 0.4, flight: 0, refract: 0 };
    for (i = 0; i < this.head.length; i += 1) {
      this.head[i] = -1;
    }

    this.recalc();
    this.player.hp = this.player.maxHp;
    this.addWeapon(opt.starter || "dart");
  }

  Sim.prototype.emit = function (t, x, y, a, b, s) {
    var list = this.events;
    if (list.n >= list.length) {
      return;
    }
    var e = list[list.n];
    list.n += 1;
    e.t = t;
    e.x = x;
    e.y = y;
    e.a = a || 0;
    e.b = b || 0;
    e.s = s || "";
  };

  Sim.prototype.recalc = function () {
    var m = this.mods;
    var k = this.metaRanks;
    var p = this.player;
    var oldMax = p.maxHp;
    this.dmgMul = (1 + 0.12 * (m.gain || 0)) * (1 + 0.05 * (k.power || 0));
    this.cdMul = Math.pow(0.92, m.tempo || 0);
    this.areaMul = 1 + 0.11 * (m.bandwidth || 0);
    this.speed = 168 * (1 + 0.08 * (m.drift || 0)) * (1 + 0.03 * (k.thrust || 0));
    this.extra = m.harmonic || 0;
    this.pickup = 62 * (1 + 0.3 * (m.antenna || 0)) * (1 + 0.12 * (k.receiver || 0));
    this.xpMul = 1 + 0.06 * (m.antenna || 0);
    this.regen = 0.3 * (m.shielding || 0);
    this.armor = m.shielding || 0;
    p.maxHp = 100 + 20 * (m.shielding || 0) + 8 * (k.plating || 0);
    if (p.maxHp > oldMax) {
      p.hp += p.maxHp - oldMax;
    }
  };

  Sim.prototype.addWeapon = function (id) {
    if (this.weapons[id]) {
      this.weapons[id] += 1;
    } else {
      this.weapons[id] = 1;
      this.weaponList.push(id);
    }
  };

  /* Weapon level 6 is the overdriven form, stored in slot 5 of each stat. */
  Sim.prototype.stat = function (id, key) {
    var w = HB.weaponById[id];
    return w[key][this.weapons[id] - 1];
  };

  Sim.prototype.isOver = function (id) {
    return this.weapons[id] === HB.WEAPON_MAX + 1;
  };

  /* ---------------------------------------------------------------- cards */

  function describeStep(w, lvl) {
    var parts = [];
    var a = lvl - 1;
    var b = lvl;
    if (w.dmg[b] !== w.dmg[a]) {
      parts.push("Damage " + w.dmg[a] + " to " + w.dmg[b]);
    }
    if (w.count && w.count[b] !== w.count[a]) {
      var noun = { dart: "dart", arc: "jump", dial: "orb", chirp: "seeker", mine: "mine", sweep: "beam" }[w.id];
      var gained = w.count[b] - w.count[a];
      parts.push("+" + gained + " " + noun + (gained > 1 ? "s" : ""));
    }
    if (w.pierce && w.pierce[b] !== w.pierce[a]) {
      parts.push("+1 pierce");
    }
    if (parts.length < 3 && w.radius && w.radius[b] !== w.radius[a]) {
      parts.push(w.id === "sweep" ? "longer reach" : "wider");
    }
    if (parts.length < 3 && w.cd && w.cd[b] !== w.cd[a]) {
      parts.push("faster");
    }
    return parts.join(", ");
  }

  Sim.prototype.cardOptions = function () {
    var self = this;
    var out = [];
    HB.WEAPONS.forEach(function (w) {
      var lvl = self.weapons[w.id] || 0;
      if (lvl === 0) {
        if (self.weaponList.length < HB.MAX_WEAPONS) {
          out.push({ kind: "weapon", id: w.id, title: w.name, tag: "New weapon", text: w.blurb, color: w.color, level: 1, weight: self.weaponList.length < 2 ? 3 : 1.5 });
        }
      } else if (lvl < HB.WEAPON_MAX) {
        out.push({ kind: "weapon", id: w.id, title: w.name, tag: "Level " + (lvl + 1), text: describeStep(w, lvl), color: w.color, level: lvl + 1, weight: 2.4 });
      } else if (lvl === HB.WEAPON_MAX && (self.mods[w.link] || 0) >= 2) {
        out.push({ kind: "over", id: w.id, title: w.overName, tag: "Overdrive", text: w.overBlurb, color: w.color, level: lvl + 1, weight: 9 });
      }
    });
    HB.MODS.forEach(function (m) {
      var lvl = self.mods[m.id] || 0;
      if (lvl >= m.max || (lvl === 0 && self.modList.length >= HB.MAX_MODS)) {
        return;
      }
      out.push({ kind: "mod", id: m.id, title: m.name, tag: lvl ? "Level " + (lvl + 1) : "New mod", text: m.text, color: m.color, level: lvl + 1, weight: lvl ? 1.8 : 1.4 });
    });
    HB.RESONANCES.forEach(function (r) {
      if (!self.res[r.id] && (self.weapons[r.a] || 0) >= 3 && (self.weapons[r.b] || 0) >= 3) {
        out.push({ kind: "res", id: r.id, title: r.name, tag: "Resonance", text: r.text, color: HB.weaponById[r.a].color, color2: HB.weaponById[r.b].color, level: 1, weight: 8 });
      }
    });
    return out;
  };

  Sim.prototype.drawCards = function () {
    var options = this.cardOptions();
    var cards = [];
    while (cards.length < 3 && options.length) {
      var total = 0;
      var i;
      for (i = 0; i < options.length; i += 1) {
        total += options[i].weight;
      }
      var roll = this.rng() * total;
      for (i = 0; i < options.length - 1; i += 1) {
        roll -= options[i].weight;
        if (roll <= 0) {
          break;
        }
      }
      cards.push(options.splice(i, 1)[0]);
    }
    if (this.level <= 3 && this.weaponList.length < 2 && !cards.some(isNewWeapon)) {
      var fresh = options.filter(isNewWeapon);
      if (fresh.length) {
        cards[2] = fresh[Math.floor(this.rng() * fresh.length)];
      }
    }
    var fillers = [
      { kind: "heal", id: "patch", title: "Patch Up", tag: "Repair", text: "Restore 40 health.", color: "#8fffc2", level: 0 },
      { kind: "score", id: "score", title: "Clean Signal", tag: "Bonus", text: "+2,000 score.", color: "#e4ff70", level: 0 },
      { kind: "clear", id: "clear", title: "Squelch", tag: "Blast", text: "Wipe out nearby enemies.", color: "#5af0ff", level: 0 }
    ];
    while (cards.length < 3) {
      cards.push(fillers.shift());
    }
    return cards;
  };

  function isNewWeapon(card) {
    return card.kind === "weapon" && card.level === 1;
  }

  Sim.prototype.takeCard = function (card) {
    if (card.kind === "weapon" || card.kind === "over") {
      this.addWeapon(card.id);
    } else if (card.kind === "mod") {
      if (!this.mods[card.id]) {
        this.mods[card.id] = 0;
        this.modList.push(card.id);
      }
      this.mods[card.id] += 1;
      this.recalc();
    } else if (card.kind === "res") {
      this.res[card.id] = true;
      this.resList.push(card.id);
    } else if (card.kind === "heal") {
      this.heal(40);
    } else if (card.kind === "score") {
      this.score += 2000;
    } else if (card.kind === "clear") {
      this.squelch(420);
    }
    this.pendingPicks = Math.max(0, this.pendingPicks - 1);
    if (this.pendingPicks === 0) {
      this.pickReason = "level";
    }
    this.player.invuln = Math.max(this.player.invuln, 0.6);
  };

  /* ---------------------------------------------------------------- space */

  Sim.prototype.buildGrid = function () {
    var head = this.head;
    var next = this.next;
    var list = this.enemies;
    head.fill(-1);
    for (var i = 0; i < list.n; i += 1) {
      var e = list[i];
      if (e.boss) {
        continue;
      }
      var cx = clamp(((e.x + GRID_OFF) / CELL) | 0, 0, GRID_N - 1);
      var cy = clamp(((e.y + GRID_OFF) / CELL) | 0, 0, GRID_N - 1);
      var c = cy * GRID_N + cx;
      next[i] = head[c];
      head[c] = i;
    }
  };

  /* Fills this.found with enemies touching the circle. Not re-entrant. */
  Sim.prototype.query = function (x, y, r) {
    var found = this.found;
    var list = this.enemies;
    var n = 0;
    var reach = r + MAX_BODY_R;
    var x0 = clamp(((x - reach + GRID_OFF) / CELL) | 0, 0, GRID_N - 1);
    var x1 = clamp(((x + reach + GRID_OFF) / CELL) | 0, 0, GRID_N - 1);
    var y0 = clamp(((y - reach + GRID_OFF) / CELL) | 0, 0, GRID_N - 1);
    var y1 = clamp(((y + reach + GRID_OFF) / CELL) | 0, 0, GRID_N - 1);
    var e;
    var dx;
    var dy;
    var rr;
    for (var cy = y0; cy <= y1; cy += 1) {
      for (var cx = x0; cx <= x1; cx += 1) {
        for (var i = this.head[cy * GRID_N + cx]; i >= 0; i = this.next[i]) {
          e = list[i];
          if (e.dead) {
            continue;
          }
          dx = e.x - x;
          dy = e.y - y;
          rr = r + e.r;
          if (dx * dx + dy * dy < rr * rr) {
            found[n] = e;
            n += 1;
          }
        }
      }
    }
    for (var b = 0; b < this.bosses.length; b += 1) {
      e = this.bosses[b];
      dx = e.x - x;
      dy = e.y - y;
      rr = r + e.r;
      if (!e.dead && dx * dx + dy * dy < rr * rr) {
        found[n] = e;
        n += 1;
      }
    }
    return n;
  };

  Sim.prototype.nearest = function (x, y, r, skip) {
    var n = this.query(x, y, r);
    var best = null;
    var bestD = Infinity;
    for (var i = 0; i < n; i += 1) {
      var e = this.found[i];
      if (skip && skip.indexOf(e.uid) >= 0) {
        continue;
      }
      var dx = e.x - x;
      var dy = e.y - y;
      var d = Math.sqrt(dx * dx + dy * dy) - e.r;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  };

  /* --------------------------------------------------------------- damage */

  Sim.prototype.hit = function (e, dmg, src, kx, ky) {
    if (e.dead) {
      return;
    }
    var amount = dmg * this.dmgMul * (0.9 + this.rng() * 0.2);
    /* A long final fight speeds itself up, so a weak build is never stuck in it. */
    if (e.type === "deadair" && e.age > FADE_AFTER) {
      amount *= 1 + (e.age - FADE_AFTER) / 30;
      if (!this.fading) {
        this.fading = true;
        this.emit("fade", e.x, e.y, 0, 0);
      }
    }
    var dealt = Math.min(amount, e.hp);
    this.damageBy[src] = (this.damageBy[src] || 0) + dealt;
    e.hp -= amount;
    e.flash = 0.09;
    e.kx += (kx || 0) / e.mass;
    e.ky += (ky || 0) / e.mass;
    this.emit("hit", e.x, e.y - e.r, amount, e.boss ? 1 : 0, src);
    if (e.hp <= 0) {
      this.kill(e, src);
    }
  };

  Sim.prototype.kill = function (e, src) {
    e.dead = true;
    this.kills += 1;
    this.combo += 1;
    this.comboT = Math.max(0.5, 1.7 - this.combo * 0.004);
    if (this.combo > this.bestCombo) {
      this.bestCombo = this.combo;
    }
    this.score += e.def.score * (e.elite ? 8 : 1) * this.comboMult();
    this.emit(e.boss ? "bossdead" : "kill", e.x, e.y, e.r, this.combo, e.type);

    if (e.boss) {
      this.bossKills[e.type] += 1;
      this.bosses.splice(this.bosses.indexOf(e), 1);
      this.shots.n = 0;
      if (e.type === "deadair" && !this.won) {
        this.won = true;
        this.state = "won";
        this.score += 10000 + Math.round(this.player.hp) * 20;
        return;
      }
      this.dropItem("core", e.x, e.y, 3);
      for (var g = 0; g < 14; g += 1) {
        var ga = this.rng() * TAU;
        var gd = 30 + this.rng() * 90;
        this.dropGem(e.x + Math.cos(ga) * gd, e.y + Math.sin(ga) * gd, Math.ceil(e.def.xp / 14));
      }
      return;
    }

    if (e.elite) {
      this.dropItem("core", e.x, e.y, 1);
      this.dropGem(e.x, e.y, e.def.xp * 5);
    } else {
      this.dropGem(e.x, e.y, e.def.xp);
      var roll = this.rng();
      if (roll < 0.0035) {
        this.dropItem("patch", e.x, e.y, 0);
      } else if (roll < 0.0052) {
        this.dropItem("vacuum", e.x, e.y, 0);
      } else if (roll < 0.0065) {
        this.dropItem("squelch", e.x, e.y, 0);
      }
    }
    if (e.type === "popper") {
      this.enqueue(3, e.x, e.y, 0, 0, 3, "", 0);
    }
    if (src === "sweep" && this.res.burnline) {
      this.enqueue(1, e.x, e.y, 62 * this.areaMul, 20, 0, "burnline", 0.06);
    }
  };

  Sim.prototype.comboMult = function () {
    return 1 + Math.min(this.combo, 200) / 50;
  };

  /* Chained effects run from this queue so a hit never triggers a nested query. */
  Sim.prototype.enqueue = function (kind, x, y, r, dmg, n, src, delay) {
    var q = this.queue;
    if (q.n >= q.length) {
      return;
    }
    var o = q[q.n];
    q.n += 1;
    o.kind = kind;
    o.x = x;
    o.y = y;
    o.r = r;
    o.dmg = dmg;
    o.n = n;
    o.src = src;
    o.delay = delay;
  };

  Sim.prototype.runQueue = function (dt) {
    var q = this.queue;
    for (var i = q.n - 1; i >= 0; i -= 1) {
      var o = q[i];
      o.delay -= dt;
      if (o.delay > 0) {
        continue;
      }
      var kind = o.kind;
      var x = o.x;
      var y = o.y;
      var r = o.r;
      var dmg = o.dmg;
      var n = o.n;
      var src = o.src;
      removeAt(q, i);
      if (kind === 1) {
        this.explode(x, y, r, dmg, src);
      } else if (kind === 2) {
        this.chain(x, y, dmg, n, src);
      } else if (kind === 3) {
        for (var k = 0; k < n; k += 1) {
          var a = (k / n) * TAU + this.rng();
          var bit = this.spawn("bit", x + Math.cos(a) * 14, y + Math.sin(a) * 14);
          if (bit) {
            bit.kx = Math.cos(a) * 190;
            bit.ky = Math.sin(a) * 190;
          }
        }
      }
    }
  };

  Sim.prototype.explode = function (x, y, r, dmg, src) {
    var n = this.query(x, y, r);
    for (var i = 0; i < n; i += 1) {
      var e = this.found[i];
      var dx = e.x - x;
      var dy = e.y - y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      this.hit(e, dmg, src, (dx / d) * 150, (dy / d) * 150);
    }
    this.emit("boom", x, y, r, 0, src);
  };

  Sim.prototype.chain = function (x, y, dmg, jumps, src) {
    var points = [x, y];
    var used = [];
    var reach = 250 * this.areaMul;
    for (var j = 0; j < jumps; j += 1) {
      var e = this.nearest(x, y, reach, used);
      if (!e) {
        break;
      }
      used.push(e.uid);
      x = e.x;
      y = e.y;
      points.push(x, y);
      this.hit(e, dmg, src, 0, 0);
      reach = 135 * this.areaMul;
    }
    if (points.length > 2) {
      this.arcs.push({ p: points, life: 0.2, max: 0.2, seed: this.rng() * 1000 });
      this.emit("zap", points[2], points[3], points.length / 2, 0, src);
    }
  };

  Sim.prototype.hurt = function (dmg) {
    var p = this.player;
    if (p.invuln > 0 || this.state !== "play") {
      return;
    }
    var amount = Math.max(1, dmg * this.band.dmg - this.armor);
    p.hp -= amount;
    p.invuln = 0.42;
    p.hurtT = 0.35;
    this.emit("hurt", p.x, p.y, amount, 0);
    if (p.hp <= 0) {
      p.hp = 0;
      if (this.backups > 0) {
        this.backups -= 1;
        this.revive(0.5);
        this.emit("backup", p.x, p.y, 0, 0);
      } else {
        this.state = "dead";
        this.emit("dead", p.x, p.y, 0, 0);
      }
    }
  };

  Sim.prototype.heal = function (amount) {
    var p = this.player;
    p.hp = Math.min(p.maxHp, p.hp + amount);
  };

  Sim.prototype.revive = function (share) {
    var p = this.player;
    this.state = "play";
    p.hp = Math.round(p.maxHp * share);
    p.invuln = 3;
    this.shots.n = 0;
    this.squelch(380);
  };

  Sim.prototype.squelch = function (radius) {
    var p = this.player;
    var list = this.enemies;
    for (var i = 0; i < list.n; i += 1) {
      var e = list[i];
      var dx = e.x - p.x;
      var dy = e.y - p.y;
      if (e.dead || dx * dx + dy * dy > radius * radius) {
        continue;
      }
      if (e.boss || e.elite) {
        this.hit(e, 120, "squelch", 0, 0);
      } else {
        this.kill(e, "squelch");
      }
    }
    this.emit("squelch", p.x, p.y, radius, 0);
  };

  /* --------------------------------------------------------------- spawns */

  Sim.prototype.hpScale = function () {
    var m = this.time / 60;
    var curve = 1 + 0.3 * m + 0.2 * m * m;
    return curve * this.band.hp * Math.pow(1.35, this.overtime / 30);
  };

  Sim.prototype.spawnPoint = function (out) {
    var p = this.player;
    var hw = this.viewHW + 45;
    var hh = this.viewHH + 45;
    for (var tries = 0; tries < 16; tries += 1) {
      var u = this.rng() * (hw + hh) * 4;
      var x;
      var y;
      if (u < hw * 2) {
        x = -hw + u;
        y = -hh;
      } else if (u < hw * 4) {
        x = -hw + (u - hw * 2);
        y = hh;
      } else if (u < hw * 4 + hh * 2) {
        x = -hw;
        y = -hh + (u - hw * 4);
      } else {
        x = hw;
        y = -hh + (u - hw * 4 - hh * 2);
      }
      x += p.x;
      y += p.y;
      if (x * x + y * y < (ARENA_R - 30) * (ARENA_R - 30)) {
        out.x = x;
        out.y = y;
        return true;
      }
    }
    var d = Math.sqrt(p.x * p.x + p.y * p.y) || 1;
    out.x = p.x - (p.x / d) * (hw + hh) * 0.75;
    out.y = p.y - (p.y / d) * (hw + hh) * 0.75;
    return true;
  };

  var spot = { x: 0, y: 0 };

  Sim.prototype.spawn = function (type, x, y) {
    var list = this.enemies;
    if (list.n >= list.length) {
      return null;
    }
    var def = HB.ENEMIES[type];
    var e = list[list.n];
    list.n += 1;
    e.uid = this.uid;
    this.uid += 1;
    e.type = type;
    e.def = def;
    e.x = e.px = x;
    e.y = e.py = y;
    e.kx = 0;
    e.ky = 0;
    e.boss = !!def.boss;
    e.elite = false;
    e.maxHp = e.boss ? def.hp * this.band.hp * Math.pow(1.35, this.overtime / 30) : def.hp * this.hpScale();
    e.hp = e.maxHp;
    e.r = def.r;
    e.spd = def.spd * this.band.spd * (e.boss ? 1 : 0.9 + this.rng() * 0.2);
    e.dmg = def.dmg;
    e.mass = def.mass;
    e.rot = this.rng() * TAU;
    e.spin = (this.rng() - 0.5) * 2.4;
    e.flash = 0;
    e.slow = 0;
    e.tDial = 0;
    e.tSweep = 0;
    e.phase = this.rng() * TAU;
    e.timer = 1 + this.rng() * 2;
    e.mode = 0;
    e.ax = 0;
    e.ay = 0;
    e.shotA = 0;
    e.dead = false;
    e.age = 0;
    return e;
  };

  Sim.prototype.spawnElite = function (type) {
    this.spawnPoint(spot);
    var e = this.spawn(type, spot.x, spot.y);
    if (e) {
      e.elite = true;
      e.maxHp *= type === "hum" ? 7 : 9;
      e.hp = e.maxHp;
      e.r *= 1.65;
      e.dmg *= 1.4;
      e.mass *= 5;
      e.spd *= 0.9;
      this.emit("elite", e.x, e.y, 0, 0);
    }
  };

  Sim.prototype.spawnBoss = function (type) {
    this.spawnPoint(spot);
    var e = this.spawn(type, spot.x, spot.y);
    if (e) {
      e.timer = 2.4;
      this.bosses.push(e);
      this.emit("boss", e.x, e.y, 0, 0, type);
    }
    return e;
  };

  Sim.prototype.spawnRing = function (type) {
    var count = type === "jammer" ? 10 : type === "popper" ? 16 : 26;
    var p = this.player;
    var radius = Math.sqrt(this.viewHW * this.viewHW + this.viewHH * this.viewHH) * 0.98;
    for (var i = 0; i < count; i += 1) {
      var a = (i / count) * TAU;
      var x = p.x + Math.cos(a) * radius;
      var y = p.y + Math.sin(a) * radius;
      if (x * x + y * y < (ARENA_R - 20) * (ARENA_R - 20)) {
        this.spawn(type, x, y);
      }
    }
    this.emit("ring", p.x, p.y, radius, 0);
  };

  function pickMix(mix, roll) {
    var total = 0;
    var key;
    for (key in mix) {
      total += mix[key];
    }
    roll *= total;
    for (key in mix) {
      roll -= mix[key];
      if (roll <= 0) {
        return key;
      }
    }
    return "crackle";
  }

  Sim.prototype.updateWaves = function (dt) {
    var last = HB.WAVES.length - 1;
    var index = Math.floor(this.time / HB.WAVE_TIME);
    if (index !== this.waveIndex) {
      this.waveIndex = index;
      if (index <= last) {
        var w = HB.WAVES[index];
        this.eliteTimer = w.elite ? 14 : -1;
        this.ringTimer = w.ring ? 8 : -1;
        if (w.boss) {
          this.spawnBoss(w.boss);
        } else if (index > 0) {
          this.emit("wave", 0, 0, index + 1, 0);
        }
      } else if (!this.finalSpawned) {
        this.finalSpawned = true;
        this.spawnBoss("deadair");
      } else if (this.won) {
        this.eliteTimer = 10;
        this.ringTimer = 5;
        if (index % 2 === 0) {
          this.spawnBoss(index % 4 === 0 ? "feedback" : "crosstalk");
        } else {
          this.emit("wave", 0, 0, index + 1, 0);
        }
      }
    }

    var wave = HB.WAVES[Math.min(index, last)];
    if (this.eliteTimer > 0) {
      this.eliteTimer -= dt;
      if (this.eliteTimer <= 0) {
        this.spawnElite(wave.elite || "jammer");
      }
    }
    if (this.ringTimer > 0) {
      this.ringTimer -= dt;
      if (this.ringTimer <= 0) {
        this.spawnRing(wave.ring || "hiss");
      }
    }

    var ease = this.bosses.length ? (this.finalSpawned && !this.won ? Math.min(1, 0.45 + (this.time - HB.RUN_TIME) / 260) : 0.6) : 1;
    var alive = this.enemies.n;
    if (alive < wave.cap * ease) {
      this.spawnAcc += wave.rate * ease * dt;
      if (this.time > 6 && alive < wave.cap * 0.18) {
        this.spawnAcc += wave.rate * dt;
      }
    }
    while (this.spawnAcc >= 1) {
      this.spawnAcc -= 1;
      this.spawnPoint(spot);
      this.spawn(pickMix(wave.mix, this.rng()), spot.x, spot.y);
    }
  };

  /* -------------------------------------------------------------- enemies */

  Sim.prototype.shoot = function (x, y, a, spd, dmg, r) {
    var s = this.shots;
    if (s.n >= s.length) {
      return;
    }
    var b = s[s.n];
    s.n += 1;
    b.x = b.px = x;
    b.y = b.py = y;
    b.vx = Math.cos(a) * spd;
    b.vy = Math.sin(a) * spd;
    b.life = 6;
    b.dmg = dmg;
    b.r = r;
  };

  Sim.prototype.updateEnemies = function (dt) {
    var list = this.enemies;
    var p = this.player;
    var n = list.n;
    var far = Math.max(this.viewHW, this.viewHH) * 1.7 + 220;
    var parity = this.tick & 1;
    var limit = ARENA_R - 12;

    for (var i = 0; i < n; i += 1) {
      var e = list[i];
      if (e.dead) {
        continue;
      }
      e.px = e.x;
      e.py = e.y;
      e.age += dt;
      if (e.flash > 0) {
        e.flash -= dt;
      }
      var dx = p.x - e.x;
      var dy = p.y - e.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      var ux = dx / d;
      var uy = dy / d;

      if (e.boss) {
        this.updateBoss(e, dt, d, ux, uy);
      } else {
        if (d > far && !e.elite) {
          this.spawnPoint(spot);
          e.x = e.px = spot.x;
          e.y = e.py = spot.y;
          continue;
        }
        var spd = e.spd * (d > this.viewHW + 120 ? 1.5 : 1);
        var mx = ux;
        var my = uy;
        if (e.type === "hiss") {
          var weave = Math.sin(e.age * 5 + e.phase) * 0.75 * Math.min(1, d / 160);
          mx = ux - uy * weave;
          my = uy + ux * weave;
        } else if (e.type === "buzzer") {
          if (d < 210) {
            mx = -ux * 0.5 - uy * 0.6;
            my = -uy * 0.5 + ux * 0.6;
          } else if (d < 300) {
            mx = -uy * 0.7;
            my = ux * 0.7;
          }
          e.timer -= dt;
          if (e.timer <= 0 && d < 420) {
            e.timer = 2.7 + this.rng();
            this.shoot(e.x, e.y, Math.atan2(dy, dx), 150, 9 * (e.elite ? 1.4 : 1), 6);
            this.emit("shot", e.x, e.y, 0, 0);
          }
        } else if (e.type === "jammer") {
          e.timer -= dt;
          if (e.mode === 0) {
            if (e.timer <= 0 && d < 330) {
              e.mode = 1;
              e.timer = 0.7;
            }
          } else if (e.mode === 1) {
            mx = my = 0;
            e.ax = ux;
            e.ay = uy;
            if (e.timer <= 0) {
              e.mode = 2;
              e.timer = 0.55;
            }
          } else {
            mx = e.ax * 7.2;
            my = e.ay * 7.2;
            if (e.timer <= 0) {
              e.mode = 0;
              e.timer = 2.2 + this.rng() * 1.5;
            }
          }
        }
        e.x += mx * spd * dt;
        e.y += my * spd * dt;
      }

      e.rot += e.spin * dt;
      e.x += e.kx * dt;
      e.y += e.ky * dt;
      var drag = Math.exp(-7 * dt);
      e.kx *= drag;
      e.ky *= drag;

      var fromC = e.x * e.x + e.y * e.y;
      if (fromC > limit * limit) {
        var s = limit / Math.sqrt(fromC);
        e.x *= s;
        e.y *= s;
      }

      if (d < e.r * 0.86 + p.r) {
        this.hurt(e.dmg);
      }
    }

    this.buildGrid();

    /* Each enemy is pushed apart from its neighbours every other step. */
    for (i = parity; i < n; i += 2) {
      var a = list[i];
      if (a.dead || a.boss || a.mode === 2) {
        continue;
      }
      var cx = clamp(((a.x + GRID_OFF) / CELL) | 0, 1, GRID_N - 2);
      var cy = clamp(((a.y + GRID_OFF) / CELL) | 0, 1, GRID_N - 2);
      var budget = 14;
      for (var gy = cy - 1; gy <= cy + 1 && budget > 0; gy += 1) {
        for (var gx = cx - 1; gx <= cx + 1 && budget > 0; gx += 1) {
          for (var j = this.head[gy * GRID_N + gx]; j >= 0 && budget > 0; j = this.next[j]) {
            if (j === i) {
              continue;
            }
            var o = list[j];
            var sx = a.x - o.x;
            var sy = a.y - o.y;
            var want = (a.r + o.r) * 0.92;
            var dd = sx * sx + sy * sy;
            if (dd < want * want) {
              budget -= 1;
              var len = Math.sqrt(dd) || 0.01;
              var push = ((want - len) / len) * 0.42 * (o.mass / (a.mass + o.mass));
              a.x += sx * push;
              a.y += sy * push;
            }
          }
        }
      }
    }
  };

  /*
   * Bosses loop through attack modes: 0 chase, 1 wind up a dash, 2 dash,
   * 3 stream bullets. shotA counts the shots left in the current stream.
   */
  Sim.prototype.updateBoss = function (e, dt, d, ux, uy) {
    var spd = e.spd * (d > 520 ? 2.6 : 1);
    var k;
    var hpShare = e.hp / e.maxHp;
    var dmg = e.dmg * 0.55;
    e.timer -= dt;

    if (e.mode === 0) {
      e.x += ux * spd * dt;
      e.y += uy * spd * dt;
      if (e.timer <= 0) {
        e.phase = (Math.floor(e.phase) + 1) % 4;
        if (e.type === "crosstalk") {
          if (e.phase % 2 === 0) {
            e.mode = 1;
            e.timer = 0.85;
          } else {
            this.burst(e, 12, 125, dmg);
            e.timer = 2.4;
          }
        } else if (e.type === "feedback") {
          if (e.phase === 1) {
            for (k = 0; k < 7; k += 1) {
              this.spawn("hiss", e.x + Math.cos(k * 0.9) * 60, e.y + Math.sin(k * 0.9) * 60);
            }
            e.timer = 1.6;
          } else if (e.phase === 2) {
            e.mode = 1;
            e.timer = 0.75;
          } else {
            e.mode = 3;
            e.shotA = 34;
            e.timer = 0.4;
          }
        } else {
          if (e.phase === 0) {
            e.mode = 1;
            e.timer = hpShare < 0.35 ? 0.6 : 0.8;
          } else if (e.phase === 2 && hpShare < 0.7) {
            for (k = 0; k < 5; k += 1) {
              this.spawn("jammer", e.x + Math.cos(k * 1.26) * 95, e.y + Math.sin(k * 1.26) * 95);
            }
            this.burst(e, 18, 125, dmg);
            e.timer = 1.8;
          } else if (e.phase === 1) {
            this.gapRing(e, Math.atan2(uy, ux), 30, 145, dmg);
            e.timer = hpShare < 0.35 ? 1.2 : 1.9;
          } else {
            e.mode = 3;
            e.shotA = hpShare < 0.35 ? 64 : 44;
            e.timer = 0.4;
          }
        }
      }
    } else if (e.mode === 1) {
      e.ax = ux;
      e.ay = uy;
      if (e.timer <= 0) {
        e.mode = 2;
        e.timer = 0.62;
        this.emit("dash", e.x, e.y, 0, 0);
      }
    } else if (e.mode === 2) {
      e.x += e.ax * 460 * dt;
      e.y += e.ay * 460 * dt;
      if (e.timer <= 0) {
        e.mode = 0;
        e.timer = 1.5;
        if (e.type !== "crosstalk") {
          this.burst(e, 16, 130, dmg);
        }
      }
    } else {
      e.x += ux * spd * 0.35 * dt;
      e.y += uy * spd * 0.35 * dt;
      if (e.timer <= 0) {
        var arms = e.type === "deadair" ? 3 : 2;
        e.ax += 0.29;
        for (k = 0; k < arms; k += 1) {
          this.shoot(e.x, e.y, e.ax + (k / arms) * TAU, 140, dmg, 7);
        }
        e.shotA -= 1;
        e.timer = 0.085;
        if (e.shotA % 4 === 0) {
          this.emit("shot", e.x, e.y, 0, 0);
        }
        if (e.shotA <= 0) {
          e.mode = 0;
          e.timer = 1.7;
        }
      }
    }
  };

  Sim.prototype.burst = function (e, n, spd, dmg) {
    var off = this.rng() * TAU;
    for (var k = 0; k < n; k += 1) {
      this.shoot(e.x, e.y, off + (k / n) * TAU, spd, dmg, 7);
    }
    this.emit("burst", e.x, e.y, 0, 0);
  };

  /* A dense ring with one opening near the player, but never dead centre. */
  Sim.prototype.gapRing = function (e, aim, n, spd, dmg) {
    var gap = aim + (this.rng() < 0.5 ? -1 : 1) * (0.35 + this.rng() * 0.3);
    for (var k = 0; k < n; k += 1) {
      var a = (k / n) * TAU;
      var diff = Math.atan2(Math.sin(a - gap), Math.cos(a - gap));
      if (Math.abs(diff) > 0.34) {
        this.shoot(e.x, e.y, a, spd, dmg, 7);
      }
    }
    this.emit("burst", e.x, e.y, 0, 0);
  };

  /* -------------------------------------------------------------- weapons */

  Sim.prototype.fireDart = function (x, y, a, dmg, pierce, big, src) {
    var list = this.darts;
    if (list.n >= list.length) {
      return;
    }
    var o = list[list.n];
    list.n += 1;
    o.x = o.px = x;
    o.y = o.py = y;
    o.vx = Math.cos(a) * 620;
    o.vy = Math.sin(a) * 620;
    o.life = 0.95;
    o.dmg = dmg;
    o.pierce = pierce;
    o.r = big ? 11 : 6;
    o.big = big;
    o.src = src;
    o.hits.length = 0;
  };

  Sim.prototype.fireSeeker = function (x, y, a, dmg) {
    var list = this.seekers;
    if (list.n >= list.length) {
      return;
    }
    var o = list[list.n];
    list.n += 1;
    o.x = o.px = x;
    o.y = o.py = y;
    o.a = a;
    o.spd = 210;
    o.life = 3.4;
    o.dmg = dmg;
    o.target = null;
    o.targetUid = 0;
    o.think = 0.12;
  };

  Sim.prototype.addRing = function (x, y, max, dmg, delay, clap, src) {
    var list = this.rings;
    if (list.n >= list.length) {
      return;
    }
    var o = list[list.n];
    list.n += 1;
    o.x = x;
    o.y = y;
    o.r = 8;
    o.max = max;
    o.spd = max / 0.34;
    o.dmg = dmg;
    o.delay = delay;
    o.kb = 260;
    o.clap = clap;
    o.src = src;
    this.ringMark += 1;
    o.mark = this.ringMark;
    o.hits = o.hits || [];
    o.hits.length = 0;
  };

  Sim.prototype.updateWeapons = function (dt) {
    var p = this.player;
    var t = this.timers;
    var w = this.weapons;
    var i;
    var a;
    var count;
    var e;

    if (w.dart) {
      t.dart -= dt;
      if (t.dart <= 0) {
        e = this.nearest(p.x, p.y, 430, null);
        if (e) {
          t.dart = this.stat("dart", "cd") * this.cdMul;
          a = Math.atan2(e.y - p.y, e.x - p.x);
          count = this.stat("dart", "count") + this.extra;
          for (i = 0; i < count; i += 1) {
            this.fireDart(p.x, p.y, a + (i - (count - 1) / 2) * 0.13, this.stat("dart", "dmg"), this.stat("dart", "pierce"), this.isOver("dart"), "dart");
          }
          this.emit("dart", p.x, p.y, a, 0);
        } else {
          t.dart = 0.1;
        }
      }
    }

    if (w.arc) {
      t.arc -= dt;
      if (t.arc <= 0) {
        e = this.nearest(p.x, p.y, 250 * this.areaMul, null);
        if (e) {
          t.arc = this.stat("arc", "cd") * this.cdMul;
          var jumps = this.stat("arc", "count") + this.extra;
          this.chain(p.x, p.y, this.stat("arc", "dmg"), jumps, "arc");
          if (this.isOver("arc")) {
            this.enqueue(2, p.x, p.y, 0, this.stat("arc", "dmg"), jumps, "arc", 0.09);
          }
        } else {
          t.arc = 0.12;
        }
      }
    }

    if (w.bass) {
      t.bass -= dt;
      if (t.bass <= 0) {
        t.bass = this.stat("bass", "cd") * this.cdMul;
        var br = this.stat("bass", "radius") * this.areaMul;
        var bd = this.stat("bass", "dmg");
        var clap = this.res.thunderclap ? 6 : 0;
        this.addRing(p.x, p.y, br, bd, 0, clap, "bass");
        if (this.isOver("bass")) {
          this.addRing(p.x, p.y, br * 1.3, bd, 0.22, 0, "bass");
        }
        if (this.res.undertow && w.dial) {
          for (i = 0; i < this.dialN; i += 1) {
            a = this.dialA + (i / this.dialN) * TAU;
            this.addRing(p.x + Math.cos(a) * this.dialR, p.y + Math.sin(a) * this.dialR, br * 0.55, bd * 0.7, 0.1, 0, "undertow");
          }
        }
        this.emit("bass", p.x, p.y, br, 0);
      }
    }

    if (w.dial) {
      this.dialR = this.stat("dial", "radius") * this.areaMul;
      this.dialN = this.stat("dial", "count") + this.extra;
      this.dialA += this.stat("dial", "spin") * dt;
      this.dialHits(this.dialA, this.dialR, this.dialN);
      if (this.isOver("dial")) {
        this.dialHits(-this.dialA * 0.8, this.dialR * 1.65, this.dialN);
      }
      if (this.res.flightpath) {
        t.flight -= dt;
        if (t.flight <= 0 && this.enemies.n) {
          t.flight = 0.5 * this.cdMul;
          a = this.dialA + Math.floor(this.rng() * this.dialN) / this.dialN * TAU;
          this.fireSeeker(p.x + Math.cos(a) * this.dialR, p.y + Math.sin(a) * this.dialR, a + 1.2, 16);
        }
      }
    }

    if (w.chirp) {
      t.chirp -= dt;
      if (t.chirp <= 0) {
        if (this.enemies.n) {
          t.chirp = this.stat("chirp", "cd") * this.cdMul;
          count = this.stat("chirp", "count") + this.extra;
          for (i = 0; i < count; i += 1) {
            this.fireSeeker(p.x, p.y, p.face + Math.PI + (i - (count - 1) / 2) * 0.5, this.stat("chirp", "dmg"));
          }
          this.emit("chirp", p.x, p.y, 0, 0);
        } else {
          t.chirp = 0.2;
        }
      }
    }

    if (w.mine) {
      t.mine -= dt;
      if (t.mine <= 0) {
        t.mine = this.stat("mine", "cd") * this.cdMul;
        count = this.stat("mine", "count") + this.extra;
        for (i = 0; i < count; i += 1) {
          var m = this.mines;
          if (m.n >= m.length) {
            removeAt(m, 0);
          }
          var o = m[m.n];
          m.n += 1;
          a = this.rng() * TAU;
          var spread = count > 1 ? 26 + this.rng() * 46 : this.rng() * 14;
          o.x = p.x + Math.cos(a) * spread;
          o.y = p.y + Math.sin(a) * spread;
          o.age = -i * 0.06;
          o.life = 9;
          o.dmg = this.stat("mine", "dmg");
          o.radius = this.stat("mine", "radius") * this.areaMul;
          o.cluster = this.isOver("mine");
        }
      }
    }

    if (w.sweep) {
      this.sweepLen = this.stat("sweep", "radius") * this.areaMul * (1 + 0.08 * this.extra);
      this.sweepA += this.stat("sweep", "spin") * dt;
      var beams = this.stat("sweep", "count");
      for (i = 0; i < beams; i += 1) {
        this.beamHits(this.sweepA + i * Math.PI);
      }
      if (this.res.refraction) {
        t.refract -= dt;
        if (t.refract <= 0) {
          var tx = p.x + Math.cos(this.sweepA) * this.sweepLen;
          var ty = p.y + Math.sin(this.sweepA) * this.sweepLen;
          e = this.nearest(tx, ty, 260, null);
          t.refract = 0.3 * this.cdMul;
          if (e) {
            this.fireDart(tx, ty, Math.atan2(e.y - ty, e.x - tx), 15, 1, false, "refraction");
          }
        }
      }
    }
  };

  Sim.prototype.dialHits = function (angle, radius, count) {
    var p = this.player;
    var dmg = this.stat("dial", "dmg");
    var orb = 15 * Math.sqrt(this.areaMul);
    for (var i = 0; i < count; i += 1) {
      var a = angle + (i / count) * TAU;
      var x = p.x + Math.cos(a) * radius;
      var y = p.y + Math.sin(a) * radius;
      var n = this.query(x, y, orb);
      for (var j = 0; j < n; j += 1) {
        var e = this.found[j];
        if (e.tDial <= this.time) {
          e.tDial = this.time + 0.32;
          this.hit(e, dmg, "dial", Math.cos(a) * 130, Math.sin(a) * 130);
        }
      }
    }
  };

  Sim.prototype.beamHits = function (angle) {
    var p = this.player;
    var len = this.sweepLen;
    var cx = Math.cos(angle);
    var cy = Math.sin(angle);
    var dmg = this.stat("sweep", "dmg");
    var n = this.query(p.x + cx * len * 0.5, p.y + cy * len * 0.5, len * 0.5);
    for (var i = 0; i < n; i += 1) {
      var e = this.found[i];
      if (e.tSweep > this.time) {
        continue;
      }
      var rx = e.x - p.x;
      var ry = e.y - p.y;
      var along = rx * cx + ry * cy;
      var side = Math.abs(rx * cy - ry * cx);
      if (along > -e.r && along < len + e.r && side < e.r + 8) {
        e.tSweep = this.time + 0.2;
        this.hit(e, dmg, "sweep", cx * 40, cy * 40);
      }
    }
  };

  Sim.prototype.updateDarts = function (dt) {
    var list = this.darts;
    for (var i = list.n - 1; i >= 0; i -= 1) {
      var o = list[i];
      o.px = o.x;
      o.py = o.y;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.life -= dt;
      var gone = o.life <= 0;
      if (!gone) {
        var n = this.query(o.x, o.y, o.r);
        for (var j = 0; j < n; j += 1) {
          var e = this.found[j];
          if (o.hits.indexOf(e.uid) >= 0) {
            continue;
          }
          o.hits.push(e.uid);
          this.hit(e, o.dmg, o.src, o.vx * 0.13, o.vy * 0.13);
          if (this.res.livewire && o.src === "dart" && this.rng() < 0.25) {
            this.enqueue(2, e.x, e.y, 0, 12, 3 + this.extra, "livewire", 0);
          }
          if (o.pierce <= 0) {
            gone = true;
            break;
          }
          o.pierce -= 1;
        }
      }
      if (gone) {
        removeAt(list, i);
      }
    }
  };

  Sim.prototype.updateSeekers = function (dt) {
    var list = this.seekers;
    for (var i = list.n - 1; i >= 0; i -= 1) {
      var o = list[i];
      o.px = o.x;
      o.py = o.y;
      o.life -= dt;
      o.think -= dt;
      o.spd = Math.min(430, o.spd + 420 * dt);
      if (o.target && (o.target.dead || o.target.uid !== o.targetUid)) {
        o.target = null;
      }
      if (!o.target && o.think <= 0) {
        o.think = 0.15;
        var n = this.query(o.x, o.y, 340);
        if (n) {
          o.target = this.found[Math.floor(this.rng() * Math.min(n, 12))];
          o.targetUid = o.target.uid;
        }
      }
      if (o.target) {
        var want = Math.atan2(o.target.y - o.y, o.target.x - o.x);
        var diff = Math.atan2(Math.sin(want - o.a), Math.cos(want - o.a));
        o.a += clamp(diff, -8.5 * dt, 8.5 * dt);
      }
      o.x += Math.cos(o.a) * o.spd * dt;
      o.y += Math.sin(o.a) * o.spd * dt;
      var gone = o.life <= 0;
      if (!gone && this.query(o.x, o.y, 7)) {
        this.hit(this.found[0], o.dmg, "chirp", Math.cos(o.a) * 60, Math.sin(o.a) * 60);
        gone = true;
      }
      if (gone) {
        removeAt(list, i);
      }
    }
  };

  Sim.prototype.updateMines = function (dt) {
    var list = this.mines;
    for (var i = list.n - 1; i >= 0; i -= 1) {
      var o = list[i];
      o.age += dt;
      o.life -= dt;
      if (o.age < 0.3) {
        continue;
      }
      if (o.life <= 0 || this.query(o.x, o.y, 24)) {
        var x = o.x;
        var y = o.y;
        var cluster = o.cluster;
        var radius = o.radius;
        var dmg = o.dmg;
        var k;
        removeAt(list, i);
        this.explode(x, y, radius, dmg, "mine");
        if (cluster) {
          for (k = 0; k < 4; k += 1) {
            var a = (k / 4) * TAU + 0.78;
            this.enqueue(1, x + Math.cos(a) * radius, y + Math.sin(a) * radius, radius * 0.6, dmg * 0.5, 0, "mine", 0.14 + k * 0.05);
          }
        }
        if (this.res.nest) {
          this.fireSeeker(x, y, this.rng() * TAU, 18);
          this.fireSeeker(x, y, this.rng() * TAU, 18);
        }
      }
    }
  };

  Sim.prototype.updateRings = function (dt) {
    var list = this.rings;
    for (var i = list.n - 1; i >= 0; i -= 1) {
      var o = list[i];
      if (o.delay > 0) {
        o.delay -= dt;
        continue;
      }
      o.r += o.spd * dt;
      var n = this.query(o.x, o.y, Math.min(o.r, o.max));
      for (var j = 0; j < n; j += 1) {
        var e = this.found[j];
        if (o.hits.indexOf(e.uid) >= 0) {
          continue;
        }
        o.hits.push(e.uid);
        var dx = e.x - o.x;
        var dy = e.y - o.y;
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        this.hit(e, o.dmg, o.src, (dx / d) * o.kb, (dy / d) * o.kb);
        if (o.clap > 0) {
          o.clap -= 1;
          this.enqueue(2, e.x, e.y, 0, 18, 3, "thunderclap", 0.05);
        }
      }
      if (o.r >= o.max) {
        removeAt(list, i);
      }
    }
  };

  Sim.prototype.updateShots = function (dt) {
    var list = this.shots;
    var p = this.player;
    for (var i = list.n - 1; i >= 0; i -= 1) {
      var o = list[i];
      o.px = o.x;
      o.py = o.y;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.life -= dt;
      var dx = o.x - p.x;
      var dy = o.y - p.y;
      var rr = o.r * 0.8 + p.r * 0.8;
      if (dx * dx + dy * dy < rr * rr && p.invuln <= 0) {
        this.hurt(o.dmg);
        o.life = 0;
      }
      if (o.life <= 0 && i < list.n) {
        removeAt(list, i);
      }
    }
  };

  /* -------------------------------------------------------------- pickups */

  Sim.prototype.dropGem = function (x, y, v) {
    var list = this.gems;
    if (list.n >= list.length) {
      list[Math.floor(this.rng() * list.n)].v += v;
      return;
    }
    var limit = ARENA_R - 24;
    var far = Math.sqrt(x * x + y * y);
    if (far > limit) {
      x *= limit / far;
      y *= limit / far;
    }
    var g = list[list.n];
    list.n += 1;
    g.x = g.px = x;
    g.y = g.py = y;
    g.v = v;
    g.pull = false;
    g.spd = 0;
    g.phase = this.rng() * TAU;
  };

  Sim.prototype.dropItem = function (kind, x, y, picks) {
    var list = this.items;
    if (list.n >= list.length) {
      if (kind !== "core") {
        return;
      }
      removeAt(list, 0);
    }
    var limit = ARENA_R - 40;
    var far = Math.sqrt(x * x + y * y);
    if (far > limit) {
      x *= limit / far;
      y *= limit / far;
    }
    var o = list[list.n];
    list.n += 1;
    o.x = x;
    o.y = y;
    o.kind = kind;
    o.age = 0;
    o.picks = picks;
  };

  Sim.prototype.updatePickups = function (dt) {
    var p = this.player;
    var i;
    var gems = this.gems;
    var reach = this.pickup * this.pickup;
    for (i = gems.n - 1; i >= 0; i -= 1) {
      var g = gems[i];
      g.px = g.x;
      g.py = g.y;
      var dx = p.x - g.x;
      var dy = p.y - g.y;
      var dd = dx * dx + dy * dy;
      if (!g.pull) {
        if (dd < reach) {
          g.pull = true;
          g.spd = -130;
        } else {
          continue;
        }
      }
      var d = Math.sqrt(dd) || 1;
      g.spd = Math.min(900, g.spd + 1300 * dt);
      if (d < 16 || (g.spd > 0 && g.spd * dt >= d)) {
        this.gainXp(g.v);
        this.emit("gem", g.x, g.y, g.v, 0);
        removeAt(gems, i);
        continue;
      }
      g.x += (dx / d) * g.spd * dt;
      g.y += (dy / d) * g.spd * dt;
    }

    var items = this.items;
    for (i = items.n - 1; i >= 0; i -= 1) {
      var o = items[i];
      o.age += dt;
      var ix = p.x - o.x;
      var iy = p.y - o.y;
      var id = Math.sqrt(ix * ix + iy * iy) || 1;
      if (id < this.pickup) {
        o.x += (ix / id) * 260 * dt;
        o.y += (iy / id) * 260 * dt;
      }
      if (id > 26) {
        continue;
      }
      var kind = o.kind;
      var picks = o.picks;
      removeAt(items, i);
      this.emit("item", p.x, p.y, 0, 0, kind);
      if (kind === "patch") {
        this.heal(30);
      } else if (kind === "vacuum") {
        for (var k = 0; k < gems.n; k += 1) {
          gems[k].pull = true;
        }
      } else if (kind === "squelch") {
        this.squelch(520);
      } else {
        this.pendingPicks += picks;
        this.pickReason = "core";
        this.heal(picks > 1 ? 30 : 10);
      }
    }
  };

  Sim.prototype.gainXp = function (v) {
    this.xp += v * this.xpMul;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level += 1;
      this.xpNext = HB.xpNeed(this.level);
      this.pendingPicks += 1;
      this.emit("level", this.player.x, this.player.y, this.level, 0);
    }
  };

  /* ----------------------------------------------------------------- step */

  Sim.prototype.step = function (dt) {
    if (this.state !== "play") {
      return;
    }
    var p = this.player;
    var i;
    this.tick += 1;
    this.time += dt;
    if (this.won) {
      this.overtime += dt;
    }

    var ix = this.input.x;
    var iy = this.input.y;
    var il = Math.sqrt(ix * ix + iy * iy);
    if (il > 1) {
      ix /= il;
      iy /= il;
    }
    p.px = p.x;
    p.py = p.y;
    var ease = 1 - Math.exp(-16 * dt);
    p.vx += (ix * this.speed - p.vx) * ease;
    p.vy += (iy * this.speed - p.vy) * ease;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.moving = il > 0.1;
    if (p.moving) {
      p.face = Math.atan2(iy, ix);
    }
    var far = Math.sqrt(p.x * p.x + p.y * p.y);
    if (far > ARENA_R - 22) {
      p.x *= (ARENA_R - 22) / far;
      p.y *= (ARENA_R - 22) / far;
    }
    if (p.invuln > 0) {
      p.invuln -= dt;
    }
    if (p.hurtT > 0) {
      p.hurtT -= dt;
    }
    if (this.regen > 0) {
      this.heal(this.regen * dt);
    }

    this.updateWaves(dt);
    this.updateEnemies(dt);
    if (this.state === "play") {
      this.updateWeapons(dt);
      this.updateDarts(dt);
      this.updateSeekers(dt);
      this.updateMines(dt);
      this.updateRings(dt);
      this.runQueue(dt);
      this.updateShots(dt);
      this.updatePickups(dt);
    }

    for (i = this.enemies.n - 1; i >= 0; i -= 1) {
      if (this.enemies[i].dead) {
        removeAt(this.enemies, i);
      }
    }
    for (i = this.arcs.length - 1; i >= 0; i -= 1) {
      this.arcs[i].life -= dt;
      if (this.arcs[i].life <= 0) {
        this.arcs.splice(i, 1);
      }
    }
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) {
        this.combo = 0;
      }
    }
  };

  /* Watts are the permanent currency. */
  Sim.prototype.watts = function () {
    var bosses = this.bossKills.crosstalk * 20 + this.bossKills.feedback * 40;
    var raw = this.kills / 14 + this.time / 6 + bosses + (this.won ? 150 : 0);
    return Math.ceil(raw * this.band.watts * (1 + 0.1 * (this.metaRanks.salvage || 0)));
  };

  HB.Sim = Sim;
})(typeof window !== "undefined" ? window : globalThis);
