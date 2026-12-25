// staylow.io: the pages in public/. The site's old address, mujassir.com/staylow, sends visitors here.

const HOME = "staylow.io";
const OLD_PATH = /^\/staylow(?=\/|$)/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const old = url.hostname === "mujassir.com";
    if (old || url.hostname === `www.${HOME}` || (url.hostname === HOME && url.protocol === "http:")) {
      // Keeps the page and what follows it: invite links carry their code there.
      const path = (old ? url.pathname.replace(OLD_PATH, "") : url.pathname) || "/";
      return new Response(null, {
        status: 301,
        headers: { Location: `https://${HOME}${path}${url.search}`, "Cache-Control": "public, max-age=3600" },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
