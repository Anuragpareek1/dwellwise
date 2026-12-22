// Mirrors backend/app/schemas.py. There is deliberately no "suggested price" anywhere.

export type Status = "aging" | "watch" | "on_track";
export type FactorName = "photos" | "listing" | "price" | "store";
export type Effort = "low" | "medium" | "high";

export interface VehicleSummary {
  vin: string;
  store_id: string;
  store_name: string;
  title: string;
  body_type: string;
  year: number;
  mileage: number;
  date_listed: string;
  days_on_lot: number;
  expected_days: number;
  as_listed_days: number;
  gap_days: number;
  status: Status;
  at_risk: boolean;
  aging_risk_pct: number;
  exceedance_pct: number;
  top_cause: FactorName | null;
  photo_score: number;
  completeness_score: number;
  price_percentile: number;
  days_recoverable: number;
  factor_days: Record<FactorName, number>;
  unexplained_days: number;
  days_to_aging: number;
  /** "kaggle" for a real 2020 listing, "sample" for a generated one. */
  source: string;
  trim: string | null;
  dealer: string | null;
  city: string | null;
  picture_url: string | null;
  /** False when the source has no photo data (Kaggle listings). */
  photos_in_data: boolean;
}

export interface VehicleList {
  total: number;
  vehicles: VehicleSummary[];
}

export interface ChecklistRow {
  label: string;
  weight: number;
  done: boolean;
}

export interface VehicleDetail extends VehicleSummary {
  make: string;
  model: string;
  list_price: number;
  photo_count: number;
  share_dark: number;
  share_blurry: number;
  angles: Record<string, boolean>;
  description_length: number;
  features_count: number;
  listing_checklist: ChecklistRow[];
  price_vs_median_pct: number;
  comps_count: number;
  comps_level: string;
  interval80_days: [number, number];
  is_synthetic: boolean;
}

export interface Factor {
  factor: FactorName;
  label: string;
  days: number;
  detail: string;
}

export interface ShapGroup {
  group: string;
  label: string;
  effect_pct: number;
}

export interface FixAction {
  key: string;
  factor: FactorName;
  title: string;
  effort: Effort;
  days_saved: number;
}

export interface Explanation {
  vin: string;
  status: Status;
  summary: string;
  days_on_lot: number;
  expected_days: number;
  as_listed_days: number;
  unexplained_days: number;
  factors: Factor[];
  shap_groups: ShapGroup[];
  fixes: FixAction[];
  price_note: string;
  best_store: string;
}

export interface Comparable {
  vin: string;
  title: string;
  year: number;
  mileage: number;
  list_price: number;
  store_id: string;
  date_listed: string;
  sold: boolean;
  days: number;
}

export interface ComparablesResponse {
  vin: string;
  level: string;
  level_label: string;
  count: number;
  price_percentile: number;
  price_vs_median_pct: number;
  window_days: number;
  comparables: Comparable[];
  note: string;
}

export type Angle = "front" | "rear" | "side" | "interior" | "dashboard" | "trunk";
export type ListingField = "trim" | "service_history" | "history_report" | "colors";

// Listing levers only. Price is not a lever, so it is not in this type.
export interface WhatIfRequest {
  add_photos?: number;
  reshoot_photos?: boolean;
  add_angles?: Angle[];
  description_length?: number | null;
  features_count?: number | null;
  add_fields?: ListingField[];
  store_id?: string | null;
}

export interface WhatIfResponse {
  vin: string;
  before_days: number;
  after_days: number;
  days_saved: number;
  expected_days: number;
  before_photo_score: number;
  after_photo_score: number;
  before_completeness: number;
  after_completeness: number;
  note: string;
}

export interface RewriteResponse {
  vin: string;
  draft: string;
  source: "template" | "llm";
  llm_enabled: boolean;
  note: string;
}

export interface StoreSummary {
  store_id: string;
  name: string;
  on_lot: number;
  aging: number;
  watch: number;
  at_risk: number;
  avg_gap_days: number;
  top_cause: FactorName | null;
  top_cause_label: string | null;
  cause_days: Record<FactorName, number>;
}

export interface QueueItem extends FixAction {
  vin: string;
  vehicle: string;
  store_id: string;
  status: Status;
  priority: number;
  days_on_lot: number;
  gap_days: number;
}

export interface FixQueue {
  total_days_recoverable: number;
  items: QueueItem[];
}

export interface Summary {
  on_lot: number;
  aging: number;
  watch: number;
  on_track: number;
  at_risk: number;
  avg_days_on_lot: number;
  days_recoverable: number;
  as_of_date: string;
  synthetic: boolean;
  lot_source: "kaggle" | "sample";
  warnings: string[];
  outlook: Outlook[];
  cause_mix: { factor: FactorName | "unexplained"; label: string; days: number }[];
}

export interface Outlook {
  horizon_days: number;
  aging_now: number;
  expected_new_aging: number;
  expected_new_aging_with_fixes: number;
}

export interface PhotoScore {
  count: number;
  photo_score: number;
  share_dark: number;
  share_blurry: number;
  photos: { filename: string; brightness: number; sharpness: number; is_dark: boolean; is_blurry: boolean }[];
  tips: string[];
}

export interface Fidelity {
  available: boolean;
  labels?: FactorName[];
  confusion?: number[][];
  cars?: number;
  top1_agreement?: number;
  top2_agreement?: number;
  note?: string;
}

export interface ModelMetrics {
  mae_days: number;
  median_ae_days: number;
  baseline_mae_days: number;
  baseline_median_ae_days: number;
  improvement_pct: number;
  r2_log: number;
  sigma_log: number;
  interval80_coverage: number;
  mae_by_body_type: Record<string, number>;
  importance_by_group_pct: Record<string, number>;
  n_train: number;
  n_test: number;
  train_period: [string, string];
  test_period: [string, string];
  maturity_days: number;
  listings_total: number;
  listings_recent_excluded: number;
  matured_unsold_excluded: number;
  boosting_rounds: number;
  baseline: string;
  target: string;
  algorithm: string;
  synthetic_data: boolean;
  fidelity: Fidelity;
  calibration: { predicted: number; actual: number; n: number }[];
  residual_histogram: { from: number; to: number; n: number }[];
  thresholds: { aging_ratio: number; aging_min_gap_days: number; watch_ratio: number };
  startup: Record<string, number>;
}

export interface SellCurve {
  vin: string;
  days_on_lot: number;
  expected_days: number;
  aging_line_days: number;
  as_listed_days: number;
  fixed_days: number;
  points: { day: number; as_listed: number; with_fixes: number; benchmark: number }[];
  note: string;
}

export interface Insight {
  id: string;
  kind: "pattern" | "opportunity" | "risk";
  headline: string;
  detail: string;
  metric: string;
  href: string;
}

export interface PeerProfile {
  photo_count: number;
  photo_score: number;
  completeness_score: number;
  description_length: number;
  features_count: number;
  service_history_pct: number;
  history_report_pct: number;
  days: number;
}

export interface PeerStory {
  available: boolean;
  label: string;
  count: number;
  story?: string[];
  fast?: PeerProfile;
  slow?: PeerProfile;
  this?: PeerProfile;
  examples?: {
    vin: string;
    title: string;
    store: string;
    days: number;
    photo_count: number;
    completeness_score: number;
    mileage: number;
  }[];
}

export interface AskResponse {
  question: string;
  intent: string;
  answer: string;
  cars: { vin: string; title: string; body_type: string; status: Status; gap_days: number; store_name: string }[];
  suggestions: string[];
  source: "rules" | "llm";
}

export interface ImpactGroup {
  met_count: number;
  not_met_count: number;
  met_median_days: number | null;
  not_met_median_days: number | null;
  matched_groups: number;
  matched_days_faster: number | null;
  matched_pct_faster: number | null;
}

export interface OutlookCurve {
  aging_now: number;
  as_of_date: string;
  points: { day: number; as_listed: number; with_fixes: number }[];
}

export interface Impact {
  sold_cars: number;
  period: [string, string];
  standard: { photo_score: number; completeness_score: number };
  overall: ImpactGroup;
  photos_only: ImpactGroup;
  listing_only: ImpactGroup;
  distribution: { label: string; met_pct: number; not_met_pct: number }[];
  by_body: (ImpactGroup & { body_type: string })[];
  by_store: (ImpactGroup & { store_id: string })[];
  synthetic: boolean;
  note: string;
}

export interface Dataset {
  source: "sample" | "upload";
  file: string;
  rows: number;
  sold: number;
  on_lot: number;
  stores: string[];
  synthetic: boolean;
  lot_source: "kaggle" | "sample";
  as_of_date: string;
  warnings: string[];
}

export interface ImportResult {
  ok: boolean;
  applied?: boolean;
  errors: string[];
  warnings: string[];
  rows: { total: number; sold: number; on_lot: number } | null;
  dataset?: Dataset;
}

export interface IdentifyMatch {
  make: string;
  model: string;
  make_model: string;
  body_type: string;
  confidence: number;
  listings: number;
  in_market_data: boolean;
  years: [number, number] | null;
}

export interface IdentifyResult {
  is_car: boolean;
  car_confidence: number;
  unsure: boolean;
  matches: IdentifyMatch[];
  colour: string;
  colour_confidence: number;
  view: string;
  body_type: string;
  model: string;
  quality: { brightness: number; sharpness: number; is_dark: boolean; is_blurry: boolean };
}

export interface MarketHabits {
  description_length: number;
  options_count: number;
  share_with_trim: number;
  days_listed_median: number;
}

export interface MarketContext {
  source: string;
  snapshot: string;
  make_model: string;
  found: number;
  comparables: number;
  level: "model" | "model_mileage" | "model_any_year";
  days_listed: { median: number | null; p25: number | null; p75: number | null; histogram: { label: string; count: number }[] };
  price_position_pct: number | null;
  price_range: { p10: number | null; p50: number | null; p90: number | null };
  mileage_median: number | null;
  quick_listings: MarketHabits | null;
  slow_listings: MarketHabits | null;
  examples: {
    title: string;
    city: string;
    dealer: string;
    mileage: number | null;
    price: number | null;
    days_listed: number;
    colour: string | null;
    picture: string | null;
  }[];
  note: string;
}
