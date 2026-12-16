import { renderHook } from '@testing-library/react';
import { OPEN_REFRESH_INTERVAL_MS, RETURN_REFRESH_MIN_GAP_MS, useRefreshOnReturn } from './useRefreshOnReturn';

function setVisibility(state) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('useRefreshOnReturn', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => { jest.useRealTimers(); setVisibility('visible'); });

  test('reloads when the app comes back to the screen, at most once per gap', () => {
    const refresh = jest.fn();
    renderHook(() => useRefreshOnReturn(refresh));
    setVisibility('hidden');
    setVisibility('visible');
    expect(refresh).not.toHaveBeenCalled();
    jest.advanceTimersByTime(RETURN_REFRESH_MIN_GAP_MS + 1);
    setVisibility('hidden');
    setVisibility('visible');
    expect(refresh).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('focus'));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test('reloads now and then while open, never while hidden', () => {
    const refresh = jest.fn();
    renderHook(() => useRefreshOnReturn(refresh));
    jest.advanceTimersByTime(OPEN_REFRESH_INTERVAL_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
    setVisibility('hidden');
    jest.advanceTimersByTime(OPEN_REFRESH_INTERVAL_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test('a page restored from the back-forward cache reloads at once', () => {
    const refresh = jest.fn();
    renderHook(() => useRefreshOnReturn(refresh));
    const event = new Event('pageshow');
    event.persisted = true;
    window.dispatchEvent(event);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test('does nothing when disabled', () => {
    const refresh = jest.fn();
    renderHook(() => useRefreshOnReturn(refresh, { enabled: false }));
    jest.advanceTimersByTime(OPEN_REFRESH_INTERVAL_MS);
    expect(refresh).not.toHaveBeenCalled();
  });
});
