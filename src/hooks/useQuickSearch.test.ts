import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  QUICK_SEARCH_DEBOUNCE_MS,
  useQuickSearch,
} from "@/hooks/useQuickSearch";
import {
  AniListError,
  getAniListClient,
  type AniListClient,
  type SearchResult,
} from "@/services/anilist";
import { makeAnimeMetadata } from "@/test/fixtures";

vi.mock("@/services/anilist", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/services/anilist");
  return {
    ...actual,
    getAniListClient: vi.fn(),
  };
});

function setOnline(online: boolean): void {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value: online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useQuickSearch", () => {
  const searchMock = vi.fn<AniListClient["search"]>();

  beforeEach(() => {
    vi.useFakeTimers();
    searchMock.mockReset();
    searchMock.mockResolvedValue({ results: [], hasNextPage: false });
    vi.mocked(getAniListClient).mockReturnValue({
      search: searchMock,
      fetchByIds: vi.fn(),
      fetchRelationsByIds: vi.fn(),
      fetchRecommendations: vi.fn(),
      fetchSeason: vi.fn(),
      fetchAiringSchedules: vi.fn(),
    });
    setOnline(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    setOnline(true);
    vi.restoreAllMocks();
  });

  it("does not search AniList below 3 characters", async () => {
    const { result } = renderHook(() => useQuickSearch(true));
    expect(result.current.remoteStatus).toBe("idle");

    act(() => {
      result.current.setQuery("na");
    });
    expect(result.current.remoteStatus).toBe("too-short");

    await act(async () => {
      vi.advanceTimersByTime(QUICK_SEARCH_DEBOUNCE_MS + 100);
      await Promise.resolve();
    });

    expect(searchMock).not.toHaveBeenCalled();
    expect(result.current.remoteStatus).toBe("too-short");
  });

  it("debounces AniList searches and cancels outdated requests", async () => {
    const first = deferred<SearchResult>();
    const second = deferred<SearchResult>();
    const signals: (AbortSignal | undefined)[] = [];

    searchMock.mockImplementation((_term, _page, options) => {
      signals.push(options?.signal);
      return signals.length === 1 ? first.promise : second.promise;
    });

    const { result } = renderHook(() => useQuickSearch(true));

    act(() => {
      result.current.setQuery("nar");
    });
    expect(result.current.remoteStatus).toBe("loading");
    expect(searchMock).not.toHaveBeenCalled();

    // Advance past debounce for "nar".
    await act(async () => {
      vi.advanceTimersByTime(QUICK_SEARCH_DEBOUNCE_MS);
      await Promise.resolve();
    });
    expect(searchMock).toHaveBeenCalledTimes(1);
    expect(searchMock).toHaveBeenCalledWith("nar", 1, { signal: expect.any(AbortSignal) as AbortSignal });
    expect(signals[0]?.aborted).toBe(false);

    // Type a new query while "nar" is still in flight: "nar" must abort immediately.
    act(() => {
      result.current.setQuery("naruto");
    });
    expect(signals[0]?.aborted).toBe(true);
    expect(result.current.remoteStatus).toBe("loading");

    await act(async () => {
      vi.advanceTimersByTime(QUICK_SEARCH_DEBOUNCE_MS);
      await Promise.resolve();
    });
    expect(searchMock).toHaveBeenCalledTimes(2);
    expect(searchMock).toHaveBeenLastCalledWith("naruto", 1, {
      signal: expect.any(AbortSignal) as AbortSignal,
    });

    // Resolve stale first response and confirm it is ignored.
    await act(async () => {
      first.resolve({
        results: [makeAnimeMetadata({ id: 1, titleEnglish: "Stale Result" })],
        hasNextPage: false,
      });
      await Promise.resolve();
    });
    expect(result.current.remoteResults).toEqual([]);
    expect(result.current.remoteStatus).toBe("loading");

    // Resolve latest response.
    await act(async () => {
      second.resolve({
        results: [makeAnimeMetadata({ id: 2, titleEnglish: "Naruto" })],
        hasNextPage: false,
      });
      await Promise.resolve();
    });
    expect(result.current.remoteStatus).toBe("success");
    expect(result.current.remoteResults.map((anime) => anime.titleEnglish)).toEqual(["Naruto"]);
  });

  it("aborts in-flight requests when closed", async () => {
    const pending = deferred<SearchResult>();
    let capturedSignal: AbortSignal | undefined;
    searchMock.mockImplementation((_term, _page, options) => {
      capturedSignal = options?.signal;
      return pending.promise;
    });

    const { result, rerender } = renderHook(({ open }) => useQuickSearch(open), {
      initialProps: { open: true },
    });

    act(() => {
      result.current.setQuery("frieren");
    });
    await act(async () => {
      vi.advanceTimersByTime(QUICK_SEARCH_DEBOUNCE_MS);
      await Promise.resolve();
    });
    expect(capturedSignal?.aborted).toBe(false);

    rerender({ open: false });
    expect(capturedSignal?.aborted).toBe(true);
  });

  it("reports offline state without querying AniList", async () => {
    setOnline(false);
    const { result, unmount } = renderHook(() => useQuickSearch(true));

    act(() => {
      result.current.setQuery("one piece");
    });
    await act(async () => {
      vi.advanceTimersByTime(QUICK_SEARCH_DEBOUNCE_MS + 50);
      await Promise.resolve();
    });

    expect(searchMock).not.toHaveBeenCalled();
    expect(result.current.remoteStatus).toBe("offline");
    unmount();
  });

  it("reports rate-limit errors and supports retry", async () => {
    searchMock
      .mockRejectedValueOnce(new AniListError("rate-limit", "Too many requests"))
      .mockResolvedValueOnce({
        results: [makeAnimeMetadata({ id: 99, titleEnglish: "Frieren" })],
        hasNextPage: false,
      });

    const { result } = renderHook(() => useQuickSearch(true));

    act(() => {
      result.current.setQuery("frieren");
    });
    await act(async () => {
      vi.advanceTimersByTime(QUICK_SEARCH_DEBOUNCE_MS);
      await Promise.resolve();
    });
    expect(result.current.remoteStatus).toBe("rate-limit");

    act(() => {
      result.current.retry();
    });
    expect(result.current.remoteStatus).toBe("loading");

    await act(async () => {
      await Promise.resolve();
    });
    expect(searchMock).toHaveBeenCalledTimes(2);
    expect(result.current.remoteStatus).toBe("success");
    expect(result.current.remoteResults.map((anime) => anime.id)).toEqual([99]);
  });
});
