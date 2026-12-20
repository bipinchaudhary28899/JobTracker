/*
 * Test fixture helper: makes inputs behave like React-controlled inputs.
 *
 * React keeps its own copy of each input's value (a "value tracker" on the element). Setting
 * `input.value = x` from a script updates that copy too, so React ignores the next input event and
 * the form state never changes. Only the native setter on HTMLInputElement.prototype, followed by
 * an input event, gets through. This file reproduces that so the fixture shows whether a fill
 * really registered: the "Form state" box lists what the "framework" saw.
 */
(function () {
  "use strict";
  var state = {};
  var native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");

  function render() {
    var out = document.getElementById("state");
    if (!out) return;
    out.textContent = JSON.stringify(
      Object.keys(state).reduce(function (o, k) {
        o[k] = /password/i.test(k) ? (state[k] ? "set (" + state[k].length + " chars)" : "") : state[k];
        return o;
      }, {}),
      null,
      2,
    );
  }

  window.fixtureState = state;
  window.fixtureSubmitted = false;

  document.querySelectorAll("input[name]").forEach(function (el) {
    var tracked = "";
    state[el.name] = "";
    Object.defineProperty(el, "value", {
      configurable: true,
      get: function () {
        return native.get.call(this);
      },
      set: function (v) {
        tracked = String(v);
        native.set.call(this, v);
      },
    });
    el.addEventListener("input", function () {
      var current = native.get.call(el);
      if (current === tracked) return; // React: "no change", the event is dropped
      tracked = current;
      state[el.name] = current;
      render();
    });
  });

  document.querySelectorAll("form").forEach(function (f) {
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      window.fixtureSubmitted = true;
      var s = document.getElementById("submitted");
      if (s) s.textContent = "Submitted";
    });
  });
  render();
})();
