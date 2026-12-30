/* PlayDesk ad bridge: asks the host page for a break and waits for its answer. */
(function () {
  "use strict";

  var HB = window.HB;
  var pending = null;
  var counter = 0;
  var TIMEOUT_MS = { interstitial: 20000, rewarded: 45000 };

  function settle(status) {
    if (!pending) {
      return;
    }
    var job = pending;
    pending = null;
    window.clearTimeout(job.timer);
    job.done(status);
  }

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (event.source !== window.parent || !data || data.type !== "playdesk:ad-result") {
      return;
    }
    if (pending && data.requestId === pending.id) {
      settle(data.status === "completed" || data.status === "skipped" ? data.status : "unavailable");
    }
  });

  HB.ads = {
    hosted: window.parent !== window,

    /* done receives completed, skipped, unavailable, timeout or standalone. */
    request: function (placement, reason, done) {
      if (window.parent === window) {
        done("standalone");
        return;
      }
      settle("unavailable");
      counter += 1;
      var id = "hertzbreak-" + Date.now().toString(36) + "-" + counter;
      pending = {
        id: id,
        done: done,
        timer: window.setTimeout(function () {
          settle("timeout");
        }, TIMEOUT_MS[placement])
      };
      try {
        window.parent.postMessage({ type: "playdesk:ad-break", requestId: id, placement: placement, reason: reason }, "*");
      } catch (error) {
        settle("unavailable");
      }
    },

    cancel: function () {
      settle("timeout");
    }
  };
})();
