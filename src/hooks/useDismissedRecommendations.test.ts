import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useDismissedRecommendations } from "@/hooks/useDismissedRecommendations";
import {
  dismissRecommendation,
  listDismissedRecommendations,
  restoreDismissedRecommendation,
} from "@/services/repositories/recommendationRepository";

vi.mock("@/services/repositories/recommendationRepository", () => ({
  listDismissedRecommendations: vi.fn(),
  dismissRecommendation: vi.fn(),
  restoreDismissedRecommendation: vi.fn(),
}));

const sampleDismissed = {
  animeId: 154587,
  titleRomaji: "Sousou no Frieren",
  titleEnglish: "Frieren: Beyond Journey's End",
  dismissedAt: 1_700_000_000,
};

describe("useDismissedRecommendations", () => {
  const listMock = vi.mocked(listDismissedRecommendations);
  const dismissMock = vi.mocked(dismissRecommendation);
  const restoreMock = vi.mocked(restoreDismissedRecommendation);

  beforeEach(() => {
    vi.clearAllMocks();
    listMock.mockResolvedValue([]);
    dismissMock.mockResolvedValue(undefined);
    restoreMock.mockResolvedValue(undefined);
  });

  it("loads dismissed items on mount and supports dismiss and restore", async () => {
    listMock
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([sampleDismissed])
      .mockResolvedValueOnce([]);

    const { result } = renderHook(() => useDismissedRecommendations());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.dismissed).toEqual([]);
    expect(result.current.error).toBe(false);

    await act(async () => {
      await result.current.dismiss(154587, "Sousou no Frieren", "Frieren: Beyond Journey's End");
    });

    expect(dismissMock).toHaveBeenCalledWith(
      {
        animeId: 154587,
        titleRomaji: "Sousou no Frieren",
        titleEnglish: "Frieren: Beyond Journey's End",
      },
      expect.any(Number),
    );
    expect(result.current.dismissed).toEqual([sampleDismissed]);

    await act(async () => {
      await result.current.restore(154587);
    });

    expect(restoreMock).toHaveBeenCalledWith(154587);
    expect(result.current.dismissed).toEqual([]);
  });

  it("reports load errors and recovers on retry", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    listMock.mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce([sampleDismissed]);

    const { result } = renderHook(() => useDismissedRecommendations());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBe(true);
    });

    await act(async () => {
      await result.current.retry();
    });

    expect(result.current.error).toBe(false);
    expect(result.current.dismissed).toEqual([sampleDismissed]);
    errorSpy.mockRestore();
  });
});
