import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  ANILIST_ENDPOINT,
  AniListError,
  createAniListClient,
  createTokenBucketLimiter,
  htmlToPlainText,
  type AniListClientOptions,
  type RateLimiter,
} from "@/services/anilist";

const noopLimiter: RateLimiter = { take: () => Promise.resolve() };

function parseRequestBody(init: RequestInit | undefined): unknown {
  const body = init?.body;
  if (typeof body !== "string") {
    throw new Error("Expected a JSON string request body");
  }
  const parsed: unknown = JSON.parse(body);
  return parsed;
}

function jsonResponse(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
}

function rawMedia(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 21,
    title: { romaji: "ONE PIECE", english: "One Piece", native: "ワンピース" },
    coverImage: {
      extraLarge: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/21-xl.jpg",
      large: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/21.jpg",
      color: "#e4a15c",
    },
    bannerImage: "https://s4.anilist.co/file/anilistcdn/media/anime/banner/21.jpg",
    description:
      '<p>Luffy &amp; friends sail.<br>Based on the <i>manga</i> by Eiichiro Oda &#039;97 &quot;ONE PIECE&quot;.</p><script>alert("xss")</script>',
    status: "RELEASING",
    format: "TV",
    seasonYear: 1999,
    episodes: null,
    duration: 24,
    averageScore: 88,
    genres: ["Action", "Adventure", "Action"],
    siteUrl: "https://anilist.co/anime/21",
    nextAiringEpisode: { episode: 1182, airingAt: 1_900_000_000 },
    streamingEpisodes: [
      { title: "Episode 12", url: "http://www.crunchyroll.com/watch/old-http", site: "Crunchyroll" },
      { title: "Episode 12", url: "https://www.crunchyroll.com/watch/https-ok", site: "Crunchyroll" },
      { title: "Episode 12", url: "javascript:alert(1)", site: "Evil" },
      { title: null, url: null, site: null },
    ],
    externalLinks: [],
    ...overrides,
  };
}

function searchPayload(media: unknown[], hasNextPage = false): unknown {
  return { data: { Page: { pageInfo: { hasNextPage }, media } } };
}

function makeClient(fetchFn: typeof fetch, extra: Partial<AniListClientOptions> = {}) {
  const sleep = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
  const limiter = { take: vi.fn<() => Promise<void>>().mockResolvedValue(undefined) };
  const client = createAniListClient({ fetchFn, sleep, limiter, now: () => 1_000_000, ...extra });
  return { client, sleep, limiter };
}

function makeFetch() {
  return vi.fn<typeof fetch>();
}

describe("htmlToPlainText", () => {
  it("strips markup, removes scripts and decodes entities", () => {
    expect(htmlToPlainText("<p>Hello <b>world</b><br>line &amp; &quot;quote&quot; &#039;x&#x27;</p>")).toBe(
      'Hello world\nline & "quote" \'x\'',
    );
    expect(htmlToPlainText('<p>Safe</p><script>alert("xss")</script><style>body{}</style>')).toBe("Safe");
    expect(htmlToPlainText("")).toBe("");
    expect(htmlToPlainText("plain text")).toBe("plain text");
  });

  it("does not throw on out-of-range numeric entities", () => {
    expect(htmlToPlainText("a &#999999999; b &#x110000; c")).toBe("a  b  c");
  });
});

describe("AniList client: search", () => {
  it("maps validated media to the domain model and drops unsafe streaming links", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        searchPayload([
          rawMedia({
            externalLinks: [
              {
                url: "https://www.crunchyroll.com/series/one-piece",
                site: "Crunchyroll",
                type: "STREAMING",
                language: "English",
                isDisabled: false,
              },
              {
                url: "https://www.netflix.com/title/80107103",
                site: "Netflix",
                type: "STREAMING",
                language: null,
                isDisabled: false,
              },
              {
                url: "https://www.hulu.com/series/one-piece",
                site: "Hulu",
                type: "STREAMING",
                language: "English",
                isDisabled: true,
              },
              {
                url: "https://www.example.com/info",
                site: "Example",
                type: "INFO",
                language: null,
                isDisabled: false,
              },
              {
                url: "http://www.example.com/series",
                site: "Unsafe",
                type: "STREAMING",
                language: null,
                isDisabled: false,
              },
              { url: "https://www.example.com/broken", type: "STREAMING", isDisabled: false },
            ],
          }),
        ], true),
      ),
    );
    const { client } = makeClient(fetchMock);

    const result = await client.search("  one piece  ");

    expect(result.hasNextPage).toBe(true);
    expect(result.results).toHaveLength(1);
    const anime = result.results[0];
    expect(anime).toMatchObject({
      id: 21,
      titleRomaji: "ONE PIECE",
      titleEnglish: "One Piece",
      titleNative: "ワンピース",
      coverUrl: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/21-xl.jpg",
      status: "RELEASING",
      format: "TV",
      totalEpisodes: null,
      nextEpisodeNumber: 1182,
      nextEpisodeAiringAt: 1_900_000_000,
      genres: ["Action", "Adventure"],
      siteUrl: "https://anilist.co/anime/21",
    });
    expect(anime?.synopsis).toBe('Luffy & friends sail.\nBased on the manga by Eiichiro Oda \'97 "ONE PIECE".');
    expect(anime?.streamingEpisodes).toEqual([
      { title: "Episode 12", url: "https://www.crunchyroll.com/watch/https-ok", site: "Crunchyroll" },
    ]);
    expect(anime?.platformLinks).toEqual([
      {
        site: "Crunchyroll",
        url: "https://www.crunchyroll.com/series/one-piece",
        language: "English",
      },
      {
        site: "Netflix",
        url: "https://www.netflix.com/title/80107103",
        language: null,
      },
    ]);

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(ANILIST_ENDPOINT);
    expect(init?.method).toBe("POST");
    expect(z.object({ query: z.string() }).parse(parseRequestBody(init)).query).toContain(
      "externalLinks { url site type language isDisabled }",
    );
    const body = z
      .object({ query: z.string(), variables: z.object({ search: z.string(), page: z.number(), perPage: z.number() }) })
      .parse(parseRequestBody(init));
    expect(body.variables).toEqual({ search: "one piece", page: 1, perPage: 20 });
  });

  it("maps unknown formats to null and accepts a missing cover", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        searchPayload([
          rawMedia({
            format: "FUTURE_FORMAT",
            coverImage: null,
            bannerImage: "http://insecure.example/banner.jpg",
            streamingEpisodes: null,
            nextAiringEpisode: null,
          }),
        ]),
      ),
    );
    const { client } = makeClient(fetchMock);

    const result = await client.search("anything");
    expect(result.results[0]?.format).toBeNull();
    expect(result.results[0]?.coverUrl).toBeNull();
    expect(result.results[0]?.bannerUrl).toBeNull();
    expect(result.results[0]?.nextEpisodeNumber).toBeNull();
    expect(result.results[0]?.streamingEpisodes).toEqual([]);
  });

  it("skips and logs invalid media while preserving valid search results", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        searchPayload([
          rawMedia({ id: 21 }),
          rawMedia({ id: 22, status: "UNKNOWN" }),
          rawMedia({ id: 23 }),
        ], true),
      ),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { client } = makeClient(fetchMock);

    const result = await client.search("one piece");

    expect(result.results.map((anime) => anime.id)).toEqual([21, 23]);
    expect(result.hasNextPage).toBe(true);
    expect(warn).toHaveBeenCalledWith(
      "Skipping invalid AniList media item",
      expect.objectContaining({ index: 1 }),
    );
    warn.mockRestore();
  });

  it.each([
    ["empty object", {}],
    ["null data", { data: null }],
    ["missing page info", { data: { Page: { media: [] } } }],
    ["oversized page", searchPayload(Array.from({ length: 21 }, (_value, index) => rawMedia({ id: index + 1 })))],
  ])("fails safely on invalid response: %s", async (_label, payload) => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(jsonResponse(payload));
    const { client, sleep } = makeClient(fetchMock);

    await expect(client.search("one piece")).rejects.toMatchObject({ kind: "invalid-response" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("surfaces GraphQL errors without retrying", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: null, errors: [{ message: "Validation error", status: 400 }] }));
    const { client } = makeClient(fetchMock);

    const request = client.search("one piece");
    await expect(request).rejects.toBeInstanceOf(AniListError);
    await expect(request).rejects.toMatchObject({ kind: "graphql" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails safely on invalid JSON", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(new Response("not-json", { status: 200 }));
    const { client } = makeClient(fetchMock);

    await expect(client.search("one piece")).rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("rejects invalid input without calling the network", async () => {
    const fetchMock = makeFetch();
    const { client } = makeClient(fetchMock);

    await expect(client.search("   ")).rejects.toMatchObject({ kind: "invalid-input" });
    await expect(client.search("x".repeat(101))).rejects.toMatchObject({ kind: "invalid-input" });
    await expect(client.search("one piece", 0)).rejects.toMatchObject({ kind: "invalid-input" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AniList client: retries and rate limits", () => {
  it("honours Retry-After on 429 and then succeeds", async () => {
    const fetchMock = makeFetch();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "2" } }))
      .mockResolvedValueOnce(jsonResponse(searchPayload([rawMedia()])));
    const { client, sleep, limiter } = makeClient(fetchMock);

    const result = await client.search("one piece");

    expect(result.results).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(limiter.take).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("caps Retry-After at 60 seconds and gives up after three attempts", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(null, { status: 429, headers: { "Retry-After": "3600" } })),
    );
    const { client, sleep } = makeClient(fetchMock);

    await expect(client.search("one piece")).rejects.toMatchObject({ kind: "rate-limit" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[60_000], [60_000]]);
  });

  it("parses HTTP-date Retry-After headers", async () => {
    const fetchMock = makeFetch();
    fetchMock
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "Retry-After": new Date(1_000_000 + 5_000).toUTCString() } }),
      )
      .mockResolvedValueOnce(jsonResponse(searchPayload([rawMedia()])));
    const { client, sleep } = makeClient(fetchMock);

    await client.search("one piece");
    expect(sleep).toHaveBeenCalledWith(5_000);
  });

  it("retries 5xx with exponential backoff", async () => {
    const fetchMock = makeFetch();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(jsonResponse(searchPayload([rawMedia()])));
    const { client, sleep } = makeClient(fetchMock);

    await expect(client.search("one piece")).resolves.toMatchObject({ hasNextPage: false });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[1000], [2000]]);
  });

  it("fails after three server errors", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 502 })));
    const { client, sleep } = makeClient(fetchMock);

    await expect(client.search("one piece")).rejects.toMatchObject({ kind: "http" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[1000], [2000]]);
  });

  it("does not retry other 4xx responses", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    const { client, sleep } = makeClient(fetchMock);

    await expect(client.search("one piece")).rejects.toMatchObject({ kind: "http" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries network failures and then reports them", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockRejectedValue(new TypeError("connection reset"));
    const { client, sleep } = makeClient(fetchMock);

    await expect(client.search("one piece")).rejects.toMatchObject({ kind: "network" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[1000], [2000]]);
  });

  it("aborts a request after the timeout and reports a timeout error", async () => {
    const fetchMock = vi.fn<typeof fetch>((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });
    const sleep = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
    const client = createAniListClient({ fetchFn: fetchMock, sleep, limiter: noopLimiter, timeoutMs: 5, maxAttempts: 1 });

    await expect(client.search("one piece")).rejects.toMatchObject({ kind: "timeout" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("aborts while reading a response body after headers arrive", async () => {
    vi.useFakeTimers();
    try {
      let requestSignal = null as AbortSignal | null;
      let beginReadingBody: () => void = () => undefined; 
      const bodyReading = new Promise<void>((resolve) => {
        beginReadingBody = resolve;
      });

      const fetchMock = vi.fn<typeof fetch>((_url, init) => {
        requestSignal = init?.signal ?? null;
        const response = new Response();
        vi.spyOn(response, "json").mockImplementation(
          () =>
            new Promise<unknown>((_resolve, reject) => {
              beginReadingBody();
              requestSignal?.addEventListener(
                "abort",
                () => {
                  reject(new DOMException("Aborted", "AbortError"));
                },
                { once: true },
              );
            }),
        );
        return Promise.resolve(response);
      });
      const client = createAniListClient({
        fetchFn: fetchMock,
        limiter: noopLimiter,
        timeoutMs: 5,
        maxAttempts: 1,
      });

      const request = client.search("one piece");
      const rejection = expect(request).rejects.toMatchObject({ kind: "timeout" });
      await bodyReading;
      await vi.advanceTimersByTimeAsync(5);

      expect(requestSignal?.aborted).toBe(true);
      await rejection;
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("AniList client: batching", () => {
  it("deduplicates ids, drops invalid ids and batches 50 per request", async () => {
    const fetchMock = makeFetch();
    const requestedBatches: number[][] = [];
    fetchMock.mockImplementation((_url, init) => {
      const body = z
        .object({ variables: z.object({ ids: z.array(z.number()) }) })
        .parse(parseRequestBody(init));
      requestedBatches.push(body.variables.ids);
      return Promise.resolve(jsonResponse({ data: { Page: { media: body.variables.ids.map((id) => rawMedia({ id })) } } }));
    });
    const { client } = makeClient(fetchMock);

    const ids = [1, 2, ...Array.from({ length: 118 }, (_value, index) => index + 3), 1, 0, -5, 1.5];
    const media = await client.fetchByIds(ids);

    expect(requestedBatches.map((batch) => batch.length)).toEqual([50, 50, 20]);
    expect(requestedBatches[0]?.[0]).toBe(1);
    expect(requestedBatches[2]?.[19]).toBe(120);
    expect(media).toHaveLength(120);
    expect(media[119]?.id).toBe(120);
  });

  it("returns an empty list without a request when no valid ids are given", async () => {
    const fetchMock = makeFetch();
    const { client } = makeClient(fetchMock);

    await expect(client.fetchByIds([])).resolves.toEqual([]);
    await expect(client.fetchByIds([0, -1, 2.5])).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches relation edges in batches and preserves relation types and node types", async () => {
    const fetchMock = makeFetch();
    const requestedIds: number[][] = [];
    fetchMock.mockImplementation((_url, init) => {
      const body = z
        .object({ variables: z.object({ ids: z.array(z.number()) }) })
        .parse(parseRequestBody(init));
      requestedIds.push(body.variables.ids);
      return Promise.resolve(
        jsonResponse({
          data: {
            Page: {
              media: body.variables.ids.map((id) => ({
                id,
                relations: {
                  edges: [
                    { relationType: "SEQUEL", node: { id: id + 1, type: "ANIME" } },
                    { relationType: "ADAPTATION", node: { id: id + 2, type: "MANGA" } },
                  ],
                },
              })),
            },
          },
        }),
      );
    });
    const { client } = makeClient(fetchMock);

    const results = await client.fetchRelationsByIds([1, 2, 1, 0]);

    expect(requestedIds).toEqual([[1, 2]]);
    expect(results).toEqual([
      {
        animeId: 1,
        relations: [
          { relationType: "SEQUEL", nodeId: 2, nodeType: "ANIME" },
          { relationType: "ADAPTATION", nodeId: 3, nodeType: "MANGA" },
        ],
      },
      {
        animeId: 2,
        relations: [
          { relationType: "SEQUEL", nodeId: 3, nodeType: "ANIME" },
          { relationType: "ADAPTATION", nodeId: 4, nodeType: "MANGA" },
        ],
      },
    ]);
  });

  it("skips and logs media without a title while preserving other results", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: {
          Page: {
            media: [
              rawMedia({ id: 21 }),
              rawMedia({ id: 22, title: { romaji: "  ", english: null, native: null } }),
              rawMedia({ id: 23 }),
            ],
          },
        },
      }),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { client } = makeClient(fetchMock);

    const result = await client.fetchByIds([21, 22, 23]);

    expect(result.map((anime) => anime.id)).toEqual([21, 23]);
    expect(warn).toHaveBeenCalledWith("Skipping AniList media item without a title", { id: 22 });
    warn.mockRestore();
  });

  it("skips and logs schema-invalid media while preserving other batch results", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: {
          Page: {
            media: [rawMedia({ id: 21 }), rawMedia({ id: 22, status: "BOGUS" }), rawMedia({ id: 23 })],
          },
        },
      }),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { client } = makeClient(fetchMock);

    const result = await client.fetchByIds([21, 22, 23]);

    expect(result.map((anime) => anime.id)).toEqual([21, 23]);
    expect(warn).toHaveBeenCalledWith(
      "Skipping invalid AniList media item",
      expect.objectContaining({ index: 1 }),
    );
    warn.mockRestore();
  });
});

describe("token bucket limiter", () => {
  it("allows the burst immediately and then spaces requests by the refill rate", async () => {
    let now = 0;
    const sleep = vi.fn<(ms: number) => Promise<void>>().mockImplementation((ms) => {
      now += ms;
      return Promise.resolve();
    });
    const limiter = createTokenBucketLimiter({ capacity: 2, refillPerMs: 1 / 1000, now: () => now, sleep });

    await limiter.take();
    await limiter.take();
    expect(sleep).not.toHaveBeenCalled();

    await limiter.take();
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it("defaults to AniList's conservative 30 requests per minute", async () => {
    let now = 0;
    const sleep = vi.fn<(ms: number) => Promise<void>>().mockImplementation((ms) => {
      now += ms;
      return Promise.resolve();
    });
    const limiter = createTokenBucketLimiter({ now: () => now, sleep });

    for (let index = 0; index < 6; index += 1) {
      await limiter.take();
    }

    expect(sleep).toHaveBeenCalledWith(2000);
  });
});

describe("AniList client: recommendations", () => {
  function recommendationPayload(media: unknown[]): unknown {
    return { data: { Page: { media } } };
  }

  function rawSource(id: number, nodes: unknown[]): Record<string, unknown> {
    return {
      id,
      recommendations: { nodes },
    };
  }

  it("deduplicates ids, drops invalid ids and batches 10 sources per request", async () => {
    const fetchMock = makeFetch();
    const requestedBatches: number[][] = [];
    fetchMock.mockImplementation((_url, init) => {
      const body = z
        .object({ variables: z.object({ ids: z.array(z.number()) }) })
        .parse(parseRequestBody(init));
      requestedBatches.push(body.variables.ids);
      return Promise.resolve(
        jsonResponse(
          recommendationPayload(
            body.variables.ids.map((id) =>
              rawSource(id, [
                {
                  rating: 12,
                  mediaRecommendation: {
                    ...rawMedia({ id: id + 1000 }),
                    isAdult: false,
                    type: "ANIME",
                    relations: { edges: [] },
                  },
                },
              ]),
            ),
          ),
        ),
      );
    });
    const { client } = makeClient(fetchMock);

    const ids = [...Array.from({ length: 23 }, (_value, index) => index + 1), 1, 0, -2, 1.5];
    const results = await client.fetchRecommendations(ids);

    expect(requestedBatches.map((batch) => batch.length)).toEqual([10, 10, 3]);
    expect(results).toHaveLength(23);
    expect(results[0]?.recommendations[0]?.candidate.anime.id).toBe(1001);
  });

  it("skips invalid recommendation edges, non-anime entries, null ratings, and malformed relation edges", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        recommendationPayload([
          rawSource(1, [
            {
              rating: 25,
              mediaRecommendation: {
                ...rawMedia({ id: 200 }),
                isAdult: false,
                type: "ANIME",
                relations: {
                  edges: [
                    { relationType: "SEQUEL", node: { id: 201, type: "ANIME" } },
                    { relationType: null, node: { id: 202, type: "ANIME" } },
                  ],
                },
              },
            },
            {
              rating: null,
              mediaRecommendation: {
                ...rawMedia({ id: 203 }),
                isAdult: false,
                type: "ANIME",
              },
            },
            {
              rating: 10,
              mediaRecommendation: {
                ...rawMedia({ id: 204 }),
                isAdult: false,
                type: "MANGA",
              },
            },
            {
              rating: 15,
              mediaRecommendation: {
                ...rawMedia({ id: 205, status: "BOGUS" }),
                isAdult: false,
                type: "ANIME",
              },
            },
            {
              rating: 8,
              mediaRecommendation: {
                ...rawMedia({ id: 206, title: { romaji: "  ", english: null, native: null } }),
                isAdult: false,
                type: "ANIME",
              },
            },
            {
              rating: 9,
              mediaRecommendation: {
                ...rawMedia({ id: 207 }),
                isAdult: true,
                type: "ANIME",
              },
            },
          ]),
        ]),
      ),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { client } = makeClient(fetchMock);

    const results = await client.fetchRecommendations([1]);

    expect(results).toHaveLength(1);
    expect(results[0]?.recommendations.map((edge) => edge.candidate.anime.id)).toEqual([200, 207]);
    expect(results[0]?.recommendations[0]?.candidate.relations).toEqual([
      { relationType: "SEQUEL", nodeId: 201, nodeType: "ANIME" },
    ]);
    expect(results[0]?.recommendations[1]?.candidate.isAdult).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("retries 429 with Retry-After and surfaces rate-limit errors", async () => {
    const fetchMock = makeFetch();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "3" } }))
      .mockResolvedValueOnce(jsonResponse(recommendationPayload([rawSource(1, [])])));
    const { client, sleep, limiter } = makeClient(fetchMock);

    await expect(client.fetchRecommendations([1])).resolves.toEqual([
      { sourceId: 1, recommendations: [] },
    ]);
    expect(limiter.take).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(3000);
  });
});

describe("AniList client: fetchSeason", () => {
  function seasonPayload(media: unknown[], hasNextPage = false, currentPage = 1): unknown {
    return {
      data: {
        Page: {
          pageInfo: { hasNextPage, currentPage, lastPage: 3, total: 60 },
          media,
        },
      },
    };
  }

  it("queries the season with isAdult: false and maps validated items", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse(seasonPayload([{ ...rawMedia({ id: 300 }), isAdult: false }], true, 1)),
    );
    const { client } = makeClient(fetchMock);

    const result = await client.fetchSeason(
      {
        season: "WINTER",
        year: 2027,
        sort: "SCORE_DESC",
        genre: "Action",
        format: "TV",
      },
      1,
    );

    expect(result.hasNextPage).toBe(true);
    expect(result.page).toBe(1);
    expect(result.results.map((anime) => anime.id)).toEqual([300]);

    const [, init] = fetchMock.mock.calls[0] ?? [];
    const body = z
      .object({
        query: z.string(),
        variables: z.object({
          season: z.string(),
          seasonYear: z.number(),
          page: z.number(),
          perPage: z.number(),
          sort: z.array(z.string()),
          genre: z.string(),
          format: z.string(),
        }),
      })
      .parse(parseRequestBody(init));
    expect(body.query).toContain("isAdult: false");
    expect(body.variables).toEqual({
      season: "WINTER",
      seasonYear: 2027,
      page: 1,
      perPage: 24,
      sort: ["SCORE_DESC", "POPULARITY_DESC"],
      genre: "Action",
      format: "TV",
    });
  });

  it("omits optional genre/format variables when null and drops adult or invalid items", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        seasonPayload([
          { ...rawMedia({ id: 301 }), isAdult: false },
          { ...rawMedia({ id: 302 }), isAdult: true },
          { ...rawMedia({ id: 303, status: "BOGUS" }), isAdult: false },
          { ...rawMedia({ id: 304, title: { romaji: "   ", english: null, native: null } }), isAdult: false },
        ]),
      ),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { client } = makeClient(fetchMock);

    const result = await client.fetchSeason(
      { season: "FALL", year: 2026, sort: "POPULARITY_DESC", genre: null, format: null },
      2,
    );

    expect(result.results.map((anime) => anime.id)).toEqual([301]);
    expect(result.page).toBe(1);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    const body = z
      .object({ variables: z.record(z.string(), z.unknown()) })
      .parse(parseRequestBody(init));
    expect(body.variables).not.toHaveProperty("genre");
    expect(body.variables).not.toHaveProperty("format");
    expect(body.variables.sort).toEqual(["POPULARITY_DESC"]);
    expect(body.variables.page).toBe(2);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("rejects invalid season query inputs without making a network request", async () => {
    const fetchMock = makeFetch();
    const { client } = makeClient(fetchMock);

    await expect(
      client.fetchSeason(
        { season: "FALL", year: 1800, sort: "POPULARITY_DESC", genre: null, format: null },
        1,
      ),
    ).rejects.toMatchObject({ kind: "invalid-input" });
    await expect(
      client.fetchSeason(
        { season: "FALL", year: 2026, sort: "POPULARITY_DESC", genre: null, format: null },
        0,
      ),
    ).rejects.toMatchObject({ kind: "invalid-input" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AniList client: search cancellation and adult filtering", () => {
  it("drops adult items from search results defensively", async () => {
    const fetchMock = makeFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        searchPayload([
          { ...rawMedia({ id: 501 }), isAdult: false },
          { ...rawMedia({ id: 502 }), isAdult: true },
        ]),
      ),
    );
    const { client } = makeClient(fetchMock);

    const result = await client.search("test", 1);
    expect(result.results.map((anime) => anime.id)).toEqual([501]);

    const [, init] = fetchMock.mock.calls[0] ?? [];
    const body = z.object({ query: z.string() }).parse(parseRequestBody(init));
    expect(body.query).toContain("isAdult: false");
  });

  it("aborts an in-flight search request without retrying", async () => {
    const controller = new AbortController();
    const fetchMock = makeFetch();
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => {
              reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true },
          );
        }),
    );

    const { client, sleep } = makeClient(fetchMock);
    const pending = client.search("naruto", 1, { signal: controller.signal });
    await Promise.resolve();
    controller.abort();

    await expect(pending).rejects.toMatchObject({ kind: "aborted" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("rejects immediately when given an already-aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = makeFetch();
    const { client } = makeClient(fetchMock);

    await expect(client.search("naruto", 1, { signal: controller.signal })).rejects.toMatchObject({
      kind: "aborted",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AniList client: fetchAiringSchedules", () => {
  it("uses exclusive-adjusted Unix seconds, validates items individually, deduplicates, and paginates", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetchMock = makeFetch();
    const startSec = 1_798_426_800; // 2026-12-28T03:00:00Z
    const endSec = startSec + 7 * 86_400;

    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            Page: {
              pageInfo: { hasNextPage: true },
              airingSchedules: [
                { mediaId: 10, episode: 2, airingAt: startSec + 100 },
                { mediaId: -5, episode: 1, airingAt: startSec + 100 },
                { mediaId: 10, episode: 1, airingAt: startSec },
                { mediaId: 10, episode: 99, airingAt: endSec }, // out of half-open range
              ],
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            Page: {
              pageInfo: { hasNextPage: false },
              airingSchedules: [
                { mediaId: 10, episode: 2, airingAt: startSec + 100 }, // duplicate
                { mediaId: 20, episode: 5, airingAt: endSec - 1 },
              ],
            },
          },
        }),
      );

    const { client, limiter } = makeClient(fetchMock);
    const result = await client.fetchAiringSchedules([10, 20, 10], startSec, endSec);

    expect(result).toEqual({
      schedules: [
        { animeId: 10, episodeNumber: 1, airingAt: startSec },
        { animeId: 10, episodeNumber: 2, airingAt: startSec + 100 },
        { animeId: 20, episodeNumber: 5, airingAt: endSec - 1 },
      ],
      hasNextPage: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(limiter.take).toHaveBeenCalledTimes(2);

    const [, firstInit] = fetchMock.mock.calls[0] ?? [];
    const firstBody = z
      .object({
        query: z.string(),
        variables: z.object({
          mediaIds: z.array(z.number()),
          start: z.number(),
          end: z.number(),
          page: z.number(),
          perPage: z.number(),
        }),
      })
      .parse(parseRequestBody(firstInit));

    expect(firstBody.variables).toEqual({
      mediaIds: [10, 20],
      start: startSec - 1,
      end: endSec,
      page: 1,
      perPage: 50,
    });
    expect(firstBody.query).toContain("airingSchedules");
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("chunks media IDs into batches of 50", async () => {
    const fetchMock = makeFetch();
    const startSec = 1_798_426_800;
    const endSec = startSec + 7 * 86_400;
    const ids = Array.from({ length: 55 }, (_v, i) => i + 1);

    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          data: { Page: { pageInfo: { hasNextPage: false }, airingSchedules: [] } },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: { Page: { pageInfo: { hasNextPage: false }, airingSchedules: [] } },
        }),
      );

    const { client } = makeClient(fetchMock);
    const result = await client.fetchAiringSchedules(ids, startSec, endSec);

    expect(result).toEqual({ schedules: [], hasNextPage: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns empty without calling fetch when mediaIds is empty and rejects invalid ranges", async () => {
    const fetchMock = makeFetch();
    const { client } = makeClient(fetchMock);

    await expect(client.fetchAiringSchedules([], 100, 200)).resolves.toEqual({
      schedules: [],
      hasNextPage: false,
    });
    await expect(client.fetchAiringSchedules([1], 200, 100)).rejects.toMatchObject({
      kind: "invalid-input",
    });
    await expect(client.fetchAiringSchedules([1], 100.5, 200)).rejects.toMatchObject({
      kind: "invalid-input",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
