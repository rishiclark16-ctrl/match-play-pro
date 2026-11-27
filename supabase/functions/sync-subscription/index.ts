import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Sync Subscription Status
 *
 * Called by the client after a successful purchase to immediately update
 * the subscription status in the database. This provides instant feedback
 * to the user without waiting for the webhook.
 *
 * The webhook will still fire and provide the authoritative update,
 * but this ensures a good user experience.
 *
 * SECURITY: the phone's claim ("I'm Pro") is never trusted. The entitlement is read
 * from RevenueCat's REST API with REVENUECAT_SECRET_KEY (RevenueCat's app user id is
 * the Supabase user id). Before this, anyone signed in could POST { isPro: true } and
 * be written Pro with the service role. This endpoint only upgrades; the webhook handles
 * expiries. Without the secret key nothing is written:
 * the RevenueCat webhook (subscription-webhook) records real purchases and expiries.
 */

// ============================================================================
// Input Validation Utilities
// ============================================================================

interface ValidationError {
  field: string;
  message: string;
}

interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

interface SyncSubscriptionPayload {
  isPro: boolean;
  activeSubscription?: string;
  expirationDate?: string;
  willRenew?: boolean;
}

/**
 * Validates a boolean field
 */
function validateBoolean(
  value: unknown,
  fieldName: string,
  options: { required?: boolean } = {}
): ValidationError | null {
  const { required = false } = options;

  if (value === undefined || value === null) {
    if (required) {
      return { field: fieldName, message: `${fieldName} is required` };
    }
    return null;
  }

  if (typeof value !== 'boolean') {
    return { field: fieldName, message: `${fieldName} must be a boolean` };
  }

  return null;
}

/**
 * Validates a string field
 */
function validateString(
  value: unknown,
  fieldName: string,
  options: { required?: boolean; minLength?: number; maxLength?: number; pattern?: RegExp } = {}
): ValidationError | null {
  const { required = false, minLength, maxLength, pattern } = options;

  if (value === undefined || value === null || value === '') {
    if (required) {
      return { field: fieldName, message: `${fieldName} is required` };
    }
    return null;
  }

  if (typeof value !== 'string') {
    return { field: fieldName, message: `${fieldName} must be a string` };
  }

  if (minLength !== undefined && value.length < minLength) {
    return { field: fieldName, message: `${fieldName} must be at least ${minLength} characters` };
  }

  if (maxLength !== undefined && value.length > maxLength) {
    return { field: fieldName, message: `${fieldName} must be at most ${maxLength} characters` };
  }

  if (pattern && !pattern.test(value)) {
    return { field: fieldName, message: `${fieldName} has invalid format` };
  }

  return null;
}

/**
 * Validates an ISO 8601 date string
 */
function validateISODateString(
  value: unknown,
  fieldName: string,
  options: { required?: boolean } = {}
): ValidationError | null {
  const { required = false } = options;

  if (value === undefined || value === null || value === '') {
    if (required) {
      return { field: fieldName, message: `${fieldName} is required` };
    }
    return null;
  }

  if (typeof value !== 'string') {
    return { field: fieldName, message: `${fieldName} must be a string` };
  }

  // ISO 8601 date pattern (allows various valid formats)
  const isoDatePattern = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:?\d{2})?)?$/;

  if (!isoDatePattern.test(value)) {
    return { field: fieldName, message: `${fieldName} must be a valid ISO 8601 date string` };
  }

  // Also verify it parses to a valid date
  const parsed = new Date(value);
  if (isNaN(parsed.getTime())) {
    return { field: fieldName, message: `${fieldName} must be a valid date` };
  }

  // Reasonable date range check (not before year 2000, not after year 3000)
  const minDate = new Date('2000-01-01T00:00:00Z');
  const maxDate = new Date('3000-01-01T00:00:00Z');
  if (parsed < minDate || parsed > maxDate) {
    return { field: fieldName, message: `${fieldName} is outside acceptable date range` };
  }

  return null;
}

/**
 * Validates the sync subscription request payload
 */
function validateSyncSubscriptionPayload(payload: unknown): ValidationResult {
  const errors: ValidationError[] = [];

  if (!payload || typeof payload !== 'object') {
    return {
      valid: false,
      errors: [{ field: 'payload', message: 'Request body must be a JSON object' }]
    };
  }

  const data = payload as Record<string, unknown>;

  // Validate isPro - required boolean
  const isProError = validateBoolean(data.isPro, 'isPro', { required: true });
  if (isProError) errors.push(isProError);

  // Validate activeSubscription - optional string (product ID)
  const activeSubscriptionError = validateString(data.activeSubscription, 'activeSubscription', {
    maxLength: 255,
  });
  if (activeSubscriptionError) errors.push(activeSubscriptionError);

  // Validate expirationDate - optional ISO date string
  const expirationDateError = validateISODateString(data.expirationDate, 'expirationDate');
  if (expirationDateError) errors.push(expirationDateError);

  // Validate willRenew - optional boolean
  const willRenewError = validateBoolean(data.willRenew, 'willRenew');
  if (willRenewError) errors.push(willRenewError);

  // Cross-field validation: if isPro is true, activeSubscription should be provided
  if (data.isPro === true && !data.activeSubscription) {
    errors.push({
      field: 'activeSubscription',
      message: 'activeSubscription is required when isPro is true'
    });
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Creates a validation error response
 */
function createValidationErrorResponse(errors: ValidationError[], cors: Record<string, string>): Response {
  return new Response(
    JSON.stringify({
      error: 'Validation failed',
      details: errors,
    }),
    {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' }
    }
  );
}

// ============================================================================
// Rate Limiting
// ============================================================================

// Simple in-memory rate limiting (resets on cold start)
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const RATE_LIMIT_MAX_REQUESTS = 10; // 10 requests per hour per user

function checkRateLimit(userId: string): { allowed: boolean; remaining: number; resetInSeconds: number } {
  const now = Date.now();
  const record = rateLimitMap.get(userId);

  if (!record || now > record.resetTime) {
    rateLimitMap.set(userId, { count: 1, resetTime: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - 1, resetInSeconds: 3600 };
  }

  if (record.count >= RATE_LIMIT_MAX_REQUESTS) {
    const resetInSeconds = Math.ceil((record.resetTime - now) / 1000);
    return { allowed: false, remaining: 0, resetInSeconds };
  }

  record.count++;
  const remaining = RATE_LIMIT_MAX_REQUESTS - record.count;
  const resetInSeconds = Math.ceil((record.resetTime - now) / 1000);
  return { allowed: true, remaining, resetInSeconds };
}

// ============================================================================
// RevenueCat verification
// ============================================================================

const ENTITLEMENT_ID = 'Pro';

interface Entitlement {
  active: boolean;
  productId: string | null;
  expiresAt: string | null;
}

/** The user's Pro entitlement from RevenueCat, or null if RevenueCat couldn't be asked. */
async function fetchProEntitlement(secretKey: string, userId: string): Promise<Entitlement | null> {
  try {
    const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
    });
    if (!res.ok) {
      console.error(`sync-subscription: RevenueCat returned ${res.status}`);
      return null;
    }
    const data = await res.json();
    const ent = data?.subscriber?.entitlements?.[ENTITLEMENT_ID];
    if (!ent) return { active: false, productId: null, expiresAt: null };
    const expiresAt: string | null = ent.expires_date ?? null;
    // A null expiry is a lifetime entitlement.
    const active = expiresAt === null || new Date(expiresAt).getTime() > Date.now();
    return { active, productId: ent.product_identifier ?? null, expiresAt };
  } catch (e) {
    console.error('sync-subscription: RevenueCat request failed', String(e));
    return null;
  }
}

// ============================================================================
// Main Handler
// ============================================================================

// Allowed origins for CORS
const ALLOWED_ORIGINS = [
  'https://matchgolf.dev',
  'capacitor://localhost',  // iOS
  'http://localhost',       // Android
];

const IS_DEV = Deno.env.get('ENVIRONMENT') !== 'production';

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allowed = ALLOWED_ORIGINS.includes(origin) || (IS_DEV && origin.startsWith('http://localhost:'));
  return {
    'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
}

serve(async (req) => {
  const cors = getCorsHeaders(req);

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: cors });
  }

  try {
    // Get user from auth header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization' }),
        { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } }
      );
    }

    // Create Supabase client with user's auth
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    // Get user
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Invalid authorization' }),
        { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } }
      );
    }

    // Check rate limit (per user)
    const rateLimit = checkRateLimit(user.id);
    const rateLimitHeaders = {
      'X-RateLimit-Limit': RATE_LIMIT_MAX_REQUESTS.toString(),
      'X-RateLimit-Remaining': rateLimit.remaining.toString(),
      'X-RateLimit-Reset': rateLimit.resetInSeconds.toString(),
    };

    if (!rateLimit.allowed) {
      return new Response(
        JSON.stringify({ error: 'Rate limit exceeded. Please try again later.' }),
        {
          status: 429,
          headers: {
            ...cors,
            ...rateLimitHeaders,
            'Content-Type': 'application/json',
            'Retry-After': rateLimit.resetInSeconds.toString()
          }
        }
      );
    }

    // Parse JSON body with error handling
    let rawPayload: unknown;
    try {
      rawPayload = await req.json();
    } catch (parseError) {
      console.error('Failed to parse JSON body:', parseError);
      return new Response(
        JSON.stringify({ error: 'Invalid JSON in request body' }),
        { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } }
      );
    }

    // Validate the request payload
    const validationResult = validateSyncSubscriptionPayload(rawPayload);
    if (!validationResult.valid) {
      console.error('Sync subscription validation failed:', validationResult.errors);
      return createValidationErrorResponse(validationResult.errors, cors);
    }

    // The body is still validated (older apps send it), but only used for logging.
    const claimed = rawPayload as SyncSubscriptionPayload;

    const secretKey = Deno.env.get('REVENUECAT_SECRET_KEY');
    if (!secretKey) {
      console.warn(`sync-subscription: REVENUECAT_SECRET_KEY not set; not trusting the client's claim (isPro=${claimed.isPro}) for ${user.id}`);
      return new Response(
        JSON.stringify({ success: true, verified: false }),
        { headers: { ...cors, 'Content-Type': 'application/json' } }
      );
    }
    const entitlement = await fetchProEntitlement(secretKey, user.id);
    if (!entitlement) {
      return new Response(
        JSON.stringify({ error: 'Could not verify the subscription. Try again shortly.' }),
        { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } }
      );
    }
    const isPro = entitlement.active;
    const activeSubscription = entitlement.productId;
    const expirationDate = entitlement.expiresAt;

    console.log(`Syncing subscription for user ${user.id} from RevenueCat:`, { isPro, activeSubscription, expirationDate, claimed: claimed.isPro });

    // Create service role client for writing
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminSupabase = createClient(supabaseUrl, supabaseServiceKey);

    if (isPro) {
      // Check if user already has a promo lifetime subscription — don't overwrite it
      const { data: existingPro } = await adminSupabase
        .from('subscriptions')
        .select('product_id')
        .eq('user_id', user.id)
        .single();

      if (existingPro?.product_id === 'promo_lifetime') {
        console.log(`Skipping upsert for promo_lifetime user ${user.id}`);
      } else {
        // Upsert subscription record
        const { error: upsertError } = await adminSupabase
          .from('subscriptions')
          .upsert({
            user_id: user.id,
            status: 'active',
            tier: 'pro',
            product_id: activeSubscription,
            expires_at: expirationDate,
            updated_at: new Date().toISOString(),
          }, {
            onConflict: 'user_id',
          });

        if (upsertError) {
          console.error('Error upserting subscription:', upsertError);
          throw upsertError;
        }

        // Update profile
        await adminSupabase
          .from('profiles')
          .update({ subscription_tier: 'pro' })
          .eq('id', user.id);

        console.log(`Subscription synced as Pro for user ${user.id}`);
      }
    } else {
      // Upgrade only. Expiries and refunds arrive through the RevenueCat webhook
      // (subscription-webhook). Downgrading here could wrongly drop a paying user if
      // RevenueCat ever knew them under a different app user id.
      console.log(`RevenueCat shows no active Pro for ${user.id}; nothing written`);
    }

    return new Response(
      JSON.stringify({ success: true, verified: true, isPro }),
      { headers: { ...cors, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Sync error:', errorMessage);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } }
    );
  }
});
