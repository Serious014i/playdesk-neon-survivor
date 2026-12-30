/* Ties everything together: the loop, game modes, saving and ad breaks. */
(function () {
  "use strict";

  var HB = window.HB;
  var ui = HB.ui;
  var $ = ui.$;
  var render = HB.render;
  var audio = HB.audio;
  var save = HB.save;
  var STEP = HB.STEP;

  /* title, play, cards, paused, ending, over, ad */
  var mode = "title";
  var sim = null;
  var acc = 0;
  var lastTime = 0;
  var slow = 0;
  var endTimer = 0;
  var cardList = [];
  var cardsAt = 0;
  var banked = null;
  var usedDouble = false;
  var interstitialDue = false;
  var hintStage = -1;
  var moved = 0;
  var hudTick = 0;
  var modeBeforeShop = "title";
  var frameAvg = 16;
  var frameCount = 0;
  var calmQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var isTouch = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);

  function setMode(next) {
    mode = next;
    HB.input.enabled = next === "play";
    $("btn-pause").hidden = next !== "play";
    $("btn-info").hidden = !(next === "title" || next === "paused");
    $("hud").hidden = next === "title" || next === "over";
    $("btn-mute").hidden = next === "play" && window.innerWidth < 420;
  }

  function newSim(options) {
    sim = new HB.Sim(options);
    fitView();
    acc = 0;
    render.reset();
  }

  function fitView() {
    var v = render.view;
    if (sim) {
      sim.viewHW = v.w / v.scale / 2;
      sim.viewHH = v.h / v.scale / 2;
    }
  }

  /* ----------------------------------------------------------------- runs */

  function startRun() {
    newSim({ band: save.band, meta: save.meta, starter: save.starter });
    banked = { kills: 0, watts: 0, bosses: { crosstalk: 0, feedback: 0, deadair: 0 }, win: false, counted: false };
    usedDouble = false;
    slow = 0;
    moved = 0;
    hintStage = save.runs < 2 ? 0 : -1;
    ui.resetHud();
    ui.hide("over");
    ui.hide("pause");
    ui.hide("cards");
    setMode("play");
    audio.hold(false);
    HB.input.clear();
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    if (hintStage === 0) {
      ui.hint(isTouch ? "Drag anywhere to move. Weapons fire on their own." : "Move with WASD or the arrow keys. Weapons fire on their own.");
    } else {
      ui.banner("Wave 1", false);
    }
  }

  function playFromTitle() {
    if (mode !== "title" || !$("shop").hidden || !$("info").hidden) {
      return;
    }
    audio.unlock();
    audio.play("pick", true);
    var title = $("title");
    title.classList.add("leaving");
    window.setTimeout(function () {
      title.hidden = true;
      title.classList.remove("leaving");
    }, 360);
    startRun();
  }

  function goTitle() {
    ui.hide("over");
    ui.hide("pause");
    ui.hide("cards");
    ui.resetHud();
    setMode("title");
    startDemo();
    ui.title();
    ui.show("title");
    audio.hold(false);
  }

  /* Behind the title a run plays itself, slowly circling the dish. */
  function startDemo() {
    newSim({ starter: "sweep", meta: { power: 5, plating: 5 } });
    sim.addWeapon("dial");
    sim.addWeapon("dial");
    sim.addWeapon("dart");
    sim.addWeapon("dart");
    /* Skips ahead to a busy stretch between the first two bosses. */
    sim.time = 122;
    sim.waveIndex = 4;
  }

  function steerDemo() {
    var a = sim.time * 0.35;
    sim.input.x = Math.cos(a);
    sim.input.y = Math.sin(a);
    sim.player.hp = sim.player.maxHp;
    sim.player.invuln = 0.2;
    sim.pendingPicks = 0;
    if (sim.time > 206) {
      startDemo();
    }
  }

  /* Adds only what is new since the last call, so reviving never pays twice. */
  function bank() {
    var best = {
      score: sim.score > save.bestScore,
      time: sim.time > save.bestTime,
      level: sim.level > save.bestLevel,
      combo: sim.bestCombo > save.bestCombo
    };
    var watts = sim.watts();
    var gained = watts - banked.watts;
    save.watts += gained;
    banked.watts = watts;
    save.totalKills += sim.kills - banked.kills;
    banked.kills = sim.kills;
    Object.keys(banked.bosses).forEach(function (key) {
      save.bossKills[key] += sim.bossKills[key] - banked.bosses[key];
      banked.bosses[key] = sim.bossKills[key];
    });
    save.bestScore = Math.max(save.bestScore, Math.round(sim.score));
    save.bestTime = Math.max(save.bestTime, Math.floor(sim.time));
    save.bestLevel = Math.max(save.bestLevel, sim.level);
    save.bestCombo = Math.max(save.bestCombo, sim.bestCombo);
    if (!banked.counted) {
      banked.counted = true;
      save.runs += 1;
    }
    var opened = "";
    if (sim.won && !banked.win) {
      banked.win = true;
      save.wins += 1;
      if (sim.bandIndex === save.bandOpen && save.bandOpen < HB.BANDS.length - 1) {
        save.bandOpen += 1;
        save.band = save.bandOpen;
        opened = HB.BANDS[save.bandOpen].name + " is open: tougher static, more watts.";
      }
    }
    HB.persist();
    return { best: best, gained: gained, opened: opened };
  }

  function starterKeys() {
    return HB.STARTERS.filter(function (s) { return s.test(save); }).map(function (s) { return s.id; });
  }

  function finishRun() {
    var before = starterKeys();
    var result = bank();
    var fresh = starterKeys().filter(function (id) { return before.indexOf(id) < 0; });
    var note = "";
    if (fresh.length) {
      note = "New starting weapon: " + fresh.map(function (id) { return HB.weaponById[id].name; }).join(", ");
    }
    var win = sim.state === "won";
    var sub;
    if (win) {
      sub = result.opened || "Dead Air is off the dish.";
    } else if (sim.won) {
      sub = "You had already won. Overtime was extra.";
    } else if (sim.finalSpawned) {
      sub = "Dead Air had " + Math.max(1, Math.ceil(bossShare("deadair") * 100)) + "% left.";
    } else {
      sub = clockTo(HB.RUN_TIME - sim.time) + " short of the final fight.";
    }
    interstitialDue = true;
    setMode("over");
    ui.over(sim, {
      win: win,
      sub: sub,
      best: result.best,
      earned: banked.watts,
      canRevive: !win && !sim.revived,
      canDouble: !usedDouble && banked.watts > 0,
      canOvertime: win,
      note: note
    });
  }

  function bossShare(type) {
    for (var i = 0; i < sim.bosses.length; i += 1) {
      if (sim.bosses[i].type === type) {
        return sim.bosses[i].hp / sim.bosses[i].maxHp;
      }
    }
    return 0;
  }

  function clockTo(seconds) {
    var s = Math.max(1, Math.ceil(seconds));
    var m = Math.floor(s / 60);
    return m ? m + " min " + (s % 60) + " s" : s + " s";
  }

  /* ---------------------------------------------------------------- cards */

  function openCards() {
    cardList = sim.drawCards();
    cardsAt = performance.now();
    setMode("cards");
    HB.input.dropPointer();
    ui.hint("");
    ui.cards(sim, cardList, pickCard);
  }

  function pickCard(index) {
    /* A short guard keeps a held key or a stray tap from picking blindly. */
    if (mode !== "cards" || performance.now() - cardsAt < 260 || !cardList[index]) {
      return;
    }
    var card = cardList[index];
    var rare = card.kind === "over" || card.kind === "res";
    sim.takeCard(card);
    audio.play("pick", rare);
    render.consume(sim.events);
    sim.events.n = 0;
    if (rare) {
      ui.banner(card.title, false);
      render.view.shake = render.view.calm ? 0 : 0.5;
    }
    if (sim.pendingPicks > 0) {
      openCards();
      return;
    }
    ui.hide("cards");
    setMode("play");
  }

  function reroll() {
    if (mode === "cards" && sim.rerolls > 0) {
      sim.rerolls -= 1;
      audio.play("click");
      openCards();
    }
  }

  /* ---------------------------------------------------------------- pause */

  function pause() {
    if (mode !== "play") {
      return;
    }
    setMode("paused");
    HB.input.clear();
    audio.hold(true);
    ui.show("pause");
    ui.dial(sim);
  }

  function resume() {
    if (mode !== "paused") {
      return;
    }
    ui.hide("pause");
    setMode("play");
    audio.hold(false);
    sim.player.invuln = Math.max(sim.player.invuln, 0.5);
  }

  /* ------------------------------------------------------------------ ads */

  function adBreak(placement, reason, done) {
    var from = mode;
    if (!HB.ads.hosted) {
      HB.ads.request(placement, reason, done);
      return;
    }
    setMode("ad");
    audio.hold(true);
    $("btn-ad-skip").hidden = true;
    ui.show("adwait");
    var offer = window.setTimeout(function () {
      $("btn-ad-skip").hidden = false;
      ui.focus($("btn-ad-skip"));
    }, 9000);
    HB.ads.request(placement, reason, function (status) {
      window.clearTimeout(offer);
      ui.hide("adwait");
      setMode(from);
      if (!document.hidden) {
        audio.hold(false);
      }
      done(status);
    });
  }

  function playAgain() {
    if (!interstitialDue) {
      startRun();
      return;
    }
    interstitialDue = false;
    adBreak("interstitial", "rematch", function (status) {
      startRun();
      if (status === "timeout") {
        /* The host may still be covering the frame, so wait for the player. */
        pause();
      }
    });
  }

  function rewarded(status) {
    return status === "completed" || status === "standalone";
  }

  function adNote(status) {
    ui.$("over-note").textContent = status === "skipped" ? "Ad skipped, so no reward this time." : "No ad is available right now.";
  }

  function revive() {
    adBreak("rewarded", "revive", function (status) {
      if (!rewarded(status)) {
        adNote(status);
        ui.focus($("btn-again"));
        return;
      }
      sim.revived = true;
      ui.hide("over");
      ui.resetHud();
      sim.revive(0.6);
      setMode("play");
      audio.play("level");
      ui.banner("Back on air", false);
    });
  }

  function doubleWatts() {
    adBreak("rewarded", "double-watts", function (status) {
      if (!rewarded(status)) {
        adNote(status);
        ui.focus($("btn-again"));
        return;
      }
      usedDouble = true;
      save.watts += banked.watts;
      HB.persist();
      audio.play("pick", true);
      $("btn-double").hidden = true;
      $("over-watts").textContent = "+" + ui.number(banked.watts * 2) + " watts";
      ui.focus($("btn-again"));
    });
  }

  function overtime() {
    ui.hide("over");
    ui.resetHud();
    sim.state = "play";
    sim.overtime = 0;
    sim.waveIndex = Math.floor(sim.time / HB.WAVE_TIME);
    sim.squelch(700);
    sim.player.invuln = 2.5;
    sim.heal(sim.player.maxHp * 0.5);
    setMode("play");
    ui.banner("Overtime", false);
  }

  /* --------------------------------------------------------------- events */

  function react(events) {
    for (var i = 0; i < events.n; i += 1) {
      var e = events[i];
      if (e.t === "wave") {
        ui.banner("Wave " + e.a, false);
      } else if (e.t === "boss") {
        ui.banner(HB.ENEMIES[e.s].title, true);
      } else if (e.t === "elite") {
        ui.banner("Amplified static: it carries a core", true);
      } else if (e.t === "bossdead") {
        slow = render.view.calm ? 0 : 0.7;
        if (!render.view.calm) {
          ui.flash(0.35);
        }
      } else if (e.t === "fade") {
        ui.banner("Dead Air is fading", false);
      } else if (e.t === "backup") {
        ui.banner("Backup cell used", false);
      }
    }
  }

  function updateHints() {
    if (hintStage < 0) {
      return;
    }
    if (hintStage === 0 && moved > 1.6) {
      hintStage = 1;
      ui.hint("Collect the shards static leaves behind to level up.");
    } else if (hintStage === 1 && sim.level > 1) {
      hintStage = -1;
      ui.hint("");
    }
  }

  /* ----------------------------------------------------------------- loop */

  function frame(now) {
    window.requestAnimationFrame(frame);
    var raw = (now - lastTime) / 1000;
    lastTime = now;
    var dt = Math.min(0.1, Math.max(0, raw));
    watchSpeed(raw * 1000);

    var running = mode === "play" || mode === "title" || mode === "ending";
    if (running) {
      var speed = slow > 0 ? 0.3 : 1;
      slow = Math.max(0, slow - dt);
      acc += dt * speed;
      var steps = 0;
      while (acc >= STEP && steps < 7) {
        acc -= STEP;
        steps += 1;
        if (mode === "title") {
          steerDemo();
        } else if (mode === "play") {
          HB.input.read(sim.input);
          moved += sim.player.moving ? STEP : 0;
        }
        sim.step(STEP);
        if (sim.pendingPicks > 0 && mode === "play" && sim.state === "play") {
          acc = 0;
          break;
        }
      }
      if (steps >= 7) {
        acc = 0;
      }
      if (mode !== "title") {
        audio.consume(sim.events);
        react(sim.events);
      }
      render.consume(sim.events);
      sim.events.n = 0;
      render.draw(sim, sim.state === "play" ? acc / STEP : 1, dt * speed);
    }

    if (mode === "play") {
      hudTick += 1;
      if (hudTick % 3 === 0) {
        ui.hud(sim);
      }
      updateHints();
      if (sim.state !== "play") {
        ui.hud(sim);
        setMode("ending");
        endTimer = sim.state === "won" ? 1.9 : 1.3;
        if (sim.state === "won") {
          audio.play("win");
        }
      } else if (sim.pendingPicks > 0) {
        openCards();
      }
    } else if (mode === "ending") {
      endTimer -= dt;
      if (endTimer <= 0) {
        finishRun();
      }
    }

    var share = sim.time / HB.RUN_TIME;
    var level = mode === "title" ? 0.2 : sim.bosses.length ? 1 : Math.min(0.95, 0.2 + share);
    audio.music(mode !== "over" && mode !== "ending", mode === "cards" ? 0.3 : level);
    audio.tick();
  }

  /* Lowers the render resolution when the device cannot hold 60 frames. */
  function watchSpeed(ms) {
    if (mode !== "play" || ms > 250 || ms <= 0) {
      return;
    }
    frameAvg += (ms - frameAvg) * 0.04;
    frameCount += 1;
    if (frameCount > 100 && frameAvg > 21 && render.view.quality > 0.3) {
      frameCount = 0;
      frameAvg = 16;
      render.setQuality(Math.max(0.25, render.view.quality * 0.7));
    }
  }

  /* --------------------------------------------------------------- inputs */

  function setMuted(value) {
    save.muted = value;
    audio.setMuted(value);
    $("btn-mute").setAttribute("aria-pressed", value ? "true" : "false");
    $("btn-mute").setAttribute("aria-label", value ? "Turn sound on" : "Mute sound");
    HB.persist();
  }

  function openShop() {
    modeBeforeShop = mode;
    audio.play("click");
    ui.shop(HB.persist);
    ui.show("shop");
    $("shop").querySelector(".scroll").scrollTop = 0;
  }

  function closeShop() {
    ui.hide("shop");
    ui.title();
    ui.focus($(modeBeforeShop === "title" ? "btn-shop" : "btn-over-shop"));
  }

  function openInfo() {
    ui.show("info");
    $("info").querySelector(".scroll").scrollTop = 0;
  }

  function closeInfo() {
    ui.hide("info");
    ui.focus($("btn-info"));
  }

  function onClick(id, fn) {
    $(id).addEventListener("click", function () {
      audio.unlock();
      fn();
    });
  }

  function changeBand(step) {
    save.band = Math.max(0, Math.min(save.bandOpen, save.band + step));
    audio.play("click");
    HB.persist();
    ui.title();
  }

  onClick("btn-play", playFromTitle);
  onClick("band-down", function () { changeBand(-1); });
  onClick("band-up", function () { changeBand(1); });
  onClick("btn-shop", openShop);
  onClick("btn-over-shop", openShop);
  onClick("btn-shop-close", closeShop);
  onClick("btn-info", openInfo);
  onClick("btn-info-close", closeInfo);
  onClick("btn-mute", function () { setMuted(!save.muted); });
  onClick("btn-pause", pause);
  onClick("btn-resume", resume);
  onClick("btn-restart", function () {
    bank();
    startRun();
  });
  onClick("btn-quit", function () {
    bank();
    goTitle();
  });
  onClick("btn-reroll", reroll);
  onClick("btn-again", playAgain);
  onClick("btn-over-title", goTitle);
  onClick("btn-revive", revive);
  onClick("btn-double", doubleWatts);
  onClick("btn-overtime", overtime);
  onClick("btn-ad-skip", HB.ads.cancel);

  window.addEventListener("pointerdown", audio.unlock);

  window.addEventListener("keydown", function (event) {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    audio.unlock();
    var code = event.code;
    var top = ui.topScreen();
    if (HB.input.isMoveKey(code) || code === "Space") {
      event.preventDefault();
    }
    if (event.repeat) {
      return;
    }
    if (code === "KeyM") {
      setMuted(!save.muted);
      return;
    }
    if (code === "Escape" || code === "KeyP") {
      if (top === "info") {
        closeInfo();
      } else if (top === "shop") {
        closeShop();
      } else if (mode === "play") {
        pause();
      } else if (mode === "paused") {
        resume();
      }
      return;
    }
    if (mode === "cards") {
      var pick = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[code];
      if (pick !== undefined) {
        pickCard(pick);
        return;
      }
      if (code === "KeyR") {
        reroll();
        return;
      }
    }
    if (!top) {
      return;
    }
    if (code === "ArrowLeft" || code === "ArrowUp" || code === "KeyA" || code === "KeyW") {
      ui.moveFocus(-1);
    } else if (code === "ArrowRight" || code === "ArrowDown" || code === "KeyD" || code === "KeyS") {
      ui.moveFocus(1);
    } else if (code === "Space" || code === "Enter") {
      event.preventDefault();
      var at = document.activeElement;
      if (at && at.tagName === "BUTTON" && at.offsetParent !== null) {
        at.click();
      } else if (top === "title") {
        playFromTitle();
      } else {
        ui.moveFocus(1);
      }
    }
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      pause();
      audio.hold(true);
    } else if (mode !== "paused" && mode !== "ad") {
      audio.hold(false);
    }
  });
  window.addEventListener("blur", function () {
    HB.input.clear();
    pause();
  });

  function onResize() {
    ui.resize();
    render.resize();
    fitView();
    if (mode === "play") {
      setMode("play");
    }
    if (sim && (mode === "paused" || mode === "cards" || mode === "over" || mode === "ad")) {
      render.draw(sim, 1, 0);
      if (mode === "paused") {
        ui.dial(sim);
      }
    }
  }
  window.addEventListener("resize", onResize);

  function applyCalm() {
    render.view.calm = !!(calmQuery && calmQuery.matches);
  }
  applyCalm();
  if (calmQuery && calmQuery.addEventListener) {
    calmQuery.addEventListener("change", applyCalm);
  }
  if (isTouch) {
    document.body.classList.add("touch");
  }
  window.addEventListener("pointerdown", function (event) {
    if (event.pointerType === "touch" && !isTouch) {
      isTouch = true;
      document.body.classList.add("touch");
    }
  });

  setMuted(save.muted);
  ui.resize();
  goTitle();
  window.requestAnimationFrame(function (now) {
    lastTime = now;
    frame(now);
  });

  HB.game = {
    get sim() { return sim; },
    get mode() { return mode; }
  };
})();
