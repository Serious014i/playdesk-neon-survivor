/* Vector icons for weapons, mods, resonances and pickups. */
(function () {
  "use strict";

  var HB = window.HB;
  var TAU = Math.PI * 2;

  /* Every painter draws inside a -10..10 box with stroke and fill preset. */
  var PAINT = {
    dart: function (c) {
      poly(c, [[-7, 7], [7, -7]]);
      poly(c, [[1, -8], [8, -8], [8, -1]]);
      poly(c, [[-8, 1], [-3, -4]]);
      poly(c, [[-1, 8], [4, 3]]);
    },
    arc: function (c) {
      poly(c, [[-8, -5], [-2, -7], [-4, 1], [4, -2], [1, 7], [8, 4]]);
      dot(c, -8, -5, 2);
      dot(c, 8, 4, 2);
    },
    bass: function (c) {
      dot(c, 0, 0, 2.4);
      ring(c, 0, 0, 5.4);
      ring(c, 0, 0, 9);
    },
    dial: function (c) {
      ring(c, 0, 0, 7);
      dot(c, 0, -7, 2.8);
      dot(c, 6.1, 3.5, 2.8);
      dot(c, -6.1, 3.5, 2.8);
    },
    chirp: function (c) {
      poly(c, [[-9, 4], [-5, -2], [-1, 4]]);
      poly(c, [[1, 4], [5, -2], [9, 4]]);
      poly(c, [[-4, -4], [0, -9], [4, -4]]);
    },
    mine: function (c) {
      ring(c, 0, 0, 5);
      dot(c, 0, 0, 1.8);
      for (var i = 0; i < 4; i += 1) {
        var a = (i / 4) * TAU + TAU / 8;
        poly(c, [[Math.cos(a) * 6, Math.sin(a) * 6], [Math.cos(a) * 9.5, Math.sin(a) * 9.5]]);
      }
    },
    sweep: function (c) {
      c.beginPath();
      c.moveTo(0, 8);
      c.lineTo(0, -8);
      c.stroke();
      c.globalAlpha *= 0.55;
      c.beginPath();
      c.arc(0, 8, 14, -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62);
      c.stroke();
      c.beginPath();
      c.arc(0, 8, 8, -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62);
      c.stroke();
    },
    gain: function (c) {
      poly(c, [[-7, 8], [-7, 3]]);
      poly(c, [[-2.3, 8], [-2.3, -1]]);
      poly(c, [[2.3, 8], [2.3, -4.5]]);
      poly(c, [[7, 8], [7, -8]]);
    },
    tempo: function (c) {
      ring(c, 0, 1, 7.5);
      poly(c, [[0, 1], [0, -4]]);
      poly(c, [[0, 1], [3.5, 3]]);
      poly(c, [[-2.5, -9.4], [2.5, -9.4]]);
    },
    bandwidth: function (c) {
      poly(c, [[-9, 0], [9, 0]]);
      poly(c, [[-5, -4], [-9, 0], [-5, 4]]);
      poly(c, [[5, -4], [9, 0], [5, 4]]);
      poly(c, [[0, -7], [0, 7]]);
    },
    drift: function (c) {
      poly(c, [[-8, -6], [-2, 0], [-8, 6]]);
      poly(c, [[-1, -6], [5, 0], [-1, 6]]);
      poly(c, [[8.5, -3], [8.5, 3]]);
    },
    harmonic: function (c) {
      wave(c, -4, 3);
      wave(c, 4, 3);
    },
    antenna: function (c) {
      poly(c, [[0, 9], [0, -3]]);
      poly(c, [[-4, 9], [4, 9]]);
      dot(c, 0, -4, 2.2);
      c.beginPath();
      c.arc(0, -4, 6.4, -0.9, 0.9);
      c.stroke();
      c.beginPath();
      c.arc(0, -4, 6.4, Math.PI - 0.9, Math.PI + 0.9);
      c.stroke();
    },
    shielding: function (c) {
      c.beginPath();
      c.moveTo(0, -9);
      c.lineTo(8, -5);
      c.lineTo(7, 3);
      c.lineTo(0, 9);
      c.lineTo(-7, 3);
      c.lineTo(-8, -5);
      c.closePath();
      c.stroke();
    },
    patch: function (c) {
      poly(c, [[0, -8], [0, 8]]);
      poly(c, [[-8, 0], [8, 0]]);
    },
    score: function (c) {
      wave(c, 0, 7);
    },
    clear: function (c) {
      ring(c, 0, 0, 8.4);
      poly(c, [[-6, 6], [6, -6]]);
    },
    vacuum: function (c) {
      c.beginPath();
      c.arc(0, 1, 6.5, 0, Math.PI);
      c.stroke();
      poly(c, [[-6.5, 1], [-6.5, -7]]);
      poly(c, [[6.5, 1], [6.5, -7]]);
      poly(c, [[-8.5, -4], [-4.5, -4]]);
      poly(c, [[4.5, -4], [8.5, -4]]);
    }
  };
  PAINT.squelch = PAINT.clear;

  function poly(c, pts) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i += 1) {
      c.lineTo(pts[i][0], pts[i][1]);
    }
    c.stroke();
  }

  function ring(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.stroke();
  }

  function dot(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }

  function wave(c, y, amp) {
    c.beginPath();
    for (var x = -9; x <= 9; x += 0.5) {
      var v = y - Math.sin((x / 9) * Math.PI * 1.5) * amp;
      if (x === -9) {
        c.moveTo(x, v);
      } else {
        c.lineTo(x, v);
      }
    }
    c.stroke();
  }

  function paint(c, id, x, y, size, color, weight) {
    c.save();
    c.translate(x, y);
    c.scale(size / 24, size / 24);
    c.lineWidth = weight || 2;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.strokeStyle = color;
    c.fillStyle = color;
    PAINT[id](c);
    c.restore();
  }

  HB.paintIcon = paint;

  /* Returns a canvas element so the UI never has to build markup strings. */
  HB.makeIcon = function (card, size) {
    var dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    var el = document.createElement("canvas");
    el.width = Math.round(size * dpr);
    el.height = Math.round(size * dpr);
    el.style.width = size + "px";
    el.style.height = size + "px";
    el.setAttribute("aria-hidden", "true");
    var c = el.getContext("2d");
    c.scale(dpr, dpr);
    var mid = size / 2;
    if (card.kind === "res") {
      var r = HB.resById[card.id];
      paint(c, r.a, mid - size * 0.2, mid - size * 0.12, size * 0.56, HB.weaponById[r.a].color, 2.4);
      paint(c, r.b, mid + size * 0.2, mid + size * 0.14, size * 0.56, HB.weaponById[r.b].color, 2.4);
    } else {
      paint(c, card.id, mid, mid, size * 0.94, card.color, 2);
      if (card.kind === "over") {
        c.strokeStyle = card.color;
        c.lineWidth = Math.max(1, size / 26);
        c.globalAlpha = 0.6;
        c.setLineDash([size / 11, size / 14]);
        c.beginPath();
        c.arc(mid, mid, mid - 1.5, 0, TAU);
        c.stroke();
      }
    }
    return el;
  };
})();
