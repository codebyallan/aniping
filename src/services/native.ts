import { invoke } from "@tauri-apps/api/core";

import { httpsUrlSchema } from "@/services/url";

/**
 * Opens an https link in the system browser through the Rust
 * `open_external_url` command. The URL is validated here and again in Rust.
 */
export async function openExternalUrl(url: string): Promise<void> {
  const validUrl = httpsUrlSchema.parse(url);
  await invoke("open_external_url", { url: validUrl });
}
