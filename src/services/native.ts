import { invoke } from "@tauri-apps/api/core";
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
