/* All sound is synthesized with Web Audio. Nothing starts before a gesture. */
(function () {
  "use strict";

  var HB = window.HB;
  var ctx = null;
  var master = null;
  var sfxBus = null;
  var musicBus = null;
  var noise = null;
  var muted = false;
  var held = false;
  var last = Object.create(null);
  var gemStep = 0;
  var gemAt = 0;

  var STEP_TIME = 60 / 105 / 4;
  var nextStep = 0;
  var stepIndex = 0;
  var intensity = 0;
  var playing = false;

  var BASS = [33, 33, 36, 31];
  var ARP = [0, 7, 12, 15, 19, 15, 12, 7];

  function hz(note) {
    return 440 * Math.pow(2, (note - 69) / 12);
  }

  function unlock() {
    if (!ctx) {
      var Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) {
        return;
      }
      try {
        ctx = new Ctor();
      } catch (error) {
        ctx = null;
        return;
      }
      var squash = ctx.createDynamicsCompressor();
      squash.threshold.value = -16;
      squash.ratio.value = 5;
      squash.connect(ctx.destination);
      master = ctx.createGain();
      master.gain.value = muted || held ? 0 : 0.8;
      master.connect(squash);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.55;
      sfxBus.connect(master);
      musicBus = ctx.createGain();
      musicBus.gain.value = 0.3;
      musicBus.connect(master);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var data = noise.getChannelData(0);
      for (var i = 0; i < data.length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    if (ctx.state === "suspended" && !held) {
      ctx.resume();
    }
  }

  function applyGain() {
    if (master) {
      master.gain.setTargetAtTime(muted || held ? 0 : 0.8, ctx.currentTime, 0.02);
    }
  }

  function tone(type, from, to, len, vol, delay, bus) {
    var t = ctx.currentTime + (delay || 0);
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g);
    g.connect(bus || sfxBus);
    o.start(t);
    o.stop(t + len + 0.03);
  }

  function hiss(freq, q, len, vol, delay, bus, kind) {
    var t = ctx.currentTime + (delay || 0);
    var s = ctx.createBufferSource();
    var f = ctx.createBiquadFilter();
    var g = ctx.createGain();
    s.buffer = noise;
    f.type = kind || "bandpass";
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f);
    f.connect(g);
    g.connect(bus || sfxBus);
    s.start(t, Math.random() * 0.8);
    s.stop(t + len + 0.02);
  }

  function ready(name, gap) {
    if (!ctx || muted || held || ctx.state !== "running") {
      return false;
    }
    var now = ctx.currentTime;
    if (last[name] !== undefined && now - last[name] < gap) {
      return false;
    }
    last[name] = now;
    return true;
  }

  var SOUNDS = {
    dart: function () {
      if (ready("dart", 0.11)) {
        tone("square", 920, 420, 0.06, 0.05);
      }
    },
    chirp: function () {
      if (ready("chirp", 0.2)) {
        tone("sine", 1200, 1900, 0.09, 0.07);
        tone("sine", 1500, 2300, 0.08, 0.05, 0.07);
      }
    },
    zap: function () {
      if (ready("zap", 0.09)) {
        hiss(3200, 2, 0.1, 0.18);
        tone("sawtooth", 700, 160, 0.09, 0.06);
      }
    },
    bass: function () {
      if (ready("bass", 0.12)) {
        tone("sine", 130, 38, 0.32, 0.5);
      }
    },
    boom: function () {
      if (ready("boom", 0.07)) {
        hiss(420, 0.7, 0.24, 0.42, 0, null, "lowpass");
        tone("sine", 110, 40, 0.2, 0.28);
      }
    },
    kill: function (combo) {
      if (ready("kill", 0.045)) {
        var lift = 1 + Math.min(combo || 0, 80) * 0.006;
        tone("triangle", 330 * lift, 120, 0.09, 0.13);
        hiss(1800, 1, 0.05, 0.08);
      }
    },
    gem: function () {
      if (ready("gem", 0.035)) {
        var now = ctx.currentTime;
        gemStep = now - gemAt < 0.6 ? Math.min(gemStep + 1, 14) : 0;
        gemAt = now;
        var scale = [0, 3, 5, 7, 10];
        var note = 76 + scale[gemStep % 5] + 12 * Math.floor(gemStep / 5);
        tone("sine", hz(note), hz(note), 0.09, 0.09);
      }
    },
    level: function () {
      if (ready("level", 0.2)) {
        [69, 72, 76, 81].forEach(function (n, i) {
          tone("triangle", hz(n), hz(n), 0.22, 0.16, i * 0.06);
        });
      }
    },
    pick: function (rare) {
      if (ready("pick", 0.05)) {
        var notes = rare ? [64, 71, 76, 83, 88] : [64, 71, 76];
        notes.forEach(function (n, i) {
          tone(rare ? "sawtooth" : "triangle", hz(n), hz(n), 0.2, rare ? 0.07 : 0.14, i * 0.05);
        });
      }
    },
    click: function () {
      if (ready("click", 0.03)) {
        tone("triangle", 520, 700, 0.05, 0.12);
      }
    },
    hurt: function () {
      if (ready("hurt", 0.1)) {
        tone("sawtooth", 220, 70, 0.2, 0.22);
        hiss(700, 0.8, 0.16, 0.3);
      }
    },
    item: function () {
      if (ready("item", 0.05)) {
        tone("sine", 520, 1040, 0.16, 0.2);
        tone("sine", 780, 1560, 0.18, 0.12, 0.07);
      }
    },
    boss: function () {
      if (ready("boss", 0.5)) {
        for (var i = 0; i < 3; i += 1) {
          tone("sawtooth", 98, 92, 0.32, 0.2, i * 0.42);
          tone("square", 196, 185, 0.32, 0.07, i * 0.42);
        }
      }
    },
    elite: function () {
      if (ready("elite", 0.5)) {
        tone("sawtooth", 146, 220, 0.4, 0.12);
      }
    },
    dash: function () {
      if (ready("dash", 0.1)) {
        hiss(900, 1.2, 0.4, 0.3);
      }
    },
    burst: function () {
      if (ready("burst", 0.12)) {
        tone("square", 300, 130, 0.16, 0.09);
      }
    },
    squelch: function () {
      if (ready("squelch", 0.2)) {
        hiss(1400, 0.6, 0.6, 0.4);
        tone("sine", 400, 50, 0.55, 0.3);
      }
    },
    bossdead: function () {
      if (ready("bossdead", 0.3)) {
        hiss(300, 0.5, 1, 0.6, 0, null, "lowpass");
        tone("sine", 160, 30, 0.9, 0.5);
        [57, 64, 69, 76, 81].forEach(function (n, i) {
          tone("triangle", hz(n), hz(n), 0.4, 0.14, 0.12 + i * 0.09);
        });
      }
    },
    dead: function () {
      if (ready("dead", 0.5)) {
        tone("sawtooth", 440, 40, 1.1, 0.24);
        hiss(900, 0.5, 0.9, 0.35);
      }
    },
    win: function () {
      if (ready("win", 0.5)) {
        [57, 61, 64, 69, 73, 76, 81].forEach(function (n, i) {
          tone("triangle", hz(n), hz(n), 0.6, 0.15, i * 0.1);
        });
      }
    },
    backup: function () {
      SOUNDS.level();
    }
  };

  function scheduleStep(at, index) {
    var delay = Math.max(0, at - ctx.currentTime);
    var bar = Math.floor(index / 16);
    var beat = index % 16;
    var root = BASS[Math.floor(bar / 2) % BASS.length];

    if (beat % 4 === 0) {
      tone("sine", 120, 42, 0.16, 0.5, delay, musicBus);
    }
    if (beat % 8 === 6 || beat === 3) {
      tone("triangle", hz(root), hz(root), 0.24, 0.5, delay, musicBus);
    } else if (beat === 0) {
      tone("triangle", hz(root), hz(root), 0.5, 0.6, delay, musicBus);
    }
    if (intensity > 0.15 && beat % 4 === 2) {
      hiss(7600, 1, 0.045, 0.16, delay, musicBus, "highpass");
    }
    if (intensity > 0.35 && beat % 2 === 0) {
      var n = root + 24 + ARP[(index / 2 + bar * 3) % ARP.length];
      tone("square", hz(n), hz(n), 0.1, 0.055, delay, musicBus);
    }
    if (intensity > 0.6 && beat % 8 === 4) {
      hiss(1900, 0.8, 0.13, 0.34, delay, musicBus);
    }
    if (intensity > 0.8 && beat % 2 === 1) {
      tone("sawtooth", hz(root + 12), hz(root + 12), 0.07, 0.07, delay, musicBus);
    }
  }

  HB.audio = {
    unlock: unlock,
    play: function (name, value) {
      if (ctx && SOUNDS[name]) {
        SOUNDS[name](value);
      }
    },
    consume: function (events) {
      if (!ctx) {
        return;
      }
      for (var i = 0; i < events.n; i += 1) {
        var fn = SOUNDS[events[i].t];
        if (fn) {
          fn(events[i].b);
        }
      }
    },
    setMuted: function (value) {
      muted = value;
      applyGain();
    },
    /* Holds all sound for pauses, hidden tabs and ad breaks. */
    hold: function (value) {
      held = value;
      applyGain();
      if (ctx) {
        if (value) {
          ctx.suspend();
        } else {
          ctx.resume();
        }
      }
    },
    music: function (on, level) {
      playing = on;
      intensity = level || 0;
    },
    tick: function () {
      if (!ctx || !playing || held || ctx.state !== "running") {
        return;
      }
      var now = ctx.currentTime;
      if (nextStep < now - 0.3) {
        nextStep = now + 0.05;
      }
      while (nextStep < now + 0.16) {
        if (!muted) {
          scheduleStep(nextStep, stepIndex);
        }
        stepIndex += 1;
        nextStep += STEP_TIME;
      }
    }
  };
})();
