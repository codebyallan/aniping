import { describe, expect, it } from "vitest";

import { latestAiredEpisode } from "@/services/episodes";

describe("latestAiredEpisode", () => {
  it("returns the episode before a scheduled next episode", () => {
    expect(latestAiredEpisode({ status: "RELEASING", totalEpisodes: null, nextEpisodeNumber: 1182 })).toBe(1181);
    expect(latestAiredEpisode({ status: "RELEASING", totalEpisodes: 12, nextEpisodeNumber: 1 })).toBe(0);
  });

  it("uses the total episode count for finished and cancelled series", () => {
    expect(latestAiredEpisode({ status: "FINISHED", totalEpisodes: 26, nextEpisodeNumber: null })).toBe(26);
    expect(latestAiredEpisode({ status: "CANCELLED", totalEpisodes: 12, nextEpisodeNumber: null })).toBe(12);
  });

  it("returns null when the latest aired episode cannot be known", () => {
    expect(latestAiredEpisode({ status: "RELEASING", totalEpisodes: null, nextEpisodeNumber: null })).toBeNull();
    expect(latestAiredEpisode({ status: "HIATUS", totalEpisodes: 100, nextEpisodeNumber: null })).toBeNull();
    expect(latestAiredEpisode({ status: "NOT_YET_RELEASED", totalEpisodes: 12, nextEpisodeNumber: null })).toBeNull();
    expect(latestAiredEpisode({ status: "FINISHED", totalEpisodes: null, nextEpisodeNumber: null })).toBeNull();
  });
});
