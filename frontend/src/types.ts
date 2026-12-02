export interface HealthResponse {
  status: string;
  database_connected: boolean;
  database_path: string;
  storage_dir: string;
}

export type MonitorIntervalPreset = "15m" | "1h" | "1d" | "custom";

export type MonitorCheckStatus =
  | "baseline_saved"
  | "unchanged"
  | "changed"
  | "failed"
  | "blocked";

export type Tier1Decision =
  | "baseline"
  | "no_change"
  | "dom_only"
  | "visual_only"
  | "both";

export interface MonitorTargetConfigPayload {
  url: string;
  target_id?: string;
  name?: string;
  interval_preset: MonitorIntervalPreset;
  custom_interval_seconds?: number;
  viewport_width?: number;
  viewport_height?: number;
  timeout_ms?: number;
  wait_after_load_ms?: number;
  disable_animations?: boolean;
  scroll_to_load?: boolean;
  confirm_noise?: boolean;
  noise_confirm_delay_ms?: number;
  allow_private_urls?: boolean | null;
  enabled?: boolean;
  crawl_site?: boolean;
  max_pages?: number;
  strategy?: Partial<CrawlStrategy>;
}

/** Per-target crawl / selective-screenshot settings (backend: CrawlStrategy). */
export interface CrawlStrategy {
  use_sitemap: boolean;
  respect_robots_txt: boolean;
  request_delay_ms: number;
  crawl_concurrency: number;
  max_retries: number;
  max_scan_minutes: number;
  screenshot_homepage: boolean;
  screenshot_important_pages: boolean;
  important_url_patterns: string[];
  important_max_depth: number | null;
  sitemap_priority_threshold: number | null;
  background_screenshots: boolean;
  screenshot_batch_size: number;
  screenshot_max_per_run: number;
  max_ready_wait_ms: number;
  ready_selector: string | null;
  [key: string]: unknown;
}

export interface ScreenshotCoverage {
  pages_total: number;
  pages_with_full_screenshot: number;
  pages_structural_only: number;
  by_status: Record<string, number>;
  jobs: Record<string, number>;
  screenshot_files: number;
}

export interface PageScreenshotState {
  page_key: string;
  url: string;
  status: string;
  screenshot_status: string;
  screenshot_priority: string | null;
  latest_screenshot: string | null;
  last_screenshot_at: string | null;
  baseline_version: number | null;
}

export interface MonitorScreenshotStatusResponse {
  target_id: string;
  coverage: ScreenshotCoverage;
  pages: PageScreenshotState[];
}

export interface ScreenshotBatchResult {
  claimed?: number;
  captured?: number;
  deferred?: number;
  failed?: number;
  retry?: number;
  skipped?: string;
  coverage?: ScreenshotCoverage;
}

export interface MonitorTarget {
  target_id: string;
  url: string;
  domain: string;
  name: string;
  interval_preset: MonitorIntervalPreset;
  interval_seconds: number;
  viewport_width: number;
  viewport_height: number;
  timeout_ms: number;
  wait_after_load_ms: number;
  disable_animations: boolean;
  scroll_to_load: boolean;
  confirm_noise: boolean;
  noise_confirm_delay_ms: number;
  allow_private_urls: boolean | null;
  enabled: boolean;
  crawl_site: boolean;
  max_pages: number;
  strategy?: CrawlStrategy;
  latest_version: number;
  last_checked_at: string | null;
  next_run_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MonitorTargetListResponse {
  total: number;
  targets: MonitorTarget[];
}

export interface FingerprintSet {
  dom_content_hash: string;
  dom_structure_hash: string;
  screenshot_phash: string;
}

export interface ChangedRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
  change_ratio: number;
  region_type: "image" | "canvas" | "visual" | "dom_mapped";
  ocr_text: string | null;
  ocr_status: string | null;
  confirmed: boolean;
}

export interface SemanticChange {
  change_type: string;
  severity: "high" | "medium" | "low";
  summary: string;
  element_key: string | null;
  old_value: string | null;
  new_value: string | null;
  selector_hint: string | null;
  parent_context: string | null;
  coordinates: number[] | null;
  page_url?: string | null;
  screenshot_path?: string | null;
  before_screenshot_path?: string | null;
}

export type PageCheckStatus = "baseline" | "unchanged" | "changed" | "added" | "removed" | "failed";

export interface PageCheckResult {
  page_url: string;
  page_title: string | null;
  status: PageCheckStatus;
  changed_aspects: string[];
  changes: SemanticChange[];
  screenshots: string[];
  full_page_screenshot: string | null;
  version_number: number | null;
  noise_filtered_count: number;
  error: string | null;
}

export interface MonitorPageVersionRecord {
  version_id: string;
  target_id: string;
  page_key: string;
  version_number: number;
  url: string;
  page_title: string | null;
  captured_at: string;
  check_id: string | null;
  status: PageCheckStatus;
  changed_aspects: string[];
  changes: SemanticChange[];
  screenshots: string[];
  full_page_screenshot: string | null;
  reference_screenshot?: string | null;
}

export interface MonitorPageHistoryResponse {
  target_id: string;
  total: number;
  versions: MonitorPageVersionRecord[];
}

export interface MonitorCheckRecord {
  check_id: string;
  target_id: string;
  checked_at: string;
  duration_seconds: number;
  status: MonitorCheckStatus;
  baseline_version_number: number | null;
  new_version_number: number | null;
  url: string;
  final_url: string | null;
  page_title: string | null;
  fingerprints: FingerprintSet | null;
  tier1_decision: Tier1Decision | null;
  ssim_score: number | null;
  visual_diff_ratio: number | null;
  change_classifications: string[];
  changed_regions: ChangedRegion[];
  semantic_changes: SemanticChange[];
  ocr_findings: Record<string, unknown>[];
  noise_filtered_count: number;
  error_details: string | null;
  mode?: "page" | "site";
  pages_crawled?: number;
  page_results?: PageCheckResult[];
  scan_id?: string | null;
  scan_status?: string | null;
  baseline_promoted?: boolean;
  pages_discovered?: number;
  pages_failed?: number;
  screenshots_taken?: number;
  screenshots_deferred?: number;
}

export interface MonitorChecksResponse {
  target_id: string;
  total: number;
  checks: MonitorCheckRecord[];
}

export interface MonitorDeleteResponse {
  status: string;
  target_id: string;
}
