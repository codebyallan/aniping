import { z } from "zod";

import {
  animeSeasonSchema,
  seasonFormatSchema,
  seasonGenreSchema,
  seasonYearSchema,
  type SeasonQueryParams,
} from "@/lib/season";
import { httpsUrlSchema } from "@/services/url";
import {
  animeFormatSchema,
  animeStatusSchema,
  streamingPlatformLinkSchema,
  streamingEpisodeSchema,
  type AnimeMetadata,
} from "@/types/domain";
import type {
  RecommendationCandidate,
  RecommendationSourceResult,
} from "@/types/recommendations";

import type { ScheduleEntry } from "@/types/schedule";

export const ANILIST_ENDPOINT = "https://graphql.anilist.co";

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 3;
export const BATCH_SIZE = 50;
export const RECOMMENDATION_SOURCE_BATCH_SIZE = 10;
export const RECOMMENDATIONS_PER_SOURCE = 10;
const SEARCH_PER_PAGE = 20;
export const SEASON_PER_PAGE = 24;
export const SCHEDULE_PER_PAGE = 50;
export const MAX_SCHEDULE_PAGES = 20;

// AniList is currently rate limited to 30 requests/minute (degraded state).
const RATE_LIMIT_CAPACITY = 5;
const RATE_LIMIT_REFILL_PER_MS = 30 / 60_000;

const MAX_RETRY_AFTER_SECONDS = 60;

export type AniListErrorKind =
  | "invalid-input"
  | "aborted"
  | "network"
  | "timeout"
  | "rate-limit"
  | "http"
  | "graphql"
  | "invalid-response";

export class AniListError extends Error {
  readonly kind: AniListErrorKind;

  constructor(kind: AniListErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "AniListError";
    this.kind = kind;
  }
}

export interface RateLimiter {
  take: () => Promise<void>;
}

export interface TokenBucketOptions {
  capacity?: number;
  refillPerMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Token bucket that spaces requests to stay under AniList's rate limit. */
export function createTokenBucketLimiter(options: TokenBucketOptions = {}): RateLimiter {
  const capacity = options.capacity ?? RATE_LIMIT_CAPACITY;
  const refillPerMs = options.refillPerMs ?? RATE_LIMIT_REFILL_PER_MS;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? defaultSleep;

  let tokens = capacity;
  let lastRefill = now();

  function refill(): void {
    const current = now();
    const elapsed = Math.max(0, current - lastRefill);
    lastRefill = current;
    tokens = Math.min(capacity, tokens + elapsed * refillPerMs);
  }

  return {
    async take(): Promise<void> {
      for (; ;) {
        refill();
        if (tokens >= 1) {
          tokens -= 1;
          return;
        }
        const waitMs = Math.max(1, Math.ceil((1 - tokens) / refillPerMs));
        await sleep(waitMs);
      }
    },
  };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function sleepWithSignal(
  ms: number,
  sleep: (ms: number) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  if (!signal) {
    return sleep(ms);
  }
  if (signal.aborted) {
    return Promise.reject(new AniListError("aborted", "AniList request aborted"));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      reject(new AniListError("aborted", "AniList request aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    sleep(ms).then(
      () => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new AniListError("aborted", "AniList request aborted");
  }
}

// ---------------------------------------------------------------------------
// GraphQL documents (static strings, no user input is interpolated).
// ---------------------------------------------------------------------------

const MEDIA_FIELDS = `
  fragment MediaFields on Media {
    id
    title { romaji english native }
    coverImage { extraLarge large color }
    bannerImage
    description
    status
    format
    seasonYear
    episodes
    duration
    averageScore
    genres
    siteUrl
    nextAiringEpisode { episode airingAt }
    streamingEpisodes { title url site }
    externalLinks { url site type language isDisabled }
  }
`;

const SEARCH_QUERY = `
  query SearchAnime($search: String!, $page: Int!, $perPage: Int!) {
    Page(page: $page, perPage: $perPage) {
      pageInfo { hasNextPage }
      media(search: $search, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
        ...MediaFields
        isAdult
      }
    }
  }
  ${MEDIA_FIELDS}
`;

const SEASON_QUERY = `
  query SeasonAnime(
    $season: MediaSeason!
    $seasonYear: Int!
    $page: Int!
    $perPage: Int!
    $sort: [MediaSort]
    $genre: String
    $format: MediaFormat
  ) {
    Page(page: $page, perPage: $perPage) {
      pageInfo { hasNextPage currentPage lastPage total }
      media(
        season: $season
        seasonYear: $seasonYear
        type: ANIME
        isAdult: false
        genre: $genre
        format: $format
        sort: $sort
      ) {
        ...MediaFields
        isAdult
      }
    }
  }
  ${MEDIA_FIELDS}
`;

const BATCH_QUERY = `
  query AnimeByIds($ids: [Int]) {
    Page(page: 1, perPage: 50) {
      media(id_in: $ids, type: ANIME) {
        ...MediaFields
      }
    }
  }
  ${MEDIA_FIELDS}
`;

const RELATIONS_QUERY = `
  query AnimeRelationsByIds($ids: [Int]) {
    Page(page: 1, perPage: 50) {
      media(id_in: $ids, type: ANIME) {
        id
        relations { edges { relationType node { id type } } }
      }
    }
  }
`;

const RECOMMENDATIONS_QUERY = `
  query RecommendationsBySources($ids: [Int]) {
    Page(page: 1, perPage: ${String(RECOMMENDATION_SOURCE_BATCH_SIZE)}) {
      media(id_in: $ids, type: ANIME) {
        id
        recommendations(sort: RATING_DESC, perPage: ${String(RECOMMENDATIONS_PER_SOURCE)}) {
          nodes {
            rating
            mediaRecommendation {
              ...MediaFields
              isAdult
              type
              relations { edges { relationType node { id type } } }
            }
          }
        }
      }
    }
  }
  ${MEDIA_FIELDS}
`;

const AIRING_SCHEDULE_QUERY = `
  query WeekAiringSchedules($mediaIds: [Int], $start: Int!, $end: Int!, $page: Int!, $perPage: Int!) {
    Page(page: $page, perPage: $perPage) {
      pageInfo { hasNextPage }
      airingSchedules(
        mediaId_in: $mediaIds
        airingAt_greater: $start
        airingAt_lesser: $end
        sort: TIME
      ) {
        mediaId
        episode
        airingAt
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Response validation. Everything returned by AniList is untrusted input.
// ---------------------------------------------------------------------------

const rawTitleSchema = z.object({
  romaji: z.string().max(300).nullable().optional(),
  english: z.string().max(300).nullable().optional(),
  native: z.string().max(300).nullable().optional(),
});

const rawCoverSchema = z
  .object({
    extraLarge: z.string().max(2048).nullable().optional(),
    large: z.string().max(2048).nullable().optional(),
    color: z.string().max(16).nullable().optional(),
  })
  .nullable()
  .optional();

const rawAiringSchema = z.object({
  episode: z.number().int().positive(),
  airingAt: z.number().int().nonnegative(),
});

const rawStreamingEpisodeSchema = z.object({
  title: z.string().max(1000).nullable().optional(),
  url: z.string().max(2048).nullable().optional(),
  site: z.string().max(120).nullable().optional(),
});

const rawExternalLinkSchema = z.object({
  url: z.string().max(2048),
  site: z.string().max(120),
  type: z.enum(["INFO", "STREAMING", "SOCIAL"]),
  language: z.string().max(80).nullable(),
  isDisabled: z.boolean(),
});

/** Series page fallback must stay on AniList itself. */
const anilistSiteUrlSchema = httpsUrlSchema.refine(
  (value) => {
    try {
      return new URL(value).hostname === "anilist.co";
    } catch {
      return false;
    }
  },
  { message: "Series URL must point to anilist.co" },
);

export const rawMediaSchema = z.object({
  id: z.number().int().positive(),
  title: rawTitleSchema,
  coverImage: rawCoverSchema,
  bannerImage: z.string().max(2048).nullable().optional(),
  description: z.string().max(200_000).nullable().optional(),
  status: animeStatusSchema,
  format: z.string().max(40).nullable().optional(),
  seasonYear: z.number().int().min(1900).max(2200).nullable().optional(),
  episodes: z.number().int().min(0).max(20_000).nullable().optional(),
  duration: z.number().int().min(0).max(2000).nullable().optional(),
  averageScore: z.number().int().min(0).max(100).nullable().optional(),
  genres: z.array(z.string().max(60)).max(50).nullable().optional(),
  siteUrl: anilistSiteUrlSchema,
  nextAiringEpisode: rawAiringSchema.nullable().optional(),
  streamingEpisodes: z.array(rawStreamingEpisodeSchema).max(500).nullable().optional(),
  externalLinks: z.array(z.unknown()).max(500).nullable().optional(),
});

export type RawMedia = z.infer<typeof rawMediaSchema>;

const rawRelationEdgeSchema = z.object({
  relationType: z.string().min(1).max(40),
  node: z.object({
    id: z.number().int().positive(),
    type: z.string().min(1).max(30),
  }),
});

const rawMediaRelationsSchema = z.object({
  id: z.number().int().positive(),
  relations: z
    .object({
      edges: z.array(z.unknown()).max(200),
    })
    .nullable()
    .optional(),
});

const rawRecommendationMediaSchema = rawMediaSchema.extend({
  isAdult: z.boolean(),
  type: z.string().min(1).max(30).nullable().optional(),
  relations: z
    .object({
      edges: z.array(z.unknown()).max(200),
    })
    .nullable()
    .optional(),
});

const rawRecommendationNodeSchema = z.object({
  rating: z.number().int().min(-2_147_483_647).max(2_147_483_647).nullable().optional(),
  mediaRecommendation: z.unknown().nullable().optional(),
});

const rawRecommendationSourceSchema = z.object({
  id: z.number().int().positive(),
  recommendations: z
    .object({
      nodes: z.array(z.unknown()).max(RECOMMENDATIONS_PER_SOURCE),
    })
    .nullable()
    .optional(),
});

const searchResponseSchema = z.object({
  Page: z.object({
    pageInfo: z.object({ hasNextPage: z.boolean() }),
    media: z.array(z.unknown()).max(SEARCH_PER_PAGE),
  }),
});

const rawSeasonMediaSchema = rawMediaSchema.extend({
  isAdult: z.boolean().optional(),
});

const seasonResponseSchema = z.object({
  Page: z.object({
    pageInfo: z.object({
      hasNextPage: z.boolean(),
      currentPage: z.number().int().positive().nullable().optional(),
      lastPage: z.number().int().nonnegative().nullable().optional(),
      total: z.number().int().nonnegative().nullable().optional(),
    }),
    media: z.array(z.unknown()).max(SEASON_PER_PAGE),
  }),
});

const batchResponseSchema = z.object({
  Page: z.object({
    media: z.array(z.unknown()).max(BATCH_SIZE),
  }),
});

const relationsResponseSchema = z.object({
  Page: z.object({
    media: z.array(z.unknown()).max(BATCH_SIZE),
  }),
});

const recommendationsResponseSchema = z.object({
  Page: z.object({
    media: z.array(z.unknown()).max(RECOMMENDATION_SOURCE_BATCH_SIZE),
  }),
});

const rawAiringScheduleItemSchema = z.object({
  mediaId: z.number().int().positive(),
  episode: z.number().int().positive(),
  airingAt: z.number().int().nonnegative(),
});

const airingScheduleResponseSchema = z.object({
  Page: z.object({
    pageInfo: z.object({ hasNextPage: z.boolean() }),
    airingSchedules: z.array(z.unknown()).max(SCHEDULE_PER_PAGE),
  }),
});

const graphqlErrorSchema = z.object({
  message: z.string().max(500),
  status: z.number().int().optional(),
});

const envelopeSchema = z.object({
  data: z.unknown().optional(),
  errors: z.array(graphqlErrorSchema).max(20).optional(),
});

// ---------------------------------------------------------------------------
// Normalisation helpers
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
};

function decodeNumericEntity(digits: string, radix: 10 | 16): string {
  const code = Number.parseInt(digits, radix);
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) {
    return "";
  }
  return String.fromCodePoint(code);
}

/**
 * Converts AniList's HTML synopsis into plain text. The result is always rendered
 * as a React text node; tags are stripped here so no markup ever reaches the UI.
 */
export function htmlToPlainText(input: string): string {
  if (input.length === 0) {
    return "";
  }

  let text = input
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n\n");

  // Strip twice so a tag reassembled by the first pass cannot survive.
  for (let pass = 0; pass < 2; pass += 1) {
    text = text.replace(/<[^>]*>/g, "");
  }

  text = text
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => decodeNumericEntity(hex, 16))
    .replace(/&#(\d+);/g, (_match, dec: string) => decodeNumericEntity(dec, 10))
    .replace(/&([a-z]+);/gi, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

function sanitizeOptionalUrl(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = httpsUrlSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function sanitizeColor(value: string | null | undefined): string | null {
  if (value === null || value === undefined || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    return null;
  }
  return value;
}

function pickNonEmpty(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

function hasTitle(raw: RawMedia): boolean {
  const { romaji, english, native } = raw.title;
  return pickNonEmpty(romaji) !== null || pickNonEmpty(english) !== null || pickNonEmpty(native) !== null;
}

function parseMediaItems(items: unknown[], excludeAdult = false): AnimeMetadata[] {
  return items.flatMap((item, index) => {
    const schema = excludeAdult ? rawSeasonMediaSchema : rawMediaSchema;
    const parsed = schema.safeParse(item);
    if (!parsed.success) {
      console.warn("Skipping invalid AniList media item", { index, issues: parsed.error.issues });
      return [];
    }

    if (excludeAdult && "isAdult" in parsed.data && parsed.data.isAdult === true) {
      return [];
    }

    if (!hasTitle(parsed.data)) {
      console.warn("Skipping AniList media item without a title", { id: parsed.data.id });
      return [];
    }

    return [toAnimeMetadata(parsed.data)];
  });
}

function parseAiringScheduleItems(items: unknown[]): ScheduleEntry[] {
  return items.flatMap((item, index) => {
    const parsed = rawAiringScheduleItemSchema.safeParse(item);
    if (!parsed.success) {
      console.warn("Skipping invalid AniList airing schedule item", {
        index,
        issues: parsed.error.issues,
      });
      return [];
    }
    return [
      {
        animeId: parsed.data.mediaId,
        episodeNumber: parsed.data.episode,
        airingAt: parsed.data.airingAt,
      },
    ];
  });
}

function parseSeasonMediaItems(items: unknown[]): AnimeMetadata[] {
  return parseMediaItems(items, true);
}

function parseMediaRelations(items: unknown[]): AnimeMediaRelations[] {
  return items.flatMap((item, index) => {
    const media = rawMediaRelationsSchema.safeParse(item);
    if (!media.success) {
      console.warn("Skipping invalid AniList media relations", { index, issues: media.error.issues });
      return [];
    }

    const relations = (media.data.relations?.edges ?? []).flatMap((rawEdge, edgeIndex) => {
      const edge = rawRelationEdgeSchema.safeParse(rawEdge);
      if (!edge.success) {
        console.warn("Skipping invalid AniList media relation edge", {
          animeId: media.data.id,
          edgeIndex,
          issues: edge.error.issues,
        });
        return [];
      }
      return [{
        relationType: edge.data.relationType,
        nodeId: edge.data.node.id,
        nodeType: edge.data.node.type,
      }];
    });

    return [{ animeId: media.data.id, relations }];
  });
}

function parseRecommendationSources(items: unknown[]): RecommendationSourceResult[] {
  return items.flatMap((item, index) => {
    const source = rawRecommendationSourceSchema.safeParse(item);
    if (!source.success) {
      console.warn("Skipping invalid AniList recommendation source", {
        index,
        issues: source.error.issues,
      });
      return [];
    }

    const recommendations = (source.data.recommendations?.nodes ?? []).flatMap((node, nodeIndex) => {
      const parsedNode = rawRecommendationNodeSchema.safeParse(node);
      if (!parsedNode.success) {
        console.warn("Skipping invalid AniList recommendation edge", {
          sourceId: source.data.id,
          nodeIndex,
          issues: parsedNode.error.issues,
        });
        return [];
      }

      if (parsedNode.data.rating === null || parsedNode.data.rating === undefined) {
        return [];
      }

      const media = rawRecommendationMediaSchema.safeParse(parsedNode.data.mediaRecommendation);
      if (!media.success) {
        console.warn("Skipping invalid AniList recommended media", {
          sourceId: source.data.id,
          nodeIndex,
          issues: media.error.issues,
        });
        return [];
      }
      if (media.data.type !== undefined && media.data.type !== null && media.data.type !== "ANIME") {
        return [];
      }
      if (!hasTitle(media.data)) {
        console.warn("Skipping AniList recommended media without a title", { id: media.data.id });
        return [];
      }

      const relations = (media.data.relations?.edges ?? []).flatMap((rawEdge) => {
        const edge = rawRelationEdgeSchema.safeParse(rawEdge);
        if (!edge.success) {
          return [];
        }
        return [
          {
            relationType: edge.data.relationType,
            nodeId: edge.data.node.id,
            nodeType: edge.data.node.type,
          },
        ];
      });

      const candidate: RecommendationCandidate = {
        anime: toAnimeMetadata(media.data),
        isAdult: media.data.isAdult,
        relations,
      };
      return [{ rating: parsedNode.data.rating, candidate }];
    });

    return [{ sourceId: source.data.id, recommendations }];
  });
}

/**
 * Maps validated raw AniList media to the app's domain model.
 * Unsafe URLs are dropped, unknown formats become null and synopsis is plain text.
 */
export function toAnimeMetadata(raw: RawMedia): AnimeMetadata {
  const titleRomaji = pickNonEmpty(raw.title.romaji);
  const titleEnglish = pickNonEmpty(raw.title.english);
  const titleNative = pickNonEmpty(raw.title.native);
  const primaryTitle = titleRomaji ?? titleEnglish ?? titleNative;
  if (primaryTitle === null) {
    throw new AniListError("invalid-response", "AniList media has no title");
  }

  const formatResult = animeFormatSchema.safeParse(raw.format ?? null);
  const next = raw.nextAiringEpisode ?? null;

  const streamingEpisodes = (raw.streamingEpisodes ?? []).flatMap((episode) => {
    const parsed = streamingEpisodeSchema.safeParse({
      title: episode.title ?? "",
      url: episode.url ?? "",
      site: episode.site ?? "",
    });
    return parsed.success ? [parsed.data] : [];
  });

  const platformLinks = (raw.externalLinks ?? []).flatMap((item) => {
    const externalLink = rawExternalLinkSchema.safeParse(item);
    if (!externalLink.success || externalLink.data.type !== "STREAMING" || externalLink.data.isDisabled) {
      return [];
    }

    const parsed = streamingPlatformLinkSchema.safeParse({
      site: externalLink.data.site.trim(),
      url: externalLink.data.url,
      language: externalLink.data.language,
    });
    return parsed.success ? [parsed.data] : [];
  });

  return {
    id: raw.id,
    titleRomaji: primaryTitle,
    titleEnglish,
    titleNative,
    coverUrl:
      sanitizeOptionalUrl(raw.coverImage?.extraLarge) ?? sanitizeOptionalUrl(raw.coverImage?.large),
    coverColor: sanitizeColor(raw.coverImage?.color),
    bannerUrl: sanitizeOptionalUrl(raw.bannerImage),
    synopsis: htmlToPlainText(raw.description ?? "").slice(0, 20_000),
    status: raw.status,
    format: formatResult.success ? formatResult.data : null,
    seasonYear: raw.seasonYear ?? null,
    totalEpisodes: raw.episodes ?? null,
    durationMinutes: raw.duration ?? null,
    averageScore: raw.averageScore ?? null,
    genres: [...new Set((raw.genres ?? []).map((genre) => genre.trim()).filter((genre) => genre.length > 0))].slice(
      0,
      50,
    ),
    siteUrl: raw.siteUrl,
    nextEpisodeNumber: next?.episode ?? null,
    nextEpisodeAiringAt: next?.airingAt ?? null,
    streamingEpisodes,
    platformLinks: platformLinks.slice(0, 100),
  };
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export interface SearchResult {
  results: AnimeMetadata[];
  hasNextPage: boolean;
}

export interface SeasonResult {
  results: AnimeMetadata[];
  hasNextPage: boolean;
  page: number;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface AiringScheduleResult {
  schedules: ScheduleEntry[];
  hasNextPage: boolean;
}

export interface AnimeMediaRelation {
  relationType: string;
  nodeId: number;
  nodeType: string;
}

export interface AnimeMediaRelations {
  animeId: number;
  relations: AnimeMediaRelation[];
}

export interface AniListClient {
  search: (search: string, page?: number, options?: RequestOptions) => Promise<SearchResult>;
  fetchByIds: (ids: number[]) => Promise<AnimeMetadata[]>;
  fetchRelationsByIds: (ids: number[]) => Promise<AnimeMediaRelations[]>;
  fetchRecommendations: (sourceIds: number[]) => Promise<RecommendationSourceResult[]>;
  fetchSeason: (params: SeasonQueryParams, page?: number) => Promise<SeasonResult>;
  fetchAiringSchedules: (
    mediaIds: number[],
    startSeconds: number,
    endSeconds: number,
    options?: RequestOptions,
  ) => Promise<AiringScheduleResult>;
}

export interface AniListClientOptions {
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  timeoutMs?: number;
  maxAttempts?: number;
  limiter?: RateLimiter;
}

function backoffMs(attempt: number): number {
  return 1000 * 2 ** (attempt - 1);
}

function parseRetryAfterSeconds(header: string | null, nowMs: number): number {
  if (header === null) {
    return MAX_RETRY_AFTER_SECONDS;
  }

  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(MAX_RETRY_AFTER_SECONDS, Math.ceil(seconds));
  }

  const date = Date.parse(header);
  if (!Number.isNaN(date)) {
    const diff = Math.ceil((date - nowMs) / 1000);
    return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(0, diff));
  }

  return MAX_RETRY_AFTER_SECONDS;
}

function parseEnvelopeData<S extends z.ZodType>(payload: unknown, schema: S): z.output<S> {
  const envelope = envelopeSchema.safeParse(payload);
  if (!envelope.success) {
    throw new AniListError("invalid-response", "AniList returned an unexpected response envelope");
  }

  const firstError = envelope.data.errors?.[0];
  if (firstError) {
    throw new AniListError("graphql", `AniList GraphQL error: ${firstError.message}`);
  }

  if (envelope.data.data === null || envelope.data.data === undefined) {
    throw new AniListError("invalid-response", "AniList response has no data");
  }

  const parsed = schema.safeParse(envelope.data.data);
  if (!parsed.success) {
    throw new AniListError("invalid-response", "AniList response failed validation");
  }

  return parsed.data;
}

export function createAniListClient(options: AniListClientOptions = {}): AniListClient {
  const fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const maxAttempts = options.maxAttempts ?? MAX_ATTEMPTS;
  const limiter = options.limiter ?? createTokenBucketLimiter({ now, sleep });

  async function fetchWithTimeout<T>(
    init: RequestInit,
    consumeResponse: (response: Response) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    throwIfAborted(signal);
    const controller = new AbortController();
    const onExternalAbort = () => {
      controller.abort();
    };
    signal?.addEventListener("abort", onExternalAbort, { once: true });
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetchFn(ANILIST_ENDPOINT, { ...init, signal: controller.signal });
      return await consumeResponse(response);
    } catch (error) {
      if (signal?.aborted) {
        throw new AniListError("aborted", "AniList request aborted", { cause: error });
      }
      if (controller.signal.aborted) {
        throw new AniListError("timeout", "AniList request timed out", { cause: error });
      }
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onExternalAbort);
    }
  }

  async function request<S extends z.ZodType>(
    query: string,
    variables: Record<string, unknown>,
    schema: S,
    signal?: AbortSignal,
  ): Promise<z.output<S>> {
    const init: RequestInit = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, variables }),
    };

    for (let attempt = 1; ; attempt += 1) {
      throwIfAborted(signal);
      await limiter.take();
      throwIfAborted(signal);

      let result: { response: Response; payload?: unknown };
      try {
        result = await fetchWithTimeout(
          init,
          async (response) => {
            if (!response.ok) {
              return { response };
            }
            try {
              const payload: unknown = await response.json();
              return { response, payload };
            } catch (error) {
              throw new AniListError("invalid-response", "AniList returned invalid JSON", { cause: error });
            }
          },
          signal,
        );
      } catch (error) {
        if (error instanceof AniListError && (error.kind === "invalid-response" || error.kind === "aborted")) {
          throw error;
        }
        throwIfAborted(signal);
        const timedOut = error instanceof AniListError && error.kind === "timeout";
        if (attempt < maxAttempts) {
          await sleepWithSignal(backoffMs(attempt), sleep, signal);
          continue;
        }
        if (timedOut) {
          throw error;
        }
        throw new AniListError("network", "Network request to AniList failed", { cause: error });
      }

      const { response } = result;
      if (response.status === 429) {
        if (attempt >= maxAttempts) {
          throw new AniListError("rate-limit", "AniList rate limit exceeded");
        }
        const retryAfter = parseRetryAfterSeconds(response.headers.get("Retry-After"), now());
        await sleepWithSignal(retryAfter * 1000, sleep, signal);
        continue;
      }

      if (response.status >= 500) {
        if (attempt < maxAttempts) {
          await sleepWithSignal(backoffMs(attempt), sleep, signal);
          continue;
        }
        throw new AniListError("http", `AniList responded with status ${String(response.status)}`);
      }

      if (!response.ok) {
        throw new AniListError("http", `AniList responded with status ${String(response.status)}`);
      }

      return parseEnvelopeData(result.payload, schema);
    }
  }

  return {
    async search(search: string, page = 1, options?: RequestOptions): Promise<SearchResult> {
      const term = search.trim();
      if (term.length === 0 || term.length > 100) {
        throw new AniListError("invalid-input", "Search term must contain 1 to 100 characters");
      }
      if (!Number.isInteger(page) || page < 1 || page > 50) {
        throw new AniListError("invalid-input", "Search page must be between 1 and 50");
      }

      const data = await request(
        SEARCH_QUERY,
        { search: term, page, perPage: SEARCH_PER_PAGE },
        searchResponseSchema,
        options?.signal,
      );
      return {
        results: parseMediaItems(data.Page.media, true),
        hasNextPage: data.Page.pageInfo.hasNextPage,
      };
    },

    async fetchByIds(ids: number[]): Promise<AnimeMetadata[]> {
      const uniqueIds = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0 && id <= 2_147_483_647);
      const collected: AnimeMetadata[] = [];

      for (let offset = 0; offset < uniqueIds.length; offset += BATCH_SIZE) {
        const chunk = uniqueIds.slice(offset, offset + BATCH_SIZE);
        const data = await request(BATCH_QUERY, { ids: chunk }, batchResponseSchema);
        collected.push(...parseMediaItems(data.Page.media));
      }

      return collected;
    },

    async fetchRelationsByIds(ids: number[]): Promise<AnimeMediaRelations[]> {
      const uniqueIds = [...new Set(ids)].filter(
        (id) => Number.isInteger(id) && id > 0 && id <= 2_147_483_647,
      );
      const collected: AnimeMediaRelations[] = [];

      for (let offset = 0; offset < uniqueIds.length; offset += BATCH_SIZE) {
        const chunk = uniqueIds.slice(offset, offset + BATCH_SIZE);
        const data = await request(RELATIONS_QUERY, { ids: chunk }, relationsResponseSchema);
        collected.push(...parseMediaRelations(data.Page.media));
      }

      return collected;
    },

    async fetchRecommendations(sourceIds: number[]): Promise<RecommendationSourceResult[]> {
      const uniqueIds = [...new Set(sourceIds)].filter(
        (id) => Number.isInteger(id) && id > 0 && id <= 2_147_483_647,
      );
      const collected: RecommendationSourceResult[] = [];

      for (let offset = 0; offset < uniqueIds.length; offset += RECOMMENDATION_SOURCE_BATCH_SIZE) {
        const chunk = uniqueIds.slice(offset, offset + RECOMMENDATION_SOURCE_BATCH_SIZE);
        const data = await request(RECOMMENDATIONS_QUERY, { ids: chunk }, recommendationsResponseSchema);
        collected.push(...parseRecommendationSources(data.Page.media));
      }

      return collected;
    },

    async fetchSeason(params: SeasonQueryParams, page = 1): Promise<SeasonResult> {
      const seasonParsed = animeSeasonSchema.safeParse(params.season);
      const yearParsed = seasonYearSchema.safeParse(params.year);
      if (!seasonParsed.success || !yearParsed.success) {
        throw new AniListError("invalid-input", "Season or year is invalid");
      }
      if (!Number.isInteger(page) || page < 1 || page > 50) {
        throw new AniListError("invalid-input", "Season page must be between 1 and 50");
      }
      if (params.genre !== null && !seasonGenreSchema.safeParse(params.genre).success) {
        throw new AniListError("invalid-input", "Season genre filter is invalid");
      }
      if (params.format !== null && !seasonFormatSchema.safeParse(params.format).success) {
        throw new AniListError("invalid-input", "Season format filter is invalid");
      }

      const sortOrder =
        params.sort === "SCORE_DESC" ? ["SCORE_DESC", "POPULARITY_DESC"] : ["POPULARITY_DESC"];

      const variables: Record<string, unknown> = {
        season: seasonParsed.data,
        seasonYear: yearParsed.data,
        page,
        perPage: SEASON_PER_PAGE,
        sort: sortOrder,
      };
      if (params.genre !== null) {
        variables.genre = params.genre;
      }
      if (params.format !== null) {
        variables.format = params.format;
      }

      const data = await request(SEASON_QUERY, variables, seasonResponseSchema);
      return {
        results: parseSeasonMediaItems(data.Page.media),
        hasNextPage: data.Page.pageInfo.hasNextPage,
        page: data.Page.pageInfo.currentPage ?? page,
      };
    },

    async fetchAiringSchedules(
      mediaIds: number[],
      startSeconds: number,
      endSeconds: number,
      options?: RequestOptions,
    ): Promise<AiringScheduleResult> {
      if (
        !Number.isInteger(startSeconds) ||
        !Number.isInteger(endSeconds) ||
        startSeconds < 0 ||
        endSeconds <= startSeconds
      ) {
        throw new AniListError(
          "invalid-input",
          "Schedule range must use integer Unix seconds with end after start",
        );
      }

      const uniqueIds = [...new Set(mediaIds)].filter(
        (id) => Number.isInteger(id) && id > 0 && id <= 2_147_483_647,
      );
      if (uniqueIds.length === 0) {
        return { schedules: [], hasNextPage: false };
      }

      const byKey = new Map<string, ScheduleEntry>();
      let truncated = false;

      // AniList airingAt_greater / airingAt_lesser are strictly exclusive (> / <).
      // Offset the lower bound by -1 second so the half-open interval [startSeconds, endSeconds) matches exactly.
      const exclusiveStart = startSeconds - 1;

      for (let offset = 0; offset < uniqueIds.length; offset += BATCH_SIZE) {
        const chunk = uniqueIds.slice(offset, offset + BATCH_SIZE);

        for (let page = 1; page <= MAX_SCHEDULE_PAGES; page += 1) {
          const data = await request(
            AIRING_SCHEDULE_QUERY,
            {
              mediaIds: chunk,
              start: exclusiveStart,
              end: endSeconds,
              page,
              perPage: SCHEDULE_PER_PAGE,
            },
            airingScheduleResponseSchema,
            options?.signal,
          );

          for (const entry of parseAiringScheduleItems(data.Page.airingSchedules)) {
            if (entry.airingAt < startSeconds || entry.airingAt >= endSeconds) {
              continue;
            }
            const key = `${String(entry.animeId)}:${String(entry.episodeNumber)}`;
            if (!byKey.has(key)) {
              byKey.set(key, entry);
            }
          }

          if (!data.Page.pageInfo.hasNextPage) {
            break;
          }
          if (page === MAX_SCHEDULE_PAGES) {
            truncated = true;
          }
        }
      }

      const schedules = [...byKey.values()].sort(
        (first, second) =>
          first.airingAt - second.airingAt ||
          first.animeId - second.animeId ||
          first.episodeNumber - second.episodeNumber,
      );

      return { schedules, hasNextPage: truncated };
    },
  };
}

let sharedClient: AniListClient | null = null;

/** Lazily created client shared by the app's services. */
export function getAniListClient(): AniListClient {
  sharedClient ??= createAniListClient();
  return sharedClient;
}
