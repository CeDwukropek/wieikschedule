import {
  isPageOutdated, shouldReloadOnReturn, shouldReloadAtStart, waitUntilOutdated, RELOAD_AFTER_AWAY_MS, STARTUP_RELOAD_MS,
} from "./serviceWorkerRegistration";

test("a page whose main script is not among the stored files is outdated", async () => {
  const cacheStorage = { match: jest.fn(async url => (url.endsWith("main.new.js") ? {} : undefined)) };
  expect(await isPageOutdated({ cacheStorage, scriptUrl: "https://x/static/js/main.old.js" })).toBe(true);
  expect(await isPageOutdated({ cacheStorage, scriptUrl: "https://x/static/js/main.new.js" })).toBe(false);
});

test("without the cache API or a main script nothing is outdated", async () => {
  expect(await isPageOutdated({ cacheStorage: null, scriptUrl: "a" })).toBe(false);
  expect(await isPageOutdated({ cacheStorage: { match: async () => undefined }, scriptUrl: null })).toBe(false);
  expect(await isPageOutdated({ cacheStorage: { match: async () => { throw new Error("x"); } }, scriptUrl: "a" })).toBe(false);
});

test("an outdated page reloads only after a while away and never over a dialog", () => {
  expect(shouldReloadOnReturn({ outdated: true, awayMs: RELOAD_AFTER_AWAY_MS, dialogOpen: false })).toBe(true);
  expect(shouldReloadOnReturn({ outdated: true, awayMs: RELOAD_AFTER_AWAY_MS - 1, dialogOpen: false })).toBe(false);
  expect(shouldReloadOnReturn({ outdated: true, awayMs: RELOAD_AFTER_AWAY_MS * 10, dialogOpen: true })).toBe(false);
  expect(shouldReloadOnReturn({ outdated: false, awayMs: RELOAD_AFTER_AWAY_MS * 10, dialogOpen: false })).toBe(false);
});

test("a new version replaces the page during its start only before any tap and without a dialog", () => {
  const base = { outdated: true, sinceStartMs: 2000, interacted: false, dialogOpen: false };
  expect(shouldReloadAtStart(base)).toBe(true);
  expect(shouldReloadAtStart({ ...base, outdated: false })).toBe(false);
  expect(shouldReloadAtStart({ ...base, interacted: true })).toBe(false);
  expect(shouldReloadAtStart({ ...base, dialogOpen: true })).toBe(false);
  expect(shouldReloadAtStart({ ...base, sinceStartMs: STARTUP_RELOAD_MS })).toBe(false);
});

test("the page is checked again until the old files are gone", async () => {
  const answers = [false, false, true];
  const check = jest.fn(async () => answers.shift());
  expect(await waitUntilOutdated({ check, tries: 5, gapMs: 0 })).toBe(true);
  expect(check).toHaveBeenCalledTimes(3);
  const never = jest.fn(async () => false);
  expect(await waitUntilOutdated({ check: never, tries: 3, gapMs: 0 })).toBe(false);
  expect(never).toHaveBeenCalledTimes(3);
});
