/**
 * FCM HTTP v1 sending for Android device tokens (iPhone tokens go to APNs in index.ts).
 *
 * Configured by one secret, FCM_SERVICE_ACCOUNT: the service-account JSON of the
 * Firebase project. Without it Android tokens are skipped. No imports: runs in Deno
 * and is unit-tested with bun (native/src/services/fcm.test.ts).
 */
export interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}

export interface FcmNotification {
  title: string;
  body: string;
  type: string;
  data: Record<string, unknown>;
  collapseId: string;
  ttlSeconds: number;
}

export interface FcmResult {
  profileId: string;
  token: string;
  tokenTail: string;
  status: number;
  reason: string | null;
  error?: string;
  /** The token will never work again; delete it. */
  dead: boolean;
}

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';

/** null when the secret is absent or not a usable service account. */
export function parseServiceAccount(raw: string | undefined | null): ServiceAccount | null {
  if (!raw) return null;
  try {
    const json = JSON.parse(raw);
    const { project_id, client_email, private_key, token_uri } = json ?? {};
    if (typeof project_id !== 'string' || typeof client_email !== 'string' || typeof private_key !== 'string') {
      return null;
    }
    if (!project_id || !client_email || !private_key) return null;
    return {
      projectId: project_id,
      clientEmail: client_email,
      privateKey: private_key,
      tokenUri: typeof token_uri === 'string' && token_uri ? token_uri : DEFAULT_TOKEN_URI,
    };
  } catch {
    return null;
  }
}

/** FCM data values must be strings, and FCM rejects a few reserved keys. */
export function fcmData(data: Record<string, unknown>, type: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) continue;
    if (key === 'from' || key === 'message_type' || key.startsWith('google') || key.startsWith('gcm')) continue;
    out[key] = typeof value === 'string' ? value : JSON.stringify(value);
  }
  out.type = type;
  return out;
}

export function buildFcmMessage(token: string, n: FcmNotification) {
  return {
    message: {
      token,
      notification: { title: n.title, body: n.body },
      data: fcmData(n.data, n.type),
      android: {
        priority: 'HIGH',
        ttl: `${Math.max(0, Math.floor(n.ttlSeconds))}s`,
        // `tag` replaces an earlier notification in the tray, like apns-collapse-id.
        notification: { tag: n.collapseId, channel_id: 'default', sound: 'default' },
      },
    },
  };
}

/** FCM's error code from an error response body, e.g. UNREGISTERED. */
export function fcmErrorReason(status: number, bodyText: string): string | null {
  if (status === 200) return null;
  try {
    const error = JSON.parse(bodyText)?.error;
    const detail = Array.isArray(error?.details)
      ? error.details.find((d: { errorCode?: unknown }) => typeof d?.errorCode === 'string')
      : null;
    if (detail) return detail.errorCode;
    return typeof error?.status === 'string' ? error.status : null;
  } catch {
    return null;
  }
}

/**
 * Only UNREGISTERED. INVALID_ARGUMENT or SENDER_ID_MISMATCH can mean our payload or
 * Firebase project is wrong, and must not wipe good tokens.
 */
export function isDeadFcmReason(reason: string | null): boolean {
  return reason === 'UNREGISTERED';
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/** RS256 JWT that Google exchanges for an access token. */
export async function signServiceAccountJwt(account: ServiceAccount, nowSeconds: number): Promise<string> {
  const encoder = new TextEncoder();
  const header = base64Url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = base64Url(encoder.encode(JSON.stringify({
    iss: account.clientEmail,
    scope: SCOPE,
    aud: account.tokenUri,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  })));
  const pem = account.privateKey.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(`${header}.${claims}`));
  return `${header}.${claims}.${base64Url(new Uint8Array(signature))}`;
}

async function accessToken(account: ServiceAccount, fetchImpl: typeof fetch): Promise<string> {
  const assertion = await signServiceAccountJwt(account, Math.floor(Date.now() / 1000));
  const res = await fetchImpl(account.tokenUri, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
  });
  if (!res.ok) throw new Error(`FCM auth failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  if (typeof json?.access_token !== 'string') throw new Error('FCM auth failed: no access_token');
  return json.access_token;
}

/** Never throws: a failure is a result per target, so iPhone delivery is unaffected. */
export async function sendFcm(
  account: ServiceAccount,
  targets: { profileId: string; token: string }[],
  notification: FcmNotification,
  fetchImpl: typeof fetch = fetch,
): Promise<FcmResult[]> {
  if (targets.length === 0) return [];
  const base = (t: { profileId: string; token: string }) => ({
    profileId: t.profileId,
    token: t.token,
    tokenTail: t.token.slice(-8),
  });
  const failure = (t: { profileId: string; token: string }, err: unknown): FcmResult => ({
    ...base(t), status: 0, reason: null, error: String(err), dead: false,
  });

  let bearer: string;
  try {
    bearer = await accessToken(account, fetchImpl);
  } catch (err) {
    return targets.map((t) => failure(t, err));
  }

  const url = `https://fcm.googleapis.com/v1/projects/${account.projectId}/messages:send`;
  return Promise.all(
    targets.map(async (t) => {
      try {
        const res = await fetchImpl(url, {
          method: 'POST',
          headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
          body: JSON.stringify(buildFcmMessage(t.token, notification)),
        });
        const text = res.status !== 200 ? await res.text() : '';
        const reason = fcmErrorReason(res.status, text);
        return { ...base(t), status: res.status, reason, error: text || undefined, dead: isDeadFcmReason(reason) };
      } catch (err) {
        return failure(t, err);
      }
    }),
  );
}
