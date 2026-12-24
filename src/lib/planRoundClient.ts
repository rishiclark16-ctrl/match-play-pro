import type { RoundPlan } from '@/lib/roundPlan/types';
import { normalizeUnsupported } from '@/lib/roundPlan/notes';
import { logger } from '@/lib/logger';
import { capture } from '@/lib/posthog';

/**
 * Client for the `plan-round` edge function ("say it and play").
 *
 * The round builder falls back to the offline parser whenever the AI can't answer.
 * That fallback used to be silent, so an outage (e.g. plan-round v4 refusing every
 * request, P3.10) only showed up when golfers complained. Every fallback is now
 * reported: Sentry through `logger`, and a PostHog `ai_round_fallback` event.
 *
 * Privacy: reports carry the reason, HTTP status, the server's short error code,
 * the error class/message and timings. Never the golfer's sentence or friends' names.
 */

export const AI_TIMEOUT_MS = 15_000;

export type PlanFallbackReason = 'timeout' | 'http_error' | 'network' | 'invalid_response';

export interface PlanFallback {
  reason: PlanFallbackReason;
  /** Milliseconds from the request until we gave up. */
  ms: number;
  /** HTTP status, when the function answered. */
  status?: number;
  /** The function's own error code (`rate_limited`, `model_error`, ...), when it sent one. */
  serverError?: string;
  /** Error class and message from supabase-js (never request content). */
  errorName?: string;
  errorMessage?: string;
}

export type PlanResult = { plan: RoundPlan; fallback?: undefined } | { plan: null; fallback: PlanFallback };

type InvokeResult = { data: unknown; error: unknown };
export type InvokePlanRound = (body: Record<string, unknown>) => Promise<InvokeResult>;

interface PlanDeps {
  invoke: InvokePlanRound;
  timeoutMs?: number;
  now?: () => number;
}

const TIMED_OUT = Symbol('timeout');

function errorField(err: unknown, key: 'name' | 'message'): string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const v = (err as Record<string, unknown>)[key];
  return typeof v === 'string' ? v.slice(0, 200) : undefined;
}

/** supabase-js puts the Response on FunctionsHttpError/FunctionsRelayError `context`. */
async function readHttpContext(err: unknown): Promise<{ status?: number; serverError?: string }> {
  const ctx = err && typeof err === 'object' ? (err as { context?: unknown }).context : undefined;
  if (!ctx || typeof ctx !== 'object') return {};
  const status = typeof (ctx as { status?: unknown }).status === 'number' ? (ctx as { status: number }).status : undefined;
  let serverError: string | undefined;
  try {
    if (typeof Response !== 'undefined' && ctx instanceof Response) {
      const body = await ctx.clone().json() as { error?: unknown };
      // Only plan-round's fixed codes ("rate_limited", "model_error"): never free text.
      if (typeof body?.error === 'string' && /^[a-z_]{1,40}$/.test(body.error)) serverError = body.error;
    }
  } catch { /* body wasn't JSON */ }
  return { status, serverError };
}

/** Asks plan-round for a plan. `plan: null` means "use the offline parser"; `fallback` says why. */
export async function planRoundWithAI(
  text: string,
  friendNames: string[],
  { invoke, timeoutMs = AI_TIMEOUT_MS, now = Date.now }: PlanDeps,
): Promise<PlanResult> {
  const started = now();
  const fail = (f: Omit<PlanFallback, 'ms'>): PlanResult => ({ plan: null, fallback: { ...f, ms: now() - started } });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs); });
  try {
    // capabilities: what this build can play. The server keeps anything newer out of older apps.
    // 'reasons': unsupported items come as { said, why } (older apps get plain phrases).
    const call = invoke({ text, friends: friendNames, capabilities: ['teamScoring', 'custom', 'reasons', 'shots'] });
    const res = await Promise.race([call, timeout]);
    if (res === TIMED_OUT) return fail({ reason: 'timeout' });

    if (res.error) {
      const errorName = errorField(res.error, 'name');
      const errorMessage = errorField(res.error, 'message');
      if (errorName === 'FunctionsFetchError') return fail({ reason: 'network', errorName, errorMessage });
      const { status, serverError } = await readHttpContext(res.error);
      return fail({ reason: 'http_error', status, serverError, errorName, errorMessage });
    }

    const plan = (res.data as { plan?: unknown } | null)?.plan;
    if (!plan || typeof plan !== 'object') return fail({ reason: 'invalid_response' });
    // A server from before reasons sends plain phrases: classify them from the catalogue.
    const p = plan as RoundPlan;
    return { plan: { ...p, unsupported: normalizeUnsupported((p as { unsupported?: unknown }).unsupported) } };
  } catch (err) {
    return fail({ reason: 'network', errorName: errorField(err, 'name'), errorMessage: errorField(err, 'message') });
  } finally {
    clearTimeout(timer);
  }
}

interface ReportDeps {
  log?: Pick<typeof logger, 'error' | 'warn'>;
  track?: typeof capture;
  isOnline?: () => boolean;
}

/** Sends a fallback to Sentry (via logger) and PostHog. Offline is expected, so it is only a breadcrumb. */
export function reportPlanFallback(
  fallback: PlanFallback,
  { log = logger, track = capture, isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false }: ReportDeps = {},
): void {
  const offline = !isOnline();
  const data: Record<string, unknown> = {
    reason: fallback.reason,
    ms: fallback.ms,
    offline,
    ...(fallback.status !== undefined && { status: fallback.status }),
    ...(fallback.serverError && { server_error: fallback.serverError }),
    ...(fallback.errorName && { error_name: fallback.errorName }),
    ...(fallback.errorMessage && { error_message: fallback.errorMessage }),
  };

  const summary = `plan-round fell back to the offline parser: ${fallback.reason}${fallback.status ? ` (${fallback.status})` : ''}`;
  if (offline && fallback.reason === 'network') {
    log.warn(summary, { data });
  } else {
    // logger.error only attaches `data` to Sentry when given an Error.
    log.error(summary, new Error(summary), { data });
  }

  track('ai_round_fallback', data);
}
