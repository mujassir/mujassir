// The apps that can receive support requests. To add one: a line here, a label "app: <key>" in the
// inbox repository, and the form on its support page.

export interface App {
  name: string;
  /** Starts the reference, as in RUN-1042. */
  prefix: string;
  /** Where "publish" raises a public issue. The GitHub App must be installed on it. */
  repo: string;
  /** Takes requests to join a test in Google Play. */
  testing?: true;
}

export const APPS: ReadonlyMap<string, App> = new Map([
  ["runcheck", { name: "RunCheck", prefix: "RUN", repo: "mujassir/ios-fitness-app" }],
  ["staylow", { name: "Stay Low", prefix: "STAY", repo: "mujassir/game-stay-low", testing: true }],
  ["offload", { name: "Offload", prefix: "OFF", repo: "mujassir/ios-storage-manager" }],
  ["cassette", { name: "Cassette", prefix: "CAS", repo: "mujassir/ios-music-player" }],
  ["daura-ilmiyah", { name: "Daura", prefix: "DAU", repo: "mujassir/daura-ilmiyah", testing: true }],
  ["cutnweld", { name: "Cut & Weld", prefix: "CUT", repo: "mujassir/video-editor" }],
]);

export const TYPES: ReadonlyMap<string, string> = new Map([
  ["question", "Question"],
  ["issue", "Issue"],
  ["idea", "Idea"],
  // From an app's testing page: someone who wants to be added as a tester.
  ["tester", "Tester"],
]);
