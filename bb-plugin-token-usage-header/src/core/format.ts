// Pure, deterministic formatting helpers for the UI. No I/O, no locale
// lookups that could vary between renders — same input always produces the
// same string.
import type { ChartMetric } from "./gear-settings";
import type { BucketVariantUsage, TokensBucket, TokensTotals } from "./types";

/**
 * Human-readable token count: 1.4M / 30.1k / 512. Mirrors tools/tokens.py's
 * `human()` so numbers shown in the UI match numbers shown by the CLI.
 * Never throws — non-finite input is stringified as-is.
 */
export function formatTokenCount(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}k`;
  return `${sign}${Math.trunc(abs)}`;
}

/** Formats a USD amount, e.g. 4.184 -> "$4.18". */
export function formatCost(usd: number): string {
  if (!Number.isFinite(usd)) return "$0.00";
  return `$${usd.toFixed(2)}`;
}

/** A segment's or an hour's cost: cents, and a nonzero amount under a cent as "<$0.01" rather than a misleading "$0.00". */
function formatSmallCost(usd: number): string {
  return usd > 0 && usd < 0.01 ? "<$0.01" : formatCost(usd);
}

/** A chart amount in its metric's own units — "1.2M" tokens or "$1.23". */
export function formatAmount(value: number, metric: ChartMetric): string {
  return metric === "cost" ? formatSmallCost(value) : formatTokenCount(value);
}

/** A chart amount that reads alone — "1.2M tokens" or "$1.23" — for tooltips and accessible names. */
export function formatAmountLabel(value: number, metric: ChartMetric): string {
  return metric === "cost" ? formatAmount(value, metric) : `${formatAmount(value, metric)} tokens`;
}

/**
 * The price of something that ran on several models, some of which may have no
 * rate: the plain amount when all are priced, "≥ amount" when only part is
 * (the known sum is a lower bound, not the price), and "API price unavailable"
 * when nothing known adds up to anything — a made-up total is never shown.
 */
export function formatPrice(usd: number, unpricedModels: readonly string[] | undefined): string {
  if (!unpricedModels?.length) return formatCost(usd);
  return usd > 0 ? `≥ ${formatCost(usd)}` : "API price unavailable";
}

/**
 * The thread-header counter's text: "tokens · price" on a wide screen, the
 * price alone on a phone — the header row is short there, and the price is
 * what the owner glances at.
 */
export function headerCounterText(
  totals: Pick<TokensTotals, "total" | "cost" | "unpricedModels">,
  compact: boolean,
): string {
  const price = formatPrice(totals.cost, totals.unpricedModels);
  return compact ? price : `${formatTokenCount(totals.total)} · ${price}`;
}

/**
 * Rounds an already-computed percentage (e.g. `(part / whole) * 100`) to a
 * display string, e.g. 24.6 -> "25%". Non-finite input never throws — it
 * reads as "0%". Exists so a caller that already computed the ratio for
 * another purpose (a bar segment's width, say) can format the exact same
 * number instead of recomputing it via `formatPercent` — two independent
 * computations of the same ratio is how a width and its tooltip end up
 * disagreeing when the formula changes in only one place.
 */
export function formatPercentValue(percent: number): string {
  if (!Number.isFinite(percent)) return "0%";
  return `${Math.round(percent)}%`;
}

/**
 * `part` as a percentage of `whole`, e.g. (30, 120) -> "25%". Division by
 * zero (or a non-finite whole) never throws — it reads as "0%".
 */
export function formatPercent(part: number, whole: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole === 0) {
    return "0%";
  }
  return formatPercentValue((part / whole) * 100);
}

/**
 * Clock time (HH:MM, ru-RU locale) for an epoch ms — the same locale/format
 * thread-chart.tsx's own `fmtClock` uses, but taking a number instead of an
 * ISO string, for a caller (like the hourly burn chart) that only has a
 * bucket boundary as ms. Unparseable input reads as "—", never throws.
 */
export function formatClockTime(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

function truncateLabel(raw: string, maxLength: number): string {
  if (raw.length <= maxLength) return raw;
  if (maxLength <= 1) return raw.slice(0, Math.max(maxLength, 0));
  return `${raw.slice(0, maxLength - 1)}…`;
}

/** How to display a single bucket: name as a string, and a muted caption below it. */
export interface BucketDisplay {
  name: string;
  caption: string | null;
}

const MODEL_FAMILIES = "fable|opus|sonnet|haiku";
// "claude-opus-4-8", "claude-haiku-4-5-20251001" — family first, then version.
const FAMILY_FIRST = new RegExp(`^claude-(${MODEL_FAMILIES})-(\\d+(?:-\\d{1,2})*)(?:-\\d{8})?$`);
// "claude-3-5-sonnet-20241022" — the older naming, version first.
const VERSION_FIRST = new RegExp(`^claude-(\\d+(?:-\\d{1,2})*)-(${MODEL_FAMILIES})(?:-\\d{8})?$`);

/** "claude-opus-4-8" -> "opus 4.8"; a name of any other shape is returned as is. */
function formatModelName(model: string): string {
  const familyFirst = FAMILY_FIRST.exec(model);
  if (familyFirst) return `${familyFirst[1]} ${familyFirst[2].replaceAll("-", ".")}`;
  const versionFirst = VERSION_FIRST.exec(model);
  if (versionFirst) return `${versionFirst[2]} ${versionFirst[1].replaceAll("-", ".")}`;
  return model;
}

/** One variant as the caption names it: "opus 4.8 · high ↯". */
function formatVariant({ model, effort, fast }: BucketVariantUsage): string {
  const name = [formatModelName(model), effort].filter((v): v is string => Boolean(v)).join(" · ");
  return fast ? `${name} ↯` : name;
}

/**
 * What the bucket ran on: "opus 5.5 · high ↯, sonnet 5 · medium". No token
 * counts — the row already shows its usage next to the cost. The order
 * (descending by usage) comes from the counter script — see
 * docs/decisions/token-usage-caption-model-effort-fast.md.
 */
function formatBucketVariants(variants: BucketVariantUsage[]): string | null {
  if (variants.length === 0) return null;
  return variants.map(formatVariant).join(", ");
}

/**
 * How to display one report bucket for any cut (session, project, agent,
 * workflow, model, day) — the single place on the server where this is
 * computed; the client renders the finished result and doesn't derive the
 * name again (see docs/decisions/token-usage-one-caption-source.md).
 *
 * A bucket with agent data (and the "main" bucket under `--by agent`) gets
 * the agent's name and caption; for the other cuts the bucket key is already
 * human-readable on its own (a session id, a project slug, a model tier, a
 * date), so it's used as-is and has no caption.
 */
export function formatBucketDisplay(bucket: TokensBucket, maxLength = 40): BucketDisplay {
  const ranOn = formatBucketVariants(bucket.variants);

  const isMain = bucket.key === "main";
  if (isMain || bucket.agent) {
    const agentType = bucket.agent?.agentType ?? null;
    const raw = isMain ? "Main agent" : (bucket.agent?.description ?? agentType ?? "Subagent");
    const name = truncateLabel(raw, maxLength);
    // Agent type and what it ran on go side by side: "general-purpose · opus 4.8 · high".
    // The type is always shown when present, not as a replacement for the name.
    const parts = [isMain ? null : agentType, ranOn].filter((v): v is string => Boolean(v));
    return { name, caption: parts.length > 0 ? parts.join(" · ") : null };
  }

  // The model cut is already named by the model in the key — repeating its
  // usage in the caption would mean writing the same number twice.
  return { name: bucket.key, caption: null };
}

/**
 * Combined cache-write tokens (5-minute + 1-hour writes). Mirrors
 * tools/tokens.py's `Bucket.cw` property, which already computes this sum
 * internally but doesn't export it — this is the one TS-side place that
 * re-derives it, so a third cache-duration bucket added to tokens.py only
 * needs updating here, not at every call site.
 */
export function cacheWriteTotal(counts: { cacheWrite5m: number; cacheWrite1h: number }): number {
  return counts.cacheWrite5m + counts.cacheWrite1h;
}
