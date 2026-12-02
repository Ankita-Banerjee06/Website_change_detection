import type { MonitorTarget, MonitorTargetConfigPayload } from "./types";

/** Smallest interval the backend accepts for custom schedules (a whole-site scan takes ~1 min). */
export const MIN_INTERVAL_SECONDS = 60;

/** Parse "/pricing*, /products/*" (commas or new lines) into a clean pattern list. */
export function parsePatterns(raw: string): string[] {
  return raw
    .split(/[\n,]/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * Full config payload for re-saving an existing target. Always include every field, including
 * `strategy` - omitting it would reset the target's crawl/screenshot settings to defaults.
 */
export function targetToConfig(
  target: MonitorTarget,
  overrides: Partial<MonitorTargetConfigPayload> = {}
): MonitorTargetConfigPayload {
  return {
    target_id: target.target_id,
    url: target.url,
    name: target.name,
    interval_preset: target.interval_preset,
    custom_interval_seconds:
      target.interval_preset === "custom"
        ? Math.max(MIN_INTERVAL_SECONDS, target.interval_seconds)
        : undefined,
    viewport_width: target.viewport_width,
    viewport_height: target.viewport_height,
    timeout_ms: target.timeout_ms,
    wait_after_load_ms: target.wait_after_load_ms,
    disable_animations: target.disable_animations,
    scroll_to_load: target.scroll_to_load,
    confirm_noise: target.confirm_noise,
    noise_confirm_delay_ms: target.noise_confirm_delay_ms,
    allow_private_urls: target.allow_private_urls,
    crawl_site: target.crawl_site,
    max_pages: target.max_pages,
    enabled: target.enabled,
    strategy: target.strategy,
    ...overrides,
  };
}
