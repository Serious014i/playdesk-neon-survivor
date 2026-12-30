/* Movement from keys, a floating touch stick, or holding the mouse button. */
(function () {
  "use strict";

  var HB = window.HB;
  var base = document.getElementById("stick");
  var knob = document.getElementById("stick-knob");
  var keys = Object.create(null);
  var stick = { id: null, x: 0, y: 0, dx: 0, dy: 0 };
  var mouse = { down: false, x: 0, y: 0 };
  var RADIUS = 52;

  var AXES = {
    KeyW: [0, -1],
    ArrowUp: [0, -1],
    KeyS: [0, 1],
    ArrowDown: [0, 1],
    KeyA: [-1, 0],
    ArrowLeft: [-1, 0],
    KeyD: [1, 0],
    ArrowRight: [1, 0]
  };

  window.addEventListener("keydown", function (event) {
    if (AXES[event.code]) {
      keys[event.code] = true;
    }
  });
  window.addEventListener("keyup", function (event) {
    if (AXES[event.code]) {
      keys[event.code] = false;
    }
  });

  function release() {
    stick.id = null;
    stick.dx = 0;
    stick.dy = 0;
    base.classList.remove("on");
  }

  function placeKnob() {
    knob.style.transform = "translate(" + stick.dx * RADIUS + "px," + stick.dy * RADIUS + "px)";
  }

  /* Listens on the window so a press during a screen fade still counts. */
  window.addEventListener("pointerdown", function (event) {
    if (!HB.input.enabled || (event.target.closest && event.target.closest("button"))) {
      return;
    }
    if (event.pointerType === "mouse") {
      if (event.button === 0) {
        mouse.down = true;
        mouse.x = event.clientX;
        mouse.y = event.clientY;
      }
      return;
    }
    if (stick.id !== null) {
      return;
    }
    stick.id = event.pointerId;
    stick.x = event.clientX;
    stick.y = event.clientY;
    stick.dx = 0;
    stick.dy = 0;
    base.style.left = stick.x + "px";
    base.style.top = stick.y + "px";
    base.classList.add("on");
    placeKnob();
  });

  window.addEventListener("pointermove", function (event) {
    if (event.pointerType === "mouse") {
      mouse.x = event.clientX;
      mouse.y = event.clientY;
      return;
    }
    if (event.pointerId !== stick.id) {
      return;
    }
    var dx = event.clientX - stick.x;
    var dy = event.clientY - stick.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d > RADIUS * 1.6) {
      /* The base trails a long drag so reversing direction stays quick. */
      stick.x += (dx / d) * (d - RADIUS * 1.6);
      stick.y += (dy / d) * (d - RADIUS * 1.6);
      base.style.left = stick.x + "px";
      base.style.top = stick.y + "px";
    }
    var k = d > RADIUS ? 1 / d : 1 / RADIUS;
    stick.dx = dx * k;
    stick.dy = dy * k;
    placeKnob();
  });

  function onEnd(event) {
    if (event.pointerType === "mouse") {
      mouse.down = false;
    } else if (event.pointerId === stick.id) {
      release();
    }
  }
  window.addEventListener("pointerup", onEnd);
  window.addEventListener("pointercancel", onEnd);
  window.addEventListener("contextmenu", function (event) {
    event.preventDefault();
  });

  HB.input = {
    enabled: false,
    isMoveKey: function (code) {
      return !!AXES[code];
    },
    clear: function () {
      keys = Object.create(null);
      mouse.down = false;
      release();
    },
    /* Lets go of the stick but remembers held keys, for the card screen. */
    dropPointer: function () {
      mouse.down = false;
      release();
    },
    read: function (out) {
      var x = 0;
      var y = 0;
      for (var code in AXES) {
        if (keys[code]) {
          x += AXES[code][0];
          y += AXES[code][1];
        }
      }
      x = Math.max(-1, Math.min(1, x));
      y = Math.max(-1, Math.min(1, y));
      if (!x && !y && stick.id !== null) {
        var len = Math.sqrt(stick.dx * stick.dx + stick.dy * stick.dy);
        if (len > 0.16) {
          x = stick.dx;
          y = stick.dy;
        }
      }
      if (!x && !y && mouse.down) {
        var mx = mouse.x - window.innerWidth / 2;
        var my = mouse.y - window.innerHeight / 2;
        var md = Math.sqrt(mx * mx + my * my);
        if (md > 14) {
          x = mx / md;
          y = my / md;
        }
      }
      out.x = x;
      out.y = y;
    }
  };
})();
