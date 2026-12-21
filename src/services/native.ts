import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";

import { httpsUrlSchema } from "@/services/url";
import { checkIntervalSchema } from "@/types/settings";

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
