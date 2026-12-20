/*
 * JobTracker: find and fill a career portal's sign-in or create-account form.
 *
 * Injected into one tab on demand (chrome.scripting, the extension's isolated world), the same
 * way lib/extract.js is. The page's own scripts can't see these functions or their arguments.
 *
 *   detect(document)                 what kind of form the page shows; never reads field values
 *   waitForForm(document, ms)        detect(), waiting for a form a single-page app renders late
 *   fillLogin(document, creds, origin, opts)   puts the saved username and password in the form
 *   readSignup(document, origin)     the email/username typed on a create-account form, and the
 *                                    password length rules, so a fitting password can be made
 *   fillNewPassword(document, password, origin)   the generated password, in every new-password box
 *   generatePassword(length, crypto) a random password from crypto.getRandomValues
 *
 * Values are set with the native value setter and announced with input/change events, so React,
 * Workday and similar portals register them. Nothing here submits a form, stores anything, or
 * returns a password.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module && module.exports) module.exports = api;
  else root.JobTrackerLogin = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var TEXTLIKE = /^(text|email|tel|)$/;
  var USERISH = /user|e-?mail|login|account|member|candidate|applicant|\bid\b|identifier/i;
  var EMAILISH = /e-?mail/i;
  var NOT_USER = /search|query|^q$|coupon|promo|captcha|otp|code|phone|mobile|first.?name|last.?name|full.?name/i;
  var OLD_PASSWORD = /current|old|existing/i;
  var SIGNUP_TEXT = /create (an |your )?account|sign ?up|register|new account|join now|get started/i;

  function hints(el) {
    return [el.name, el.id, el.getAttribute("autocomplete"), el.getAttribute("placeholder"), el.getAttribute("aria-label"), labelText(el)]
      .filter(Boolean)
      .join(" ");
  }

  function labelText(el) {
    try {
      if (el.labels && el.labels.length) return el.labels[0].textContent || "";
      var by = el.getAttribute("aria-labelledby");
      if (by) {
        var l = el.ownerDocument.getElementById(by.split(/\s+/)[0]);
        if (l) return l.textContent || "";
      }
    } catch (e) {
      // ignore
    }
    return "";
  }

  function visible(el) {
    if (!el || el.disabled || el.readOnly || el.type === "hidden") return false;
    if (el.closest("[hidden], [aria-hidden='true'], [inert]")) return false;
    var win = el.ownerDocument.defaultView;
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      var cs = win.getComputedStyle(n);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
    }
    // Real browsers lay pages out; jsdom (tests) doesn't, so only trust geometry when the page has some.
    var docBox = el.ownerDocument.documentElement.getClientRects().length;
    if (docBox && !el.getClientRects().length) return false;
    return true;
  }

  function passwordFields(doc) {
    return Array.prototype.filter.call(doc.querySelectorAll("input[type='password']"), visible);
  }

  function scopeOf(el) {
    return (el && (el.form || el.closest("form, [role='form'], [role='dialog']"))) || el.ownerDocument;
  }

  function before(a, b) {
    return !!(a.compareDocumentPosition(b) & 4); // b follows a
  }

  /** The username/email box for a password box: a likely-named one before it, else the closest text box before it. */
  function usernameFieldFor(pw, doc) {
    var scope = pw ? scopeOf(pw) : doc;
    var inputs = Array.prototype.filter.call(scope.querySelectorAll("input"), function (el) {
      var type = (el.getAttribute("type") || "").toLowerCase();
      return TEXTLIKE.test(type) && visible(el) && (!pw || before(el, pw));
    });
    var named = inputs.filter(function (el) {
      var ac = (el.getAttribute("autocomplete") || "").toLowerCase();
      if (/username|email/.test(ac)) return true;
      if (el.type === "email") return true;
      var h = hints(el);
      return USERISH.test(h) && !NOT_USER.test(el.name || el.id || "");
    });
    if (named.length) return pw ? named[named.length - 1] : named[0];
    if (!pw) return null; // a lone text box is not a sign-in form
    var plain = inputs.filter(function (el) {
      return !NOT_USER.test(hints(el));
    });
    return plain.length ? plain[plain.length - 1] : null;
  }

  function isNewPassword(el) {
    var ac = (el.getAttribute("autocomplete") || "").toLowerCase();
    if (ac.indexOf("new-password") !== -1) return true;
    if (ac.indexOf("current-password") !== -1) return false;
    return !OLD_PASSWORD.test(hints(el));
  }

  /**
   * { kind, origin } where kind is "login" (a password box), "signup" (a create-account form:
   * new-password boxes, or a password and its confirmation), "username" (the first step of a
   * two-step sign-in: only an email/username box) or null.
   */
  function detect(doc) {
    var loc = doc.defaultView.location;
    var out = { kind: null, origin: loc.origin, url: loc.origin + loc.pathname };
    var pws = passwordFields(doc);
    if (pws.length) {
      var newOnes = pws.filter(function (el) {
        return (el.getAttribute("autocomplete") || "").toLowerCase().indexOf("new-password") !== -1;
      });
      var sameScope = pws.filter(function (el) {
        return scopeOf(el) === scopeOf(pws[0]);
      });
      var scopeText = (scopeOf(pws[0]).textContent || "") + " " + (doc.title || "");
      var signup = newOnes.length > 0 || (sameScope.length >= 2 && sameScope.filter(isNewPassword).length >= 2) ||
        (sameScope.length >= 2 && SIGNUP_TEXT.test(scopeText));
      out.kind = signup ? "signup" : "login";
      return out;
    }
    // The first step of a two-step sign-in is a short form: one username/email box (maybe a
    // "remember me" box). A job application form also asks for an email, among many fields.
    var user = usernameFieldFor(null, doc);
    if (user) {
      var ac = (user.getAttribute("autocomplete") || "").toLowerCase();
      var boxes = Array.prototype.filter.call(scopeOf(user).querySelectorAll("input, select, textarea"), function (el) {
        var t = (el.getAttribute("type") || "").toLowerCase();
        return visible(el) && !/^(checkbox|radio|submit|button|image|reset|search)$/.test(t);
      });
      if (boxes.length <= 2 || (ac.indexOf("username") !== -1 && boxes.length <= 3)) out.kind = "username";
    }
    return out;
  }

  /** detect(), but waits up to `ms` for a sign-in form that a single-page app renders after load. */
  function waitForForm(doc, ms) {
    var first = detect(doc);
    if (first.kind === "login" || first.kind === "signup") return Promise.resolve(first);
    return new Promise(function (resolve) {
      var done = false;
      var finish = function (r) {
        if (done) return;
        done = true;
        obs.disconnect();
        clearTimeout(timer);
        resolve(r);
      };
      var obs = new doc.defaultView.MutationObserver(function () {
        var r = detect(doc);
        if (r.kind === "login" || r.kind === "signup") finish(r);
      });
      obs.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["type", "style", "class", "hidden"] });
      var timer = setTimeout(function () {
        finish(detect(doc));
      }, ms || 0);
    });
  }

  function setValue(el, value) {
    var win = el.ownerDocument.defaultView;
    var proto = el instanceof win.HTMLTextAreaElement ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
    var setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    try {
      el.focus({ preventScroll: true });
    } catch (e) {
      // ignore
    }
    el.dispatchEvent(new win.Event("focus", { bubbles: false }));
    setter.call(el, value);
    var input;
    try {
      input = new win.InputEvent("input", { bubbles: true, composed: true, inputType: "insertReplacementText", data: value });
    } catch (e) {
      input = new win.Event("input", { bubbles: true, composed: true });
    }
    el.dispatchEvent(input);
    el.dispatchEvent(new win.Event("change", { bubbles: true }));
    el.dispatchEvent(new win.Event("blur", { bubbles: false }));
    el.dispatchEvent(new win.Event("focusout", { bubbles: true }));
  }

  function wrongPage(doc, origin) {
    return !origin || doc.defaultView.location.origin !== origin;
  }

  /**
   * Fills the saved login. `creds` is { loginEmail, loginUsername, password }. Refuses if the
   * tab is no longer on `origin`. With `opts.onlyEmpty` (auto-fill), boxes that already hold
   * something are left alone. Returns { ok, username, password, reason } and never the values.
   */
  function fillLogin(doc, creds, origin, opts) {
    opts = opts || {};
    if (wrongPage(doc, origin)) return { ok: false, reason: "navigated" };
    var pws = passwordFields(doc);
    var pw = pws.filter(function (el) {
      return (el.getAttribute("autocomplete") || "").toLowerCase().indexOf("new-password") === -1;
    })[0] || pws[0] || null;
    var user = usernameFieldFor(pw, doc);
    var res = { ok: false, username: false, password: false, reason: null };
    if (user) {
      // An "Email or username" box takes the username when one is saved.
      var h = hints(user);
      var wantsEmail = user.type === "email" || (EMAILISH.test(h) && !/user/i.test(h));
      var name = wantsEmail ? creds.loginEmail || creds.loginUsername : creds.loginUsername || creds.loginEmail;
      if (name && !(opts.onlyEmpty && user.value)) {
        setValue(user, name);
        res.username = true;
      }
    }
    if (pw && creds.password && !(opts.onlyEmpty && pw.value)) {
      setValue(pw, creds.password);
      res.password = true;
    }
    res.ok = res.username || res.password;
    if (!res.ok) res.reason = pw || user ? "nothing_to_fill" : "no_form";
    return res;
  }

  function newPasswordFields(doc) {
    var pws = passwordFields(doc);
    var scope = pws.length ? scopeOf(pws[0]) : null;
    return pws.filter(function (el) {
      return scopeOf(el) === scope && isNewPassword(el);
    });
  }

  /** The email/username typed on a create-account form, and the length the password must fit. */
  function readSignup(doc, origin) {
    if (wrongPage(doc, origin)) return { ok: false, reason: "navigated" };
    var fields = newPasswordFields(doc);
    if (!fields.length) return { ok: false, reason: "no_form" };
    var user = usernameFieldFor(fields[0], doc);
    var max = 0;
    var min = 0;
    fields.forEach(function (el) {
      if (el.maxLength > 0) max = max ? Math.min(max, el.maxLength) : el.maxLength;
      if (el.minLength > 0) min = Math.max(min, el.minLength);
    });
    return { ok: true, username: user ? String(user.value || "").trim() : "", maxLength: max, minLength: min, fields: fields.length };
  }

  /** Puts the generated password in every new-password box of the form (password and confirmation). */
  function fillNewPassword(doc, password, origin) {
    if (wrongPage(doc, origin)) return { ok: false, reason: "navigated" };
    var fields = newPasswordFields(doc);
    fields.forEach(function (el) {
      setValue(el, password);
    });
    return { ok: fields.length > 0, count: fields.length, reason: fields.length ? null : "no_form" };
  }

  var LOWER = "abcdefghijkmnopqrstuvwxyz";
  var UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  var DIGITS = "23456789";
  var SYMBOLS = "!@#$%*-_+?";

  /** An unbiased random index below n, from crypto.getRandomValues (rejection sampling). */
  function randomBelow(n, cryptoObj) {
    var buf = new Uint32Array(1);
    var limit = Math.floor(0x100000000 / n) * n;
    var x;
    do {
      cryptoObj.getRandomValues(buf);
      x = buf[0];
    } while (x >= limit);
    return x % n;
  }

  /**
   * A random password with at least one lower-case letter, capital, digit and symbol (most portal
   * rules), without look-alike characters. `length` is clamped to 8-64 (default 20).
   */
  function generatePassword(length, cryptoObj) {
    cryptoObj = cryptoObj || (typeof crypto !== "undefined" ? crypto : null);
    if (!cryptoObj || !cryptoObj.getRandomValues) throw new Error("No secure random source.");
    var n = Math.max(8, Math.min(64, length || 20));
    var all = LOWER + UPPER + DIGITS + SYMBOLS;
    var chars = [LOWER, UPPER, DIGITS, SYMBOLS].map(function (set) {
      return set[randomBelow(set.length, cryptoObj)];
    });
    while (chars.length < n) chars.push(all[randomBelow(all.length, cryptoObj)]);
    for (var i = chars.length - 1; i > 0; i--) {
      var j = randomBelow(i + 1, cryptoObj);
      var t = chars[i];
      chars[i] = chars[j];
      chars[j] = t;
    }
    return chars.join("");
  }

  /** The password length to use for a form's rules: 20, or what the form allows. */
  function lengthFor(rules) {
    var len = 20;
    if (rules && rules.maxLength > 0) len = Math.min(len, rules.maxLength);
    if (rules && rules.minLength > 0) len = Math.max(len, rules.minLength);
    return len;
  }

  return {
    detect: detect,
    waitForForm: waitForForm,
    fillLogin: fillLogin,
    readSignup: readSignup,
    fillNewPassword: fillNewPassword,
    generatePassword: generatePassword,
    lengthFor: lengthFor,
  };
});
