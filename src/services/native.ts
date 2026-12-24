import { Channel, invoke } from "@tauri-apps/api/core";
import { z } from "zod";

import { httpsUrlSchema } from "@/services/url";
import { checkIntervalSchema, languageSchema } from "@/types/settings";

/**
 * Opens an https link in the system browser through the Rust
 * `open_external_url` command. The URL is validated here and again in Rust.
 */
export async function openExternalUrl(url: string): Promise<void> {
  const validUrl = httpsUrlSchema.parse(url);
  await invoke("open_external_url", { url: validUrl });
}

const notificationSchema = z.object({
  title: z.string().trim().min(1).max(300),
  body: z.string().trim().min(1).max(500),
});

/** Shows a native notification through the Rust `notify_episode` command. */
export async function notifyEpisode(title: string, body: string): Promise<void> {
  const valid = notificationSchema.parse({ title, body });
  await invoke("notify_episode", valid);
}

/** Syncs the Rust-side check timer with the stored interval setting. */
export async function setCheckInterval(minutes: number): Promise<void> {
  const validMinutes = checkIntervalSchema.parse(minutes);
  await invoke("set_check_interval", { minutes: validMinutes });
}

/** Updates the native tray menu labels to match the selected app language. */
export async function setTrayLanguage(language: string): Promise<void> {
  const validLanguage = languageSchema.parse(language);
  await invoke("set_tray_language", { language: validLanguage });
}

const booleanSchema = z.boolean();

/** Enables or disables starting AniPing with the system session. */
export async function setAutostart(enabled: boolean): Promise<void> {
  const validEnabled = booleanSchema.parse(enabled);
  await invoke("set_autostart", { enabled: validEnabled });
}

/** Reads whether AniPing currently starts with the system session. */
export async function isAutostartEnabled(): Promise<boolean> {
  const result: unknown = await invoke("is_autostart_enabled");
  return booleanSchema.parse(result);
}


export const installKindSchema = z.enum([
  "windows-nsis",
  "appimage",
  "deb",
  "rpm",
  "pacman",
  "development",
  "unsupported",
]);
export type InstallKind = z.infer<typeof installKindSchema>;

const releaseUrlSchema = httpsUrlSchema;

export const updateContextSchema = z
  .object({
    currentVersion: z.string().min(1).max(64),
    os: z.string().min(1).max(32),
    arch: z.string().min(1).max(32),
    installKind: installKindSchema,
    canInstall: z.boolean(),
    releasesUrl: releaseUrlSchema,
  })
  .strict();
export type UpdateContext = z.infer<typeof updateContextSchema>;

const updateAssetSchema = z
  .object({
    name: z.string().min(1).max(200),
    size: z.number().int().positive(),
    sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
  })
  .strict();
export type UpdateAsset = z.infer<typeof updateAssetSchema>;

export const updateCheckSchema = z
  .object({
    currentVersion: z.string().min(1).max(64),
    latestVersion: z.string().min(1).max(64),
    available: z.boolean(),
    notes: z.string().max(20_000),
    releaseUrl: releaseUrlSchema,
    asset: updateAssetSchema.nullable(),
    canInstall: z.boolean(),
    downloadedVersion: z.string().min(1).max(64).nullable(),
  })
  .strict();
export type UpdateCheck = z.infer<typeof updateCheckSchema>;

export const downloadProgressSchema = z
  .object({
    downloadedBytes: z.number().int().nonnegative(),
    totalBytes: z.number().int().positive().nullable(),
  })
  .strict();
export type DownloadProgress = z.infer<typeof downloadProgressSchema>;

const downloadResultSchema = z
  .object({
    version: z.string().min(1).max(64),
    fileName: z.string().min(1).max(200),
    size: z.number().int().positive(),
  })
  .strict();
export type DownloadResult = z.infer<typeof downloadResultSchema>;

const installResultSchema = z.object({ restarting: z.boolean() }).strict();
export type InstallResult = z.infer<typeof installResultSchema>;

const updateErrorSchema = z
  .object({
    code: z.string().min(1).max(100),
    detail: z.string().max(2000).optional(),
  })
  .strict();
export interface UpdateError {
  code: string;
  detail?: string;
}

/** Converts a rejected `invoke` value into a stable updater error code. */
export function parseUpdateError(cause: unknown): UpdateError {
  const parsed = updateErrorSchema.safeParse(cause);
  if (parsed.success) {
    return parsed.data;
  }
  if (cause instanceof Error) {
    return { code: "unknown", detail: cause.message };
  }
  if (typeof cause === "string") {
    return { code: "unknown", detail: cause };
  }
  return { code: "unknown" };
}

/** Reads the current version and detected installation format from Rust. */
export async function getUpdateContext(): Promise<UpdateContext> {
  const result: unknown = await invoke("get_update_context");
  return updateContextSchema.parse(result);
}

/** Asks Rust to compare the app version with the latest published release. */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const result: unknown = await invoke("check_update");
  return updateCheckSchema.parse(result);
}

/** Downloads the update matching the latest release and streams progress. */
export async function downloadUpdate(
  onProgress: (progress: DownloadProgress) => void,
): Promise<DownloadResult> {
  const channel = new Channel<unknown>((message) => {
    const parsed = downloadProgressSchema.safeParse(message);
    if (parsed.success) {
      onProgress(parsed.data);
    }
  });
  const result: unknown = await invoke("download_update", { onProgress: channel });
  return downloadResultSchema.parse(result);
}

/** Requests cancellation of the active update download. */
export async function cancelUpdateDownload(): Promise<void> {
  await invoke("cancel_update_download");
}

/** Installs the previously downloaded and verified update. */
export async function installUpdate(version: string): Promise<InstallResult> {
  const validVersion = z.string().trim().min(1).max(64).parse(version);
  const result: unknown = await invoke("install_update", { version: validVersion });
  return installResultSchema.parse(result);
}
