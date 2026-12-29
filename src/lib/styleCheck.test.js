import { isStylesheetBroken, healIfUnstyled, clearStoredFiles, isClearingStoredFiles } from "./styleCheck";

function page(sheet) {
  document.head.innerHTML = '<link rel="stylesheet" href="/static/css/main.abc.css">';
  const link = document.head.querySelector("link");
  Object.defineProperty(link, "sheet", { value: sheet, configurable: true });
  return link;
}
const memoryStorage = () => { const data = {}; return { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } }; };
const fakeWindow = () => ({
  fetch: jest.fn(async () => ({})),
  caches: { keys: jest.fn(async () => ["workbox-precache-v2", "public-files"]), delete: jest.fn(async () => true) },
  navigator: { serviceWorker: { getRegistrations: jest.fn(async () => [{ unregister: jest.fn(async () => true) }]) } },
});

beforeEach(() => jest.spyOn(console, "warn").mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

test("a missing or empty stylesheet is broken, a loaded one is not", () => {
  expect(isStylesheetBroken(page(null))).toBe(true);
  expect(isStylesheetBroken(page({ cssRules: [] }))).toBe(true);
  expect(isStylesheetBroken(page({ cssRules: [{}] }))).toBe(false);
  expect(isStylesheetBroken(null)).toBe(false);
});

test("a loaded stylesheet changes nothing", () => {
  page({ cssRules: [{}] });
  const win = fakeWindow();
  expect(healIfUnstyled({ win, storage: memoryStorage() })).toBe(false);
  expect(win.fetch).not.toHaveBeenCalled();
  expect(document.head.querySelectorAll("link")).toHaveLength(1);
});

test("a broken stylesheet is loaded again under a fresh address and the stored files are cleared once", async () => {
  page(null);
  const win = fakeWindow();
  const storage = memoryStorage();
  expect(healIfUnstyled({ win, storage, now: 1000000 })).toBe(true);
  const links = document.head.querySelectorAll("link");
  expect(links).toHaveLength(2);
  expect(links[1].href).toContain("/static/css/main.abc.css?fresh=1000000");
  expect(isClearingStoredFiles()).toBe(true);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(win.fetch).toHaveBeenCalledWith(expect.stringContaining("/static/css/main.abc.css"), { cache: "reload" });
  expect(win.caches.delete).toHaveBeenCalledTimes(2);
  // Soon after, the fresh address is used again but nothing is cleared a second time.
  page(null);
  const again = fakeWindow();
  expect(healIfUnstyled({ win: again, storage, now: 1000000 + 5000 })).toBe(true);
  expect(again.fetch).not.toHaveBeenCalled();
});

test("clearing works without the cache API or a service worker", async () => {
  await expect(clearStoredFiles("/x.css", { win: { fetch: jest.fn(async () => { throw new Error("offline"); }) } })).resolves.toBeUndefined();
});
