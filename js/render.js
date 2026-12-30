/* Canvas renderer. Reads the simulation, never writes to it. */
(function () {
  "use strict";

  var HB = window.HB;
  var TAU = Math.PI * 2;
  var VIEW_AREA = 700000;
  var RED = "#ff3d57";
  var INK = "#0a090f";

  var canvas = document.getElementById("stage");
  var ctx = canvas.getContext("2d", { alpha: false });

  var view = { w: 0, h: 0, dpr: 1, scale: 1, quality: 1, px: 1, shake: 0, camX: 0, camY: 0, calm: false };
  var sprites = Object.create(null);
  var clock = 0;
  var beat = 0;

  var MAX_P = 640;
  var parts = [];
  var partN = 0;
  var MAX_NUM = 70;
  var nums = [];
  var numN = 0;
  var waves = [];
  var i;

  for (i = 0; i < MAX_P; i += 1) {
    parts.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, color: "#fff", drag: 3, line: false });
  }
  for (i = 0; i < MAX_NUM; i += 1) {
    nums.push({ x: 0, y: 0, v: 0, life: 0, big: false });
  }

  /* -------------------------------------------------------------- sprites */

  /* Glow is baked in once per size, because shadowBlur per frame is slow. */
  function sprite(key, half, draw) {
    var s = sprites[key];
    if (s && s.px === view.px) {
      return s;
    }
    var size = Math.max(2, Math.ceil(half * 2 * view.px));
    var el = document.createElement("canvas");
    el.width = size;
    el.height = size;
    var c = el.getContext("2d");
    c.translate(size / 2, size / 2);
    c.scale(view.px, view.px);
    c.lineJoin = "round";
    c.lineCap = "round";
    draw(c);
    s = { el: el, half: size / 2 / view.px, px: view.px };
    sprites[key] = s;
    return s;
  }

  function glowStroke(c, color, width, blur, path) {
    c.save();
    c.shadowColor = color;
    c.shadowBlur = blur * view.px;
    c.strokeStyle = color;
    c.lineWidth = width;
    path(c);
    c.stroke();
    c.stroke();
    c.restore();
  }

  function shape(points) {
    return function (c) {
      c.beginPath();
      for (var k = 0; k < points.length; k += 1) {
        if (k === 0) {
          c.moveTo(points[k][0], points[k][1]);
        } else {
          c.lineTo(points[k][0], points[k][1]);
        }
      }
      c.closePath();
    };
  }

  function star(n, r1, r2, jitter) {
    var pts = [];
    for (var k = 0; k < n * 2; k += 1) {
      var a = (k / (n * 2)) * TAU;
      var wob = jitter ? 1 + Math.sin(k * 12.9898) * jitter : 1;
      var r = (k % 2 ? r2 : r1) * wob;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return pts;
  }

  function noiseBars(c, r, color, rows) {
    c.fillStyle = color;
    for (var k = 0; k < rows; k += 1) {
      var y = -r * 0.5 + (k / Math.max(1, rows - 1)) * r;
      var w = r * (0.35 + 0.55 * Math.abs(Math.sin(k * 7.3 + 1)));
      c.fillRect(-w / 2 + Math.sin(k * 4.1) * r * 0.16, y - r * 0.06, w, Math.max(1.1, r * 0.13));
    }
  }

  function circlePath(r) {
    return function (c) {
      c.beginPath();
      c.arc(0, 0, r, 0, TAU);
    };
  }

  function body(c, white, color, width, path, inside) {
    path(c);
    c.fillStyle = white ? "#ffffff" : "#1c0810";
    c.fill();
    glowStroke(c, white ? "#ffffff" : color, width, 7, path);
    if (!white && inside) {
      inside(c);
    }
  }

  var DRAW = {
    crackle: function (c, r, w) {
      body(c, w, "#ff4a63", 1.8, shape(star(5, r * 1.05, r * 0.58, 0.16)), function (k) {
        noiseBars(k, r * 0.55, "#ffd3d9", 3);
      });
    },
    hiss: function (c, r, w) {
      body(c, w, "#ff7d6b", 1.8, shape([[r * 1.35, 0], [-r * 0.1, r * 0.62], [-r * 1.1, r * 0.5], [-r * 0.5, 0], [-r * 1.1, -r * 0.5], [-r * 0.1, -r * 0.62]]));
    },
    popper: function (c, r, w) {
      body(c, w, "#ff5f8f", 2, circlePath(r * 0.92), function (k) {
        k.fillStyle = "#ffc4d6";
        for (var n = 0; n < 3; n += 1) {
          var a = (n / 3) * TAU - Math.PI / 2;
          k.beginPath();
          k.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
          k.lineTo(Math.cos(a + 0.9) * r * 0.36, Math.sin(a + 0.9) * r * 0.36);
          k.lineTo(Math.cos(a - 0.9) * r * 0.36, Math.sin(a - 0.9) * r * 0.36);
          k.fill();
        }
      });
    },
    bit: function (c, r, w) {
      body(c, w, "#ff5f8f", 1.5, shape(star(3, r, r * 0.5)));
    },
    hum: function (c, r, w) {
      var q = r * 0.86;
      var cut = r * 0.4;
      body(c, w, "#ff2f4b", 2.6, shape([[-q + cut, -q], [q - cut, -q], [q, -q + cut], [q, q - cut], [q - cut, q], [-q + cut, q], [-q, q - cut], [-q, -q + cut]]), function (k) {
        noiseBars(k, r * 0.72, "#ff9aa8", 5);
      });
    },
    buzzer: function (c, r, w) {
      body(c, w, "#ff6a4a", 2, shape(star(6, r, r * 0.86)), function (k) {
        k.strokeStyle = "#ffd9cc";
        k.lineWidth = 1.8;
        k.beginPath();
        k.arc(0, 0, r * 0.42, 0.5, TAU - 0.5);
        k.stroke();
        k.fillStyle = "#ffffff";
        k.fillRect(-1.4, -1.4, 2.8, 2.8);
      });
    },
    jammer: function (c, r, w) {
      body(c, w, "#ff3b7a", 2.2, shape([[r * 1.2, 0], [r * 0.1, r * 0.95], [-r * 0.9, r * 0.75], [-r * 0.35, 0], [-r * 0.9, -r * 0.75], [r * 0.1, -r * 0.95]]), function (k) {
        k.strokeStyle = "#ffc2d6";
        k.lineWidth = 1.8;
        k.beginPath();
        k.moveTo(-r * 0.05, -r * 0.42);
        k.lineTo(r * 0.5, 0);
        k.lineTo(-r * 0.05, r * 0.42);
        k.stroke();
      });
    },
    crosstalk: function (c, r, w) {
      body(c, w, RED, 3.4, shape(star(9, r * 1.06, r * 0.76, 0.05)), function (k) {
        k.strokeStyle = "#ffb3bf";
        k.lineWidth = 3;
        k.beginPath();
        k.arc(-r * 0.2, 0, r * 0.36, 0, TAU);
        k.stroke();
        k.beginPath();
        k.arc(r * 0.2, 0, r * 0.36, 0, TAU);
        k.stroke();
      });
    },
    feedback: function (c, r, w) {
      body(c, w, "#ff4a3d", 3.8, shape(star(14, r * 1.04, r * 0.88)), function (k) {
        k.strokeStyle = "#ffc0b8";
        k.lineWidth = 3.4;
        k.beginPath();
        for (var a = 0; a < TAU * 2.6; a += 0.15) {
          var q = r * 0.06 + a * r * 0.043;
          k.lineTo(Math.cos(a) * q, Math.sin(a) * q);
        }
        k.stroke();
      });
    },
    deadair: function (c, r, w) {
      body(c, w, "#ff2745", 4.4, shape(star(22, r * 1.05, r * 0.9, 0.05)), function (k) {
        k.fillStyle = "#050308";
        k.beginPath();
        k.arc(0, 0, r * 0.76, 0, TAU);
        k.fill();
      });
    }
  };

  function enemySprite(e, white) {
    var key = "e:" + e.type + (e.elite ? "*" : "") + (white ? "!" : "");
    var s = sprites[key];
    if (s && s.px === view.px) {
      return s;
    }
    return sprite(key, e.r * 1.35 + 12, function (c) {
      DRAW[e.type](c, e.r, white);
    });
  }

  /*
   * Turned copies of each enemy, made once. Rotating hundreds of sprites live is
   * slow without a graphics card, while copying whole pixels is cheap everywhere.
   */
  var TURN = TAU / 48;

  function turnedSprite(e, a) {
    var base = enemySprite(e, false);
    var step = e.type === "hum" ? 0.04 : TURN;
    var count = e.type === "popper" || e.type === "bit" ? 16 : e.type === "hum" ? 157 : 48;
    var index = ((Math.round(a / step) % count) + count) % count;
    if (!base.turns) {
      base.turns = [];
    }
    var el = base.turns[index];
    if (!el) {
      el = document.createElement("canvas");
      el.width = base.el.width;
      el.height = base.el.height;
      var c = el.getContext("2d");
      c.translate(el.width / 2, el.height / 2);
      c.rotate(index * step);
      c.drawImage(base.el, -el.width / 2, -el.height / 2);
      base.turns[index] = el;
    }
    return el;
  }

  function orbSprite(name, r, color, core) {
    return sprite("o:" + name, r + 12, function (c) {
      c.shadowColor = color;
      c.shadowBlur = 9 * view.px;
      c.fillStyle = color;
      c.beginPath();
      c.arc(0, 0, r, 0, TAU);
      c.fill();
      c.fill();
      c.shadowBlur = 0;
      c.fillStyle = core || "#ffffff";
      c.beginPath();
      c.arc(0, 0, r * 0.52, 0, TAU);
      c.fill();
    });
  }

  var GEM_COLORS = ["#43d9c3", "#7fb2ff", "#ffd95a", "#ffffff"];

  function gemSprite(tier) {
    var r = [5, 6, 7.5, 9][tier];
    return sprite("g:" + tier, r + 8, function (c) {
      var path = shape([[0, -r], [r * 0.66, 0], [0, r], [-r * 0.66, 0]]);
      path(c);
      c.shadowColor = GEM_COLORS[tier];
      c.shadowBlur = 6 * view.px;
      c.fillStyle = GEM_COLORS[tier];
      c.fill();
      c.shadowBlur = 0;
      c.fillStyle = "rgba(255,255,255,0.75)";
      shape([[0, -r * 0.6], [r * 0.32, 0], [0, 0]])(c);
      c.fill();
    });
  }

  function playerSprite() {
    return sprite("player", 38, function (c) {
      var path = function (k) {
        k.beginPath();
        k.moveTo(15, -7);
        k.lineTo(1, -7);
        k.quadraticCurveTo(-8, -7, -8, 0);
        k.quadraticCurveTo(-8, 7, 1, 7);
        k.lineTo(15, 7);
        k.moveTo(-8, 0);
        k.lineTo(-16, 0);
      };
      glowStroke(c, "#e9ff8a", 6.5, 13, path);
      c.strokeStyle = "#fffff2";
      c.lineWidth = 3.4;
      path(c);
      c.stroke();
    });
  }

  function dartSprite(big) {
    var r = big ? 1.9 : 1;
    return sprite("dart" + (big ? "+" : ""), 18 * r, function (c) {
      glowStroke(c, "#5af0ff", 3.4 * r, 7, function (k) {
        k.beginPath();
        k.moveTo(-9 * r, 0);
        k.lineTo(7 * r, 0);
      });
      c.strokeStyle = "#f2feff";
      c.lineWidth = 2 * r;
      c.beginPath();
      c.moveTo(-4 * r, 0);
      c.lineTo(7 * r, 0);
      c.stroke();
    });
  }

  function chirpSprite() {
    return sprite("chirp", 17, function (c) {
      glowStroke(c, "#6bff9b", 2.6, 7, function (k) {
        k.beginPath();
        k.moveTo(-5, -5);
        k.lineTo(6, 0);
        k.lineTo(-5, 5);
      });
    });
  }

  function haloSprite() {
    return sprite("halo", 220, function (c) {
      var g = c.createRadialGradient(0, 0, 10, 0, 0, 218);
      g.addColorStop(0, "rgba(120,190,170,0.17)");
      g.addColorStop(1, "rgba(120,190,170,0)");
      c.fillStyle = g;
      c.fillRect(-220, -220, 440, 440);
    });
  }

  function digitSprite(ch, big) {
    return sprite("d:" + ch + (big ? "+" : ""), big ? 11 : 8, function (c) {
      c.font = "800 " + (big ? 16 : 11.5) + "px 'Avenir Next', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineWidth = 3;
      c.strokeStyle = "rgba(6,6,10,0.85)";
      c.strokeText(ch, 0, 0.5);
      c.fillStyle = big ? "#fff3a8" : "#f3f6ff";
      c.fillText(ch, 0, 0.5);
    });
  }

  function itemSprite(kind) {
    var color = { core: "#ffd95a", patch: "#8fffc2", vacuum: "#7fb2ff", squelch: "#5af0ff" }[kind];
    return sprite("i:" + kind, 32, function (c) {
      var path = kind === "core" ? shape(star(6, 17, 14)) : circlePath(13);
      path(c);
      c.fillStyle = "#101018";
      c.fill();
      glowStroke(c, color, 2.4, 10, path);
      if (kind === "core") {
        c.fillStyle = color;
        shape(star(4, 9, 3.4))(c);
        c.fill();
      } else {
        HB.paintIcon(c, kind, 0, 0, 15, color, 2.8);
      }
    });
  }

  function mineSprite() {
    return sprite("mine", 24, function (c) {
      glowStroke(c, "#ffab4d", 2.2, 8, circlePath(7));
      c.fillStyle = "#ffe5c2";
      circlePath(2.6)(c);
      c.fill();
      c.strokeStyle = "#ffab4d";
      c.lineWidth = 1.8;
      for (var n = 0; n < 4; n += 1) {
        var a = (n / 4) * TAU + 0.78;
        c.beginPath();
        c.moveTo(Math.cos(a) * 8, Math.sin(a) * 8);
        c.lineTo(Math.cos(a) * 11.5, Math.sin(a) * 11.5);
        c.stroke();
      }
    });
  }

  /* -------------------------------------------------------------- effects */

  function spawnPart(x, y, a, spd, life, size, color, line) {
    if (partN >= MAX_P) {
      return;
    }
    var o = parts[partN];
    partN += 1;
    o.x = x;
    o.y = y;
    o.vx = Math.cos(a) * spd;
    o.vy = Math.sin(a) * spd;
    o.life = o.max = life;
    o.size = size;
    o.color = color;
    o.line = !!line;
  }

  function burstParts(x, y, n, spd, color, size, life) {
    var count = view.calm ? Math.ceil(n / 3) : n;
    for (var k = 0; k < count; k += 1) {
      spawnPart(x, y, Math.random() * TAU, spd * (0.35 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.7), color, k % 2 === 0);
    }
  }

  function addWave(x, y, r, color, life, width) {
    if (waves.length < 60) {
      waves.push({ x: x, y: y, r: r, color: color, life: life, max: life, w: width });
    }
  }

  function shake(v) {
    if (!view.calm) {
      view.shake = Math.min(1, view.shake + v);
    }
  }

  function addNumber(x, y, v) {
    if (numN >= MAX_NUM || view.calm && v < 20) {
      return;
    }
    var o = nums[numN];
    numN += 1;
    o.x = x + (Math.random() - 0.5) * 14;
    o.y = y - 4;
    o.v = Math.max(1, Math.round(v));
    o.big = v >= 45;
    o.life = o.big ? 0.75 : 0.5;
  }

  function color(src) {
    var w = HB.weaponById[src];
    return w ? w.color : src === "burnline" ? "#ffab4d" : "#ffffff";
  }

  function consume(events) {
    for (var k = 0; k < events.n; k += 1) {
      var e = events[k];
      switch (e.t) {
        case "hit":
          addNumber(e.x, e.y, e.a);
          break;
        case "kill":
          burstParts(e.x, e.y, 5 + e.a * 0.25, 150 + e.a * 3, RED, 2.6, 0.42);
          addWave(e.x, e.y, e.a * 1.9, "#ff8b9b", 0.2, 2);
          if (e.a > 24) {
            shake(0.25);
          }
          break;
        case "bossdead":
          burstParts(e.x, e.y, 90, 420, "#ffd95a", 4.5, 1.1);
          burstParts(e.x, e.y, 60, 260, RED, 5, 0.9);
          addWave(e.x, e.y, 420, "#ffffff", 0.7, 8);
          shake(1);
          break;
        case "boom":
          addWave(e.x, e.y, e.a, "#ffab4d", 0.3, 5);
          burstParts(e.x, e.y, 7, e.a * 3.2, "#ffc37d", 3, 0.32);
          shake(0.05);
          break;
        case "zap":
          burstParts(e.x, e.y, 3, 110, "#ffe14d", 2, 0.25);
          break;
        case "gem":
          spawnPart(e.x, e.y, Math.random() * TAU, 60, 0.25, 2.4, GEM_COLORS[0], false);
          break;
        case "hurt":
          burstParts(e.x, e.y, 14, 230, "#ffffff", 3, 0.4);
          shake(0.42);
          break;
        case "level":
          addWave(e.x, e.y, 130, "#e9ff8a", 0.5, 4);
          break;
        case "squelch":
          addWave(e.x, e.y, e.a, "#5af0ff", 0.55, 10);
          shake(0.5);
          break;
        case "dead":
          burstParts(e.x, e.y, 80, 340, "#e9ff8a", 4, 1.2);
          addWave(e.x, e.y, 260, "#e9ff8a", 0.8, 6);
          shake(0.9);
          break;
        case "boss":
        case "dash":
          shake(0.35);
          break;
        case "item":
          addWave(e.x, e.y, 70, "#ffd95a", 0.4, 4);
          break;
        default:
          break;
      }
    }
  }

  /* --------------------------------------------------------------- layout */

  function resize() {
    var w = Math.max(1, window.innerWidth);
    var h = Math.max(1, window.innerHeight);
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    var most = 8400000 * view.quality;
    var pixels = w * h * dpr * dpr * view.quality;
    var ratio = dpr * Math.sqrt(view.quality);
    if (pixels > most) {
      ratio = Math.sqrt(most / (w * h));
    }
    view.w = w;
    view.h = h;
    view.dpr = ratio;
    view.scale = Math.sqrt((w * h) / VIEW_AREA);
    view.px = view.scale * ratio;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    sprites = Object.create(null);
  }

  function setQuality(q) {
    if (q !== view.quality) {
      view.quality = q;
      resize();
    }
  }

  /* ----------------------------------------------------------------- draw */

  var S = 1;
  var OX = 0;
  var OY = 0;

  function world() {
    ctx.setTransform(S, 0, 0, S, OX, OY);
  }

  function put(s, x, y) {
    ctx.drawImage(s.el, x - s.half, y - s.half, s.half * 2, s.half * 2);
  }

  function putRot(s, x, y, a, k) {
    var co = Math.cos(a) * S * k;
    var si = Math.sin(a) * S * k;
    ctx.setTransform(co, si, -si, co, OX + x * S, OY + y * S);
    ctx.drawImage(s.el, -s.half, -s.half, s.half * 2, s.half * 2);
  }

  function putTurned(el, x, y) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(el, Math.round(OX + x * S - el.width / 2), Math.round(OY + y * S - el.height / 2));
  }

  function drawFloor(cx, cy, hw, hh) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    world();

    put(haloSprite(), cx, cy);

    var far = Math.sqrt(hw * hw + hh * hh);
    var dist = Math.sqrt(cx * cx + cy * cy);
    ctx.lineWidth = 1.2;
    var r;
    for (r = 125; r < HB.ARENA_R; r += 125) {
      if (Math.abs(r - dist) > far) {
        continue;
      }
      ctx.strokeStyle = r % 500 === 0 ? "rgba(96,190,178,0.3)" : "rgba(96,190,178,0.13)";
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(96,190,178,0.11)";
    ctx.beginPath();
    for (var k = 0; k < 24; k += 1) {
      var a = (k / 24) * TAU;
      var inner = k % 2 ? 500 : 125;
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * HB.ARENA_R, Math.sin(a) * HB.ARENA_R);
    }
    ctx.stroke();

    ctx.strokeStyle = "rgba(96,190,178,0.42)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (r = 500; r <= 1000; r += 500) {
      var marks = r / 5;
      for (k = 0; k < marks; k += 1) {
        a = (k / marks) * TAU;
        var x = Math.cos(a) * r;
        var y = Math.sin(a) * r;
        if (x > cx - hw && x < cx + hw && y > cy - hh && y < cy + hh) {
          var len = k % 5 ? 7 : 16;
          ctx.moveTo(x, y);
          ctx.lineTo(x - Math.cos(a) * len, y - Math.sin(a) * len);
        }
      }
    }
    ctx.stroke();

    var pulse = (beat % 4) / 4;
    ctx.strokeStyle = "rgba(233,255,138," + (0.13 * (1 - pulse)).toFixed(3) + ")";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 20 + pulse * HB.ARENA_R, 0, TAU);
    ctx.stroke();

    if (dist + far > HB.ARENA_R - 20) {
      ctx.fillStyle = "#050408";
      ctx.beginPath();
      ctx.rect(cx - hw - 60, cy - hh - 60, hw * 2 + 120, hh * 2 + 120);
      ctx.arc(0, 0, HB.ARENA_R, 0, TAU, true);
      ctx.fill();
      ctx.strokeStyle = "rgba(233,255,138,0.13)";
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.arc(0, 0, HB.ARENA_R, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = "#e9ff8a";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  function drawPickups(sim, al, x0, x1, y0, y1) {
    var k;
    var list = sim.gems;
    for (k = 0; k < list.n; k += 1) {
      var g = list[k];
      var x = g.px + (g.x - g.px) * al;
      var y = g.py + (g.y - g.py) * al;
      if (x < x0 || x > x1 || y < y0 || y > y1) {
        continue;
      }
      var tier = g.v >= 20 ? 3 : g.v >= 8 ? 2 : g.v >= 2 ? 1 : 0;
      put(gemSprite(tier), x, y + (g.pull ? 0 : Math.sin(clock * 3 + g.phase) * 1.8));
    }
    for (k = 0; k < sim.items.n; k += 1) {
      var o = sim.items[k];
      if (o.kind === "core") {
        ctx.strokeStyle = "rgba(255,217,90,0.4)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(o.x, o.y, 24 + Math.sin(clock * 4) * 4, 0, TAU);
        ctx.stroke();
      }
      put(itemSprite(o.kind), o.x, o.y + Math.sin(clock * 3 + k) * 3);
    }
  }

  function drawMines(sim) {
    for (var k = 0; k < sim.mines.n; k += 1) {
      var m = sim.mines[k];
      if (m.age < 0) {
        continue;
      }
      var grow = Math.min(1, m.age / 0.3);
      ctx.globalAlpha = m.life < 1.5 ? 0.5 + 0.5 * Math.sin(clock * 22) : 1;
      putRot(mineSprite(), m.x, m.y, clock * 0.7, grow * (1 + 0.08 * Math.sin(clock * 6 + k)));
      ctx.globalAlpha = 1;
    }
    world();
  }

  function drawEnemies(sim, al, x0, x1, y0, y1) {
    var list = sim.enemies;
    for (var k = 0; k < list.n; k += 1) {
      var e = list[k];
      var x = e.px + (e.x - e.px) * al;
      var y = e.py + (e.y - e.py) * al;
      if (x < x0 - e.r || x > x1 + e.r || y < y0 - e.r || y > y1 + e.r) {
        continue;
      }
      var a = e.rot;
      if (e.type === "hiss" || e.type === "jammer") {
        a = e.mode === 2 ? Math.atan2(e.ay, e.ax) : Math.atan2(sim.player.y - y, sim.player.x - x);
      } else if (e.type === "hum") {
        a = Math.sin(e.age * 2 + e.phase) * 0.12;
      }
      var birth = Math.min(1, e.age * 4);
      var squash = birth * (e.flash > 0 && !e.boss && !e.elite ? 1.12 : 1);

      if (e.mode === 1) {
        world();
        var reach = e.boss ? 300 : 210;
        ctx.strokeStyle = "rgba(255,61,87," + (0.25 + 0.25 * Math.sin(clock * 30)).toFixed(3) + ")";
        ctx.lineWidth = e.r * 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + e.ax * reach, y + e.ay * reach);
        ctx.stroke();
      }
      if (e.elite) {
        world();
        ctx.strokeStyle = "#ffd95a";
        ctx.lineWidth = 2.6;
        ctx.setLineDash([9, 7]);
        ctx.lineDashOffset = -clock * 26;
        ctx.beginPath();
        ctx.arc(x, y, e.r + 9, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      var hit = e.flash > 0.03;
      if (squash !== 1 || e.boss || e.elite) {
        putRot(enemySprite(e, false), x, y, a, squash);
      } else {
        putTurned(turnedSprite(e, a), x, y);
      }
      if (hit) {
        /* Tough enemies are hit almost constantly, so their tint is softer. */
        ctx.globalAlpha = e.boss || e.elite ? 0.22 : 0.55;
        putRot(enemySprite(e, true), x, y, a, squash);
        ctx.globalAlpha = 1;
      }
      if (e.type === "deadair") {
        world();
        drawFlatline(x, y, e);
      }
    }
    world();
  }

  /* Dead Air's face is a trace that goes from frantic to flat as it dies. */
  function drawFlatline(x, y, e) {
    var amp = (e.hp / e.maxHp) * e.r * 0.4;
    ctx.strokeStyle = "#ffd6dc";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (var q = -1; q <= 1.001; q += 0.08) {
      var edge = 1 - q * q;
      var v = Math.sin(q * 13 + clock * 9) * Math.sin(q * 5 - clock * 4) * amp * edge;
      ctx.lineTo(x + q * e.r * 0.66, y + v);
    }
    ctx.stroke();
  }

  function drawBeam(x, y, a, len) {
    var ex = x + Math.cos(a) * len;
    var ey = y + Math.sin(a) * len;
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(228,255,112,0.07)";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, len, a - 0.5, a);
    ctx.fill();
    ctx.strokeStyle = "rgba(228,255,112,0.2)";
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.strokeStyle = "rgba(228,255,112,0.75)";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.globalCompositeOperation = "source-over";
  }

  function drawWeapons(sim, al, x, y) {
    var k;
    var a;
    if (sim.weapons.sweep) {
      var beams = sim.stat("sweep", "count");
      for (k = 0; k < beams; k += 1) {
        drawBeam(x, y, sim.sweepA + k * Math.PI, sim.sweepLen);
      }
    }
    for (k = 0; k < sim.rings.n; k += 1) {
      var r = sim.rings[k];
      if (r.delay > 0) {
        continue;
      }
      var share = Math.min(1, r.r / r.max);
      ctx.globalAlpha = 1 - share * 0.75;
      ctx.strokeStyle = "rgba(192,139,255,0.3)";
      ctx.lineWidth = 18 * (1 - share) + 4;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = "#dcc0ff";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (sim.weapons.dial) {
      var orb = orbSprite("dial", 10, "#6b97ff", "#eaf0ff");
      ctx.strokeStyle = "rgba(107,151,255,0.22)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, sim.dialR, 0, TAU);
      ctx.stroke();
      for (k = 0; k < sim.dialN; k += 1) {
        a = sim.dialA + (k / sim.dialN) * TAU;
        put(orb, x + Math.cos(a) * sim.dialR, y + Math.sin(a) * sim.dialR);
        if (sim.isOver("dial")) {
          var b = -sim.dialA * 0.8 + (k / sim.dialN) * TAU;
          put(orb, x + Math.cos(b) * sim.dialR * 1.65, y + Math.sin(b) * sim.dialR * 1.65);
        }
      }
    }
    for (k = 0; k < sim.seekers.n; k += 1) {
      var s = sim.seekers[k];
      putRot(chirpSprite(), s.px + (s.x - s.px) * al, s.py + (s.y - s.py) * al, s.a, 1);
    }
    for (k = 0; k < sim.darts.n; k += 1) {
      var d = sim.darts[k];
      putRot(dartSprite(d.big), d.px + (d.x - d.px) * al, d.py + (d.y - d.py) * al, Math.atan2(d.vy, d.vx), 1);
    }
    world();
    ctx.globalCompositeOperation = "lighter";
    for (k = 0; k < sim.arcs.length; k += 1) {
      drawArc(sim.arcs[k], x, y);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  function drawArc(arc) {
    var p = arc.p;
    var fade = arc.life / arc.max;
    var frame = Math.floor(clock * 30);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (var k = 2; k < p.length; k += 2) {
      var x0 = p[k - 2];
      var y0 = p[k - 1];
      var dx = p[k] - x0;
      var dy = p[k + 1] - y0;
      for (var q = 1; q <= 4; q += 1) {
        var j = q === 4 ? 0 : Math.sin(arc.seed + frame * 3.7 + k * 5.1 + q * 9.7) * 0.13;
        ctx.lineTo(x0 + (dx * q) / 4 - dy * j, y0 + (dy * q) / 4 + dx * j);
      }
    }
    ctx.globalAlpha = fade;
    ctx.strokeStyle = "rgba(255,225,77,0.3)";
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.strokeStyle = "#ffe14d";
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawPlayer(sim, x, y, dt) {
    var p = sim.player;
    if (sim.state === "dead") {
      return;
    }
    var diff = Math.atan2(Math.sin(p.face - drawPlayer.a), Math.cos(p.face - drawPlayer.a));
    drawPlayer.a += diff * Math.min(1, dt * 16);
    var blink = p.invuln > 0.45 || (p.hurtT > 0 && Math.sin(clock * 50) > 0);
    ctx.globalAlpha = blink ? 0.55 : 1;
    put(sprite("aura", 44, function (c) {
      var g = c.createRadialGradient(0, 0, 4, 0, 0, 43);
      g.addColorStop(0, "rgba(233,255,138,0.34)");
      g.addColorStop(1, "rgba(233,255,138,0)");
      c.fillStyle = g;
      c.fillRect(-44, -44, 88, 88);
    }), x, y);
    putRot(playerSprite(), x, y, drawPlayer.a, 1.2);
    ctx.globalAlpha = 1;
    world();
    if (p.moving && !view.calm && Math.random() < dt * 40) {
      spawnPart(x - Math.cos(drawPlayer.a) * 15, y - Math.sin(drawPlayer.a) * 15, drawPlayer.a + Math.PI + (Math.random() - 0.5) * 0.6, 70, 0.35, 2.6, "#e9ff8a", false);
    }
    if (p.hp < p.maxHp) {
      var share = p.hp / p.maxHp;
      ctx.fillStyle = "rgba(6,6,10,0.8)";
      ctx.fillRect(x - 22, y + 21, 44, 6);
      ctx.fillStyle = share > 0.5 ? "#8fffc2" : share > 0.25 ? "#ffd95a" : "#ffffff";
      ctx.fillRect(x - 21, y + 22, 42 * share, 4);
    }
  }
  drawPlayer.a = -Math.PI / 2;

  function drawShots(sim, al) {
    var s = orbSprite("shot", 6, "#ff2745", "#ffe9ec");
    var pulse = 1 + 0.12 * Math.sin(clock * 16);
    for (var k = 0; k < sim.shots.n; k += 1) {
      var o = sim.shots[k];
      putRot(s, o.px + (o.x - o.px) * al, o.py + (o.y - o.py) * al, 0, (o.r / 6) * pulse);
    }
    world();
  }

  function drawEffects(dt) {
    var k;
    for (k = waves.length - 1; k >= 0; k -= 1) {
      var w = waves[k];
      w.life -= dt;
      if (w.life <= 0) {
        waves.splice(k, 1);
        continue;
      }
      var t = 1 - w.life / w.max;
      var ease = 1 - (1 - t) * (1 - t);
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = w.w * (1 - t) + 0.5;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r * ease, 0, TAU);
      ctx.stroke();
    }
    for (k = partN - 1; k >= 0; k -= 1) {
      var o = parts[k];
      o.life -= dt;
      if (o.life <= 0) {
        partN -= 1;
        parts[k] = parts[partN];
        parts[partN] = o;
        continue;
      }
      var drag = Math.exp(-3.4 * dt);
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.vx *= drag;
      o.vy *= drag;
      var f = o.life / o.max;
      ctx.globalAlpha = f;
      if (o.line) {
        ctx.strokeStyle = o.color;
        ctx.lineWidth = o.size * 0.7;
        ctx.beginPath();
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(o.x - o.vx * 0.05, o.y - o.vy * 0.05);
        ctx.stroke();
      } else {
        ctx.fillStyle = o.color;
        ctx.fillRect(o.x - o.size / 2, o.y - o.size / 2, o.size, o.size);
      }
    }
    for (k = numN - 1; k >= 0; k -= 1) {
      var n = nums[k];
      n.life -= dt;
      if (n.life <= 0) {
        numN -= 1;
        nums[k] = nums[numN];
        nums[numN] = n;
        continue;
      }
      n.y -= 34 * dt;
      ctx.globalAlpha = Math.min(1, n.life * 4);
      var text = String(n.v);
      var step = n.big ? 9.6 : 7;
      for (var c = 0; c < text.length; c += 1) {
        put(digitSprite(text[c], n.big), n.x + (c - (text.length - 1) / 2) * step, n.y);
      }
    }
    ctx.globalAlpha = 1;
  }

  /* Arrows at the screen edge for bosses, elites and cores out of view. */
  function drawPointers(sim, cx, cy, hw, hh) {
    function pointer(x, y, col) {
      var dx = x - cx;
      var dy = y - cy;
      if (Math.abs(dx) < hw - 10 && Math.abs(dy) < hh - 10) {
        return;
      }
      var k = Math.min((hw - 34) / Math.max(1, Math.abs(dx)), (hh - 64) / Math.max(1, Math.abs(dy)));
      var a = Math.atan2(dy, dx);
      var px = cx + dx * k;
      var py = cy + dy * k;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(a) * 14, py + Math.sin(a) * 14);
      ctx.lineTo(px + Math.cos(a + 2.4) * 12, py + Math.sin(a + 2.4) * 12);
      ctx.lineTo(px + Math.cos(a + Math.PI) * 4, py + Math.sin(a + Math.PI) * 4);
      ctx.lineTo(px + Math.cos(a - 2.4) * 12, py + Math.sin(a - 2.4) * 12);
      ctx.fill();
    }
    var k;
    for (k = 0; k < sim.items.n; k += 1) {
      if (sim.items[k].kind === "core") {
        pointer(sim.items[k].x, sim.items[k].y, "#ffd95a");
      }
    }
    for (k = 0; k < sim.bosses.length; k += 1) {
      pointer(sim.bosses[k].x, sim.bosses[k].y, RED);
    }
  }

  /* alpha is how far real time has moved past the last fixed step, 0 to 1. */
  function draw(sim, alpha, dt) {
    clock += dt;
    beat += dt * 1.75;
    S = view.px;
    var p = sim.player;
    var x = p.px + (p.x - p.px) * alpha;
    var y = p.py + (p.y - p.py) * alpha;
    var hw = view.w / view.scale / 2;
    var hh = view.h / view.scale / 2;

    view.shake = Math.max(0, view.shake - dt * 2.4);
    var amp = view.shake * view.shake * 13;
    var cx = x + Math.sin(clock * 71) * amp;
    var cy = y + Math.cos(clock * 83) * amp;
    view.camX = cx;
    view.camY = cy;
    OX = canvas.width / 2 - cx * S;
    OY = canvas.height / 2 - cy * S;

    ctx.globalAlpha = 1;
    drawFloor(cx, cy, hw, hh);
    drawPickups(sim, alpha, cx - hw - 20, cx + hw + 20, cy - hh - 20, cy + hh + 20);
    drawMines(sim);
    drawEnemies(sim, alpha, cx - hw - 20, cx + hw + 20, cy - hh - 20, cy + hh + 20);
    drawWeapons(sim, alpha, x, y);
    drawPlayer(sim, x, y, dt);
    drawShots(sim, alpha);
    drawEffects(dt);
    drawPointers(sim, cx, cy, hw, hh);
  }

  function reset() {
    partN = 0;
    numN = 0;
    waves.length = 0;
    view.shake = 0;
    drawPlayer.a = -Math.PI / 2;
  }

  resize();

  HB.render = {
    view: view,
    draw: draw,
    consume: consume,
    resize: resize,
    reset: reset,
    setQuality: setQuality,
    count: function () {
      return partN;
    },
    colorOf: color
  };
})();
