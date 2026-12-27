/* Where Android visitors get Stay Low. The pages link to the App Store; on Android the buttons are
   changed to this. Once the app is public on Google Play, set url to
   https://play.google.com/store/apps/details?id=com.mujassir.staylow and update the words. */
(() => {
  "use strict";

  const ANDROID = {
    url: "/android/#test",
    short: "join Android test",
    long: "Join the Android test",
    fine: "Free, with no ads and nothing to buy. In testing, for Android 8 or later.",
  };

  if (!/Android/i.test(navigator.userAgent)) return;
  window.stayLowAndroid = ANDROID; // demo/game.js uses it on the game over card

  document.querySelectorAll('a.pill[href*="apps.apple.com"], a.btn[href*="apps.apple.com"]').forEach((a) => {
    a.href = ANDROID.url;
    a.removeAttribute("target");
    a.querySelector(".apple")?.remove();
    const pill = a.classList.contains("pill");
    a.textContent = pill ? ANDROID.short : ANDROID.long;
  });
  const fine = document.querySelector(".hero__fine");
  if (fine) fine.textContent = ANDROID.fine;
})();
