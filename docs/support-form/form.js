// The support form, shared by every app's support page. Each page has:
//   <section class="support-form" data-app="runcheck" hidden><h2>Send a message</h2></section>
// With data-kind="tester" it asks to join the app's test in Google Play instead: a name and an email.
// The service is in services/support. It stays hidden until SITE_KEY is filled in, and without
// JavaScript, so each page has a <noscript> note.
(() => {
  // Turnstile's public site key, from the Cloudflare dashboard. Not a secret.
  const SITE_KEY = "0x4AAAAAAG_mGOjYp3cNS55d";
  const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
  // The service answers under this path on the page's own site (routes in wrangler.jsonc).
  const API = `${LOCAL ? "http://127.0.0.1:8788" : ""}/api/support/requests`;
  // Turnstile's published test key, which always passes.
  const KEY = LOCAL ? "1x00000000000000000000AA" : SITE_KEY;

  const section = document.querySelector(".support-form[data-app]");
  if (!section || !KEY) return;

  const form = document.createElement("form");
  form.noValidate = true;
  const tester = section.dataset.kind === "tester";
  const WHAT = tester ? "request" : "message";
  const SEND = tester ? "Ask to join" : "Send";
  form.innerHTML = `
    <p class="sf-hint">${tester ? "This goes privately to the developer." : "Your message goes privately to the developer."} Fields marked * are required.</p>
    <p class="sf-hint sf-note" hidden></p>
    <div class="sf-field">
      <label for="sf-name">Name *</label>
      <input id="sf-name" name="name" autocomplete="name" maxlength="80" required aria-describedby="sf-name-error">
      <p class="sf-error" id="sf-name-error"></p>
    </div>
    <div class="sf-field">
      <label for="sf-email">${tester ? "Google account email *" : "Email"}</label>
      <input id="sf-email" name="email" type="email" autocomplete="email" maxlength="254" ${tester ? "required" : ""} aria-describedby="sf-email-hint sf-email-error">
      <p class="sf-hint" id="sf-email-hint">${tester ? "The one you use for Google Play on your phone." : "Optional, but without it we can’t reply."}</p>
      <p class="sf-error" id="sf-email-error"></p>
    </div>
    ${tester ? `
    <div class="sf-field">
      <label for="sf-device">Phone model</label>
      <input id="sf-device" name="device" maxlength="200" aria-describedby="sf-device-hint">
      <p class="sf-hint" id="sf-device-hint">Optional. For example: Pixel 8 with Android 16.</p>
    </div>` : `
    <fieldset class="sf-field sf-types">
      <legend>What is it about? *</legend>
      <label><input type="radio" name="type" value="question" checked> Question</label>
      <label><input type="radio" name="type" value="issue"> Issue</label>
      <label><input type="radio" name="type" value="idea"> Idea</label>
    </fieldset>
    <div class="sf-field">
      <label for="sf-message">Message *</label>
      <textarea id="sf-message" name="message" rows="6" maxlength="4000" required aria-describedby="sf-message-error"></textarea>
      <p class="sf-error" id="sf-message-error"></p>
    </div>
    <div class="sf-field" data-only="issue" hidden>
      <label for="sf-device">Device and app version</label>
      <input id="sf-device" name="device" maxlength="200" aria-describedby="sf-device-hint">
      <p class="sf-hint" id="sf-device-hint">Optional. For example: <span class="sf-example">iPhone 16, iOS 26, version 1.4</span>.</p>
    </div>`}
    <p class="sf-tick" role="status"></p>
    <div class="sf-check"></div>
    <p class="sf-error sf-failed" role="alert"></p>
    <button class="btn btn--primary" type="submit">${SEND}</button>
    <p class="sf-hint">See the <a href="../privacy/">privacy policy</a> for what we keep and for how long.</p>`;
  const done = document.createElement("div");
  done.className = "sf-done";
  done.tabIndex = -1;
  done.hidden = true;
  section.append(form, done);
  section.hidden = false;

  const $ = (selector) => form.querySelector(selector);
  const failed = $(".sf-failed");
  const button = $("button");
  if (section.dataset.device && !tester) $(".sf-example").textContent = section.dataset.device;
  if (section.dataset.note) {
    $(".sf-note").textContent = section.dataset.note;
    $(".sf-note").hidden = false;
  }

  // One ID per message, so that sending again after a lost answer saves it once.
  let id = newId();
  let widget;
  let token = "";
  let waiting = [];
  // Turnstile wants the person to tick its box.
  let mustTick = false;

  /** Turnstile gave no answer: a different problem from the service being out of reach. */
  class CheckError extends Error {}

  function newId() {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    return [...b].map((x) => x.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
  }

  // Turnstile loads only once someone starts on the form, not for everyone reading the page.
  let loading;
  function loadCheck() {
    loading ??= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      // Not turnstile.ready(): it refuses scripts added this way. Once loaded, it is ready.
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        loading = undefined;
        reject(new CheckError("did not load"));
      };
      document.head.append(script);
    }).then(() => {
      widget = window.turnstile.render($(".sf-check"), {
        sitekey: KEY,
        action: "support",
        appearance: "interaction-only",
        callback: (value) => {
          token = value;
          askToTick(false);
          waiting.forEach(({ resolve }) => resolve(value));
          waiting = [];
        },
        "before-interactive-callback": () => askToTick(true),
        "expired-callback": () => (token = ""),
        "error-callback": () => {
          waiting.forEach(({ reject }) => reject(new CheckError("failed")));
          waiting = [];
          return true;
        },
      });
    });
    return loading;
  }
  form.addEventListener("focusin", () => loadCheck().catch(() => {}), { once: true });

  function askToTick(yes) {
    mustTick = yes;
    $(".sf-tick").textContent = yes ? "Tick the box below to confirm you’re a person." : "";
    if (yes && button.disabled) showTick();
  }

  function showTick() {
    button.textContent = "Waiting for you to tick the box…";
    $(".sf-tick").scrollIntoView({ block: "center" });
  }

  async function getToken() {
    await loadCheck();
    if (token) return token;
    if (mustTick) showTick();
    const value = await new Promise((resolve, reject) => {
      waiting.push({ resolve, reject });
      // By itself it takes seconds; a person needs time to find the box.
      setTimeout(() => mustTick || reject(new CheckError("timed out")), 20_000);
      setTimeout(() => reject(new CheckError("timed out")), 180_000);
    });
    button.textContent = "Sending…";
    return value;
  }

  function newToken() {
    token = "";
    askToTick(false);
    if (widget !== undefined) window.turnstile.reset(widget);
  }

  form.addEventListener("change", (event) => {
    if (event.target.name === "type" && !tester) $("[data-only]").hidden = event.target.value !== "issue";
  });

  function showError(name, text) {
    const field = form.elements[name];
    $(`#sf-${name}-error`).textContent = text;
    if (text) field.setAttribute("aria-invalid", "true");
    else field.removeAttribute("aria-invalid");
  }

  const PROBLEMS = {
    name: "Enter your name.",
    email: tester ? "Enter the email address of your Google account." : "Check the email address, or leave it empty.",
    message: "Write at least 10 characters.",
  };

  /** Shows what needs correcting; true when nothing does. */
  function check() {
    const { name: who, email, message } = form.elements;
    const wrong = {
      name: !who.value.trim(),
      email: (tester || Boolean(email.value.trim())) && !(email.value.trim() && email.validity.valid),
      ...(message && { message: message.value.trim().length < 10 }),
    };
    for (const name of Object.keys(wrong)) showError(name, wrong[name] ? PROBLEMS[name] : "");
    const first = Object.keys(wrong).find((name) => wrong[name]);
    if (first) form.elements[first].focus();
    return !first;
  }

  form.addEventListener("input", (event) => {
    if (event.target.getAttribute("aria-invalid")) showError(event.target.name, "");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    failed.textContent = "";
    if (!check()) return;
    button.disabled = true;
    button.textContent = "Sending…";
    try {
      const values = Object.fromEntries(new FormData(form));
      const response = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          app: section.dataset.app,
          type: tester ? "tester" : values.type,
          name: values.name,
          email: values.email,
          message: values.message,
          device: tester || values.type === "issue" ? values.device : "",
          turnstileToken: await getToken(),
        }),
        signal: AbortSignal.timeout(30_000),
      });
      const answer = await response.json().catch(() => ({}));
      if (response.ok && answer.reference) return finish(answer.reference, Boolean(values.email.trim()));
      if (response.status === 400 && PROBLEMS[answer.field] && form.elements[answer.field]) {
        showError(answer.field, PROBLEMS[answer.field]);
        form.elements[answer.field].focus();
      } else if (response.status === 429) {
        failed.textContent = "Too many messages were sent in a short time. Wait a minute, then send again.";
      } else if (response.status === 403) {
        failed.textContent = "We couldn’t confirm that you’re a person. Please send again.";
      } else {
        throw new Error("not sent");
      }
      newToken();
    } catch (error) {
      failed.textContent =
        error instanceof CheckError
          ? `The check that you’re a person didn’t finish, so your ${WHAT} was not sent. Send again. If you use a VPN or a content blocker, try without it.`
          : `Your ${WHAT} was not sent, because our support service couldn’t be reached. Your text is still here: wait a moment and send again.`;
      newToken();
    } finally {
      button.disabled = false;
      button.textContent = SEND;
    }
  });

  function finish(reference, canReply) {
    done.innerHTML = `<p><strong>Your ${WHAT} was sent.</strong></p>
      <p>Your reference is <strong class="sf-reference"></strong>. <span></span></p>
      <button class="btn btn--ghost" type="button">${tester ? "Ask for someone else" : "Send another message"}</button>`;
    done.querySelector(".sf-reference").textContent = reference;
    done.querySelector("span").textContent = tester ? "We’ll email you when you’ve been added, with what to do next." : canReply ? "We’ll reply by email." : "You didn’t give an email address, so we can’t reply.";
    done.querySelector("button").addEventListener("click", () => {
      done.hidden = true;
      form.hidden = false;
      form.elements[tester ? "name" : "message"].focus();
    });
    id = newId();
    for (const field of tester ? ["name", "email", "device"] : ["message"]) form.elements[field].value = "";
    newToken();
    form.hidden = true;
    done.hidden = false;
    done.focus();
  }
})();
