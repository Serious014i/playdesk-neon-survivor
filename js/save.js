/* Progress between runs. Falls back to memory when storage is unavailable. */
(function () {
  "use strict";

  var HB = window.HB;
  var KEY = "hertzbreak.save.v1";

  function blank() {
    return {
      watts: 0,
      meta: {},
      band: 0,
      bandOpen: 0,
      starter: "dart",
      runs: 0,
      wins: 0,
      bestScore: 0,
      bestTime: 0,
      bestLevel: 0,
      bestCombo: 0,
      totalKills: 0,
      bossKills: { crosstalk: 0, feedback: 0, deadair: 0 },
      muted: false
    };
  }

  function whole(value, max) {
    var n = Math.floor(Number(value));
    return isFinite(n) && n > 0 ? Math.min(n, max) : 0;
  }

  /* Stored data is treated as untrusted, so a damaged save cannot break a run. */
  function clean(raw) {
    var out = blank();
    if (!raw || typeof raw !== "object") {
      return out;
    }
    ["watts", "runs", "wins", "bestScore", "bestTime", "bestLevel", "bestCombo", "totalKills"].forEach(function (key) {
      out[key] = whole(raw[key], 1e12);
    });
    HB.META.forEach(function (m) {
      out.meta[m.id] = whole(raw.meta && raw.meta[m.id], m.max);
    });
    Object.keys(out.bossKills).forEach(function (key) {
      out.bossKills[key] = whole(raw.bossKills && raw.bossKills[key], 1e9);
    });
    out.bandOpen = whole(raw.bandOpen, HB.BANDS.length - 1);
    out.band = Math.min(whole(raw.band, HB.BANDS.length - 1), out.bandOpen);
    out.muted = raw.muted === true;
    if (HB.STARTERS.some(function (s) { return s.id === raw.starter && s.test(out); })) {
      out.starter = raw.starter;
    }
    return out;
  }

  function load() {
    try {
      return clean(JSON.parse(window.localStorage.getItem(KEY) || "null"));
    } catch (error) {
      return clean(null);
    }
  }

  HB.save = load();

  HB.persist = function () {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(HB.save));
      return true;
    } catch (error) {
      return false;
    }
  };
})();
