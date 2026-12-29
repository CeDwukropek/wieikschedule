import { reloadOnceForChunk } from "./lazyWithReload";

function memoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

test("a missing part of an old page reloads it once", () => {
  const storage = memoryStorage(), reload = jest.fn();
  expect(reloadOnceForChunk(new Error("ChunkLoadError"), { storage, reload, now: 1_000_000 })).toBe(true);
  expect(reload).toHaveBeenCalledTimes(1);
});

test("a second failure right after the reload is shown instead of looping", () => {
  const storage = memoryStorage(), reload = jest.fn();
  reloadOnceForChunk(new Error("x"), { storage, reload, now: 1_000_000 });
  expect(reloadOnceForChunk(new Error("x"), { storage, reload, now: 1_010_000 })).toBe(false);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(reloadOnceForChunk(new Error("x"), { storage, reload, now: 1_100_000 })).toBe(true);
});
