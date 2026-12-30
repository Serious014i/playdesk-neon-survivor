/* DOM side of the game: HUD, card screen, workshop, pause and results. */
(function () {
  "use strict";

  var HB = window.HB;
  var TAU = Math.PI * 2;
  var rem = 16;
  var SCREENS = ["title", "cards", "pause", "shop", "info", "over", "adwait"];

  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) {
      node.className = cls;
    }
    if (text !== undefined) {
      node.textContent = text;
    }
    return node;
  }

  function empty(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function setText(node, value) {
    if (node.textContent !== value) {
      node.textContent = value;
    }
  }

  function clockText(seconds) {
    var s = Math.max(0, Math.floor(seconds));
    var rest = s % 60;
    return Math.floor(s / 60) + ":" + (rest < 10 ? "0" : "") + rest;
  }

  function number(n) {
    return Math.round(n).toLocaleString("en-US");
  }

  /* One rem follows the window size, so 4K screens get a readable interface. */
  function resize() {
    var w = window.innerWidth;
    var h = window.innerHeight;
    var size = 16 * Math.sqrt((w * h) / 921600);
    var least = h < 320 ? 11.5 : h < 480 ? 13 : 14.5;
    rem = Math.max(least, Math.min(48, size));
    if (w > h * 1.2) {
      rem = Math.min(rem, Math.max(least, h / 40));
    }
    document.documentElement.style.fontSize = rem.toFixed(2) + "px";
  }

  /*
   * A cross-origin frame may only take focus after a gesture, or when it
   * already has it. Anything else is a permissions-policy error.
   */
  function focus(node) {
    var active = navigator.userActivation && navigator.userActivation.isActive;
    if (node && (active || document.hasFocus())) {
      node.focus({ preventScroll: true });
    }
  }

  function show(id) {
    var node = $(id);
    node.hidden = false;
    var first = node.querySelector(".primary:not([hidden]):not(:disabled)") || node.querySelector("button:not([hidden]):not(:disabled)");
    focus(first);
  }

  function hide(id) {
    $(id).hidden = true;
  }

  function topScreen() {
    var order = ["adwait", "info", "shop", "over", "pause", "cards", "title"];
    for (var i = 0; i < order.length; i += 1) {
      if (!$(order[i]).hidden) {
        return order[i];
      }
    }
    return null;
  }

  /* ------------------------------------------------------------------ hud */

  var hudKey = "";
  var bossShown = null;

  function buildSlots(sim) {
    var key = sim.weaponList.map(function (id) { return id + sim.weapons[id]; }).join() + "|" + sim.modList.map(function (id) { return id + sim.mods[id]; }).join() + rem;
    if (key === hudKey) {
      return;
    }
    hudKey = key;
    var box = $("hud-build");
    empty(box);
    function slot(item, level, over, col) {
      var node = el("div", "slot");
      node.style.gridColumn = String(col + 1);
      node.appendChild(HB.makeIcon({ kind: over ? "over" : "", id: item.id, color: item.color }, Math.round(rem * 1.35)));
      node.appendChild(el("i", "", over ? "" : String(level)));
      box.appendChild(node);
    }
    sim.weaponList.forEach(function (id, i) {
      slot(HB.weaponById[id], sim.weapons[id], sim.isOver(id), i);
    });
    sim.modList.forEach(function (id, i) {
      slot(HB.modById[id], sim.mods[id], false, i);
    });
  }

  function hud(sim) {
    $("xp-fill").style.transform = "scaleX(" + Math.min(1, sim.xp / sim.xpNext).toFixed(3) + ")";
    setText($("hud-level"), String(sim.level));
    setText($("hud-score"), number(sim.score));
    setText($("hud-kills"), number(sim.kills) + " down");
    buildSlots(sim);

    var left = HB.RUN_TIME - sim.time;
    if (sim.won) {
      setText($("hud-time"), clockText(sim.overtime));
      setText($("hud-goal"), "overtime");
    } else if (left > 0) {
      setText($("hud-time"), clockText(Math.ceil(left)));
      setText($("hud-goal"), "until Dead Air");
    } else {
      setText($("hud-time"), "Final fight");
      setText($("hud-goal"), "defeat Dead Air");
    }

    var boss = sim.bosses[sim.bosses.length - 1] || null;
    if (boss !== bossShown) {
      bossShown = boss;
      $("boss").hidden = !boss;
      if (boss) {
        setText($("boss-name"), boss.def.title);
      }
    }
    if (boss) {
      $("boss-fill").style.transform = "scaleX(" + Math.max(0, boss.hp / boss.maxHp).toFixed(3) + ")";
    }

    var combo = $("combo");
    if (sim.combo >= 10) {
      setText(combo, sim.combo + " combo");
      combo.style.transform = "scale(" + (1 + Math.min(0.35, sim.combo / 600)).toFixed(3) + ")";
      combo.classList.add("on");
    } else {
      combo.classList.remove("on");
    }
    var share = sim.player.hp / sim.player.maxHp;
    var danger = share < 0.35 && sim.state === "play" ? 0.35 + (0.35 - share) * 1.6 : 0;
    $("danger").style.opacity = Math.max(danger, sim.player.hurtT * 1.8).toFixed(2);
  }

  var bannerTimer = 0;
  function banner(text, alarm) {
    var node = $("banner");
    node.className = "";
    void node.offsetWidth;
    node.textContent = text;
    node.className = "show" + (alarm ? " alarm" : "");
    window.clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(function () {
      node.className = "";
      node.textContent = "";
    }, 2150);
  }

  function hint(text) {
    var node = $("hint");
    if (text) {
      node.textContent = text;
      node.classList.add("on");
    } else {
      node.classList.remove("on");
    }
  }

  /* ---------------------------------------------------------------- cards */

  function linkText(sim, card) {
    if (card.kind === "weapon") {
      var w = HB.weaponById[card.id];
      var mate = null;
      HB.RESONANCES.forEach(function (r) {
        var other = r.a === card.id ? r.b : r.b === card.id ? r.a : null;
        if (other && sim.weapons[other] && !sim.res[r.id]) {
          mate = HB.weaponById[other];
        }
      });
      if (mate) {
        return { text: "Resonates with " + mate.name, hot: true };
      }
      if (card.level > 1) {
        return { text: "Overdrive needs " + HB.modById[w.link].name + " 2", hot: false };
      }
    }
    if (card.kind === "mod") {
      for (var i = 0; i < sim.weaponList.length; i += 1) {
        var owned = HB.weaponById[sim.weaponList[i]];
        if (owned.link === card.id && !sim.isOver(owned.id)) {
          return { text: "Overdrives " + owned.name, hot: true };
        }
      }
    }
    return null;
  }

  function cards(sim, list, onPick) {
    var box = $("card-list");
    empty(box);
    setText($("cards-title"), sim.pickReason === "core" ? (sim.pendingPicks > 1 ? "Core recovered: " + sim.pendingPicks + " picks" : "Core recovered") : "Level " + (sim.level - sim.pendingPicks + 1));
    list.forEach(function (card, i) {
      var rare = card.kind === "over" || card.kind === "res";
      var node = el("button", "card" + (rare ? " rare" : ""));
      node.type = "button";
      node.style.setProperty("--tint", card.color);
      node.appendChild(HB.makeIcon(card, Math.round(rem * 3.1)));
      node.appendChild(el("span", "card-tag", card.tag));
      node.appendChild(el("span", "card-title", card.title));
      node.appendChild(el("span", "card-text", card.text));
      /* Pointer and keyboard share one highlight. A resting mouse changes nothing. */
      node.addEventListener("pointermove", function () {
        if (document.activeElement !== node) {
          focus(node);
        }
      });
      var link = linkText(sim, card);
      if (link) {
        node.appendChild(el("span", "card-link" + (link.hot ? " hot" : ""), link.text));
      }
      node.addEventListener("click", function () {
        onPick(i);
      });
      box.appendChild(node);
    });
    $("btn-reroll").hidden = sim.rerolls <= 0;
    setText($("btn-reroll"), "Reroll (" + sim.rerolls + " left)");
    $("cards").hidden = false;
    focus(box.firstChild);
  }

  /* ---------------------------------------------------------------- pause */

  function dial(sim) {
    var node = $("dial");
    var css = node.clientWidth || 200;
    var dpr = Math.min(3, window.devicePixelRatio || 1);
    node.width = Math.round(css * dpr);
    node.height = Math.round(css * dpr);
    var c = node.getContext("2d");
    c.scale(dpr, dpr);
    c.translate(css / 2, css / 2);
    var r = css * 0.36;
    var n = HB.WEAPONS.length;
    c.lineCap = "round";

    HB.RESONANCES.forEach(function (res) {
      var i = HB.weaponById[res.a].index;
      var a0 = (i / n) * TAU - Math.PI / 2 + 0.27;
      var a1 = ((i + 1) / n) * TAU - Math.PI / 2 - 0.27;
      var both = sim.weapons[res.a] && sim.weapons[res.b];
      c.strokeStyle = sim.res[res.id] ? "#ffd95a" : both ? "#8c7f4d" : "#34323f";
      c.lineWidth = sim.res[res.id] ? 5 : 2.5;
      c.setLineDash(sim.res[res.id] ? [] : [3, 6]);
      c.beginPath();
      c.arc(0, 0, r, a0, a1);
      c.stroke();
    });
    c.setLineDash([]);

    HB.WEAPONS.forEach(function (w, i) {
      var a = (i / n) * TAU - Math.PI / 2;
      var x = Math.cos(a) * r;
      var y = Math.sin(a) * r;
      var lvl = sim.weapons[w.id] || 0;
      c.globalAlpha = lvl ? 1 : 0.3;
      HB.paintIcon(c, w.id, x, y, css * 0.115, w.color, 2.2);
      if (lvl) {
        c.fillStyle = "#f4f3ea";
        c.font = "700 " + Math.max(10, css * 0.047) + "px 'Avenir Next', 'Segoe UI', Roboto, Arial, sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(sim.isOver(w.id) ? "OD" : String(lvl), Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3);
      }
      c.globalAlpha = 1;
    });

    sim.modList.forEach(function (id, i) {
      var m = HB.modById[id];
      var x = (i - (sim.modList.length - 1) / 2) * css * 0.125;
      HB.paintIcon(c, id, x, -css * 0.02, css * 0.085, m.color, 2.2);
      c.fillStyle = "#b3b0bf";
      c.font = "700 " + Math.max(9, css * 0.042) + "px 'Avenir Next', 'Segoe UI', Roboto, Arial, sans-serif";
      c.textAlign = "center";
      c.fillText(String(sim.mods[id]), x, css * 0.065);
    });

    var names = sim.resList.map(function (id) { return HB.resById[id].name; });
    setText($("dial-text"), names.length ? "Resonating: " + names.join(", ") : "Neighbours on the dial resonate at level 3.");
  }

  /* ----------------------------------------------------------------- shop */

  function lockIcon() {
    var c = el("canvas");
    var size = Math.round(rem * 1.2);
    c.width = size * 2;
    c.height = size * 2;
    c.style.cssText = "position:absolute;width:" + size + "px;height:" + size + "px;opacity:1";
    var k = c.getContext("2d");
    k.scale(size / 12, size / 12);
    k.fillStyle = "#d5d3dc";
    k.fillRect(5, 11, 14, 10);
    k.strokeStyle = "#d5d3dc";
    k.lineWidth = 2.4;
    k.beginPath();
    k.arc(12, 9.5, 4.2, Math.PI, 0);
    k.lineTo(16.2, 12);
    k.moveTo(7.8, 9.5);
    k.lineTo(7.8, 12);
    k.stroke();
    return c;
  }

  function shop(onChange) {
    var save = HB.save;
    var watts = $("shop-watts");
    var starters = $("starter-list");
    var list = $("meta-list");
    setText(watts, number(save.watts) + " watts");

    var had = document.activeElement && document.activeElement.getAttribute("data-key");
    empty(starters);
    HB.STARTERS.forEach(function (s) {
      var w = HB.weaponById[s.id];
      var open = s.test(save);
      var b = el("button", "starter" + (open ? "" : " locked"));
      b.type = "button";
      b.setAttribute("data-key", "s-" + s.id);
      b.setAttribute("aria-pressed", save.starter === s.id ? "true" : "false");
      b.setAttribute("aria-label", open ? w.name : w.name + ", locked. " + s.need);
      b.appendChild(HB.makeIcon({ id: s.id, color: w.color }, Math.round(rem * 2.3)));
      if (!open) {
        b.appendChild(lockIcon());
      }
      b.addEventListener("click", function () {
        HB.audio.play("click");
        if (open) {
          save.starter = s.id;
          onChange();
          shop(onChange);
        } else {
          setText($("starter-text"), w.name + " unlocks: " + s.need + ".");
        }
      });
      starters.appendChild(b);
    });
    var chosen = HB.weaponById[save.starter];
    setText($("starter-text"), chosen.name + ": " + chosen.blurb);

    empty(list);
    HB.META.forEach(function (m) {
      var rank = save.meta[m.id] || 0;
      var row = el("div", "meta");
      row.appendChild(el("b", "", m.name));
      row.appendChild(el("span", "", m.text));
      var pips = el("div", "pips");
      for (var i = 0; i < m.max; i += 1) {
        pips.appendChild(el("i", i < rank ? "on" : ""));
      }
      row.appendChild(pips);
      var full = rank >= m.max;
      var cost = full ? 0 : HB.metaCost(m.id, rank);
      var buy = el("button", "", full ? "Maxed" : String(cost));
      buy.type = "button";
      buy.setAttribute("data-key", "m-" + m.id);
      buy.setAttribute("aria-label", full ? m.name + " is maxed" : "Buy " + m.name + " for " + cost + " watts");
      buy.disabled = full || save.watts < cost;
      buy.addEventListener("click", function () {
        if (save.watts < cost) {
          return;
        }
        save.watts -= cost;
        save.meta[m.id] = rank + 1;
        HB.audio.play("pick", true);
        onChange();
        shop(onChange);
      });
      row.appendChild(buy);
      list.appendChild(row);
    });
    if (had) {
      var again = $("shop").querySelector('[data-key="' + had + '"]:not(:disabled)') || $("btn-shop-close");
      focus(again);
    }
  }

  /* ---------------------------------------------------------------- title */

  function title() {
    var save = HB.save;
    $("band-row").hidden = save.bandOpen === 0;
    setText($("band-name"), HB.BANDS[save.band].name);
    $("band-down").disabled = save.band <= 0;
    $("band-up").disabled = save.band >= save.bandOpen;
    setText($("title-watts"), save.watts ? number(save.watts) + " W" : "");
    setText($("title-best"), save.runs ? "Best score " + number(save.bestScore) : "");
  }

  /* -------------------------------------------------------------- results */

  var SOURCE_NAMES = { squelch: "Squelch" };

  function over(sim, info) {
    var win = info.win;
    setText($("over-title"), win ? "Channel clear" : "Signal lost");
    $("over-title").className = win ? "win" : "";
    setText($("over-sub"), info.sub);
    var stats = $("over-stats");
    empty(stats);
    [
      ["Score", number(sim.score), info.best.score],
      ["Time", clockText(sim.time), info.best.time],
      ["Level", String(sim.level), info.best.level],
      ["Destroyed", number(sim.kills), false],
      ["Best combo", number(sim.bestCombo), info.best.combo],
      ["Band", HB.BANDS[sim.bandIndex].name.replace("Band ", ""), false]
    ].forEach(function (row) {
      var box = el("div", row[2] ? "best" : "");
      box.appendChild(el("dt", "", row[2] ? row[0] + " (best)" : row[0]));
      box.appendChild(el("dd", "", row[1]));
      stats.appendChild(box);
    });

    var damage = $("over-damage");
    empty(damage);
    var rows = Object.keys(sim.damageBy).map(function (key) {
      var w = HB.weaponById[key];
      var r = HB.resById[key];
      return {
        name: w ? w.name : r ? r.name : SOURCE_NAMES[key] || key,
        color: w ? w.color : r ? "#ffd95a" : "#5af0ff",
        v: sim.damageBy[key]
      };
    }).sort(function (a, b) { return b.v - a.v; });
    var total = rows.reduce(function (sum, row) { return sum + row.v; }, 0) || 1;
    rows.slice(0, 5).forEach(function (row) {
      var line = el("div", "bar");
      line.appendChild(el("span", "", row.name));
      var fill = el("u");
      fill.style.background = row.color;
      fill.style.width = Math.max(2, (row.v / rows[0].v) * 100).toFixed(1) + "%";
      line.appendChild(fill);
      line.appendChild(el("em", "", Math.round((row.v / total) * 100) + "%"));
      damage.appendChild(line);
    });

    setText($("over-watts"), "+" + number(info.earned) + " watts");
    $("btn-revive").hidden = !info.canRevive;
    setText($("btn-revive"), HB.ads.hosted ? "Watch ad to revive" : "Revive once");
    $("btn-double").hidden = !info.canDouble;
    setText($("btn-double"), HB.ads.hosted ? "Watch ad for double watts" : "Double your watts");
    $("btn-overtime").hidden = !info.canOvertime;
    setText($("over-note"), info.note || "");
    show("over");
  }

  function flash(strength) {
    var node = $("flash");
    node.style.transition = "none";
    node.style.opacity = String(strength);
    void node.offsetWidth;
    node.style.transition = "opacity 0.5s";
    node.style.opacity = "0";
  }

  /* Arrow keys walk the buttons of whichever screen is on top. */
  function moveFocus(step) {
    var id = topScreen();
    if (!id) {
      return;
    }
    var list = Array.prototype.filter.call($(id).querySelectorAll("button"), function (b) {
      return !b.disabled && b.offsetParent !== null;
    });
    if (!list.length) {
      return;
    }
    var at = list.indexOf(document.activeElement);
    var next = at < 0 ? 0 : (at + step + list.length) % list.length;
    focus(list[next]);
  }

  HB.ui = {
    $: $,
    screens: SCREENS,
    show: show,
    focus: focus,
    hide: hide,
    topScreen: topScreen,
    resize: resize,
    hud: hud,
    banner: banner,
    hint: hint,
    cards: cards,
    dial: dial,
    shop: shop,
    title: title,
    over: over,
    flash: flash,
    moveFocus: moveFocus,
    number: number,
    resetHud: function () {
      hudKey = "";
      bossShown = null;
      $("boss").hidden = true;
      $("danger").style.opacity = "0";
      $("combo").classList.remove("on");
      $("banner").className = "";
      $("banner").textContent = "";
      hint("");
    }
  };
})();
