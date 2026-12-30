/*
 * PlayDesk serves games from an opaque-origin iframe, where touching
 * window.localStorage throws a SecurityError. This gives the game a working
 * in-memory store there and leaves the real one alone everywhere else.
 */
(function () {
  "use strict";

  function createMemoryStorage() {
    var data = Object.create(null);
    return {
      get length() {
        return Object.keys(data).length;
      },
      key: function (index) {
        var keys = Object.keys(data);
        return index < keys.length ? keys[index] : null;
      },
      getItem: function (key) {
        return key in data ? data[key] : null;
      },
      setItem: function (key, value) {
        data[key] = String(value);
      },
      removeItem: function (key) {
        delete data[key];
      },
      clear: function () {
        data = Object.create(null);
      }
    };
  }

  var usable = false;
  try {
    var probe = "__hertzbreak_probe__";
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    usable = true;
  } catch (error) {
    usable = false;
  }

  if (!usable) {
    var memory = createMemoryStorage();
    try {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get: function () {
          return memory;
        }
      });
    } catch (error) {
      window.__memoryStorage = memory;
    }
  }

  ["pushState", "replaceState"].forEach(function (name) {
    var original = window.history && window.history[name];
    if (typeof original !== "function") {
      return;
    }
    try {
      window.history[name] = function () {
        try {
          return original.apply(window.history, arguments);
        } catch (error) {
          return undefined;
        }
      };
    } catch (error) {
      return;
    }
  });
})();
