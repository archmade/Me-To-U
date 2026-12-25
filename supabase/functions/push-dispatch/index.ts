// Push notification dispatcher Edge Function
//
// Claims pending rows from public.couple_push_notifications with the service
// role, applies each recipient's saved preferences, encrypts a tiny generic
// payload for every active browser subscription, and sends it through the
// browser's push service using VAPID. Expired endpoints (404/410) are disabled
// so they stop being retried.
//
// Deploy with JWT verification disabled and authenticate the caller with the
// service role key or a dedicated PUSH_DISPATCH_SECRET:
//   npx supabase functions deploy push-dispatch \
//     --no-verify-jwt --project-ref <your-project-ref>
//
// Required function secrets:
//   VAPID_SUBJECT=mailto:you@example.com
//   VAPID_PUBLIC_KEY=<base64url uncompressed P-256 public key>
//   VAPID_PRIVATE_KEY=<base64url P-256 private scalar>
// Optional:
//   PUSH_DISPATCH_SECRET=<random shared secret>
//
// Invoke from a scheduled job / database webhook with:
//   Authorization: Bearer <service role key or PUSH_DISPATCH_SECRET>
//
// Privacy: payloads only contain a generic title, a generic line per feature,
// the in-app route, kind, and a dedupe tag. Never message text, photo contents,
// gift notes, letter text, or email addresses.

import {
  importVapid,
  sendWebPush,
  type ImportedVapid,
  type PushSendResult,
} from "./webpush.ts";

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PUSH_DISPATCH_SECRET = Deno.env.get("PUSH_DISPATCH_SECRET") ?? "";

const VAPID_SUBJECT = (Deno.env.get("VAPID_SUBJECT") ?? "").trim();
const VAPID_PUBLIC_KEY = (Deno.env.get("VAPID_PUBLIC_KEY") ?? "").trim();
const VAPID_PRIVATE_KEY = (Deno.env.get("VAPID_PRIVATE_KEY") ?? "").trim();

const BATCH_LIMIT = 50;
const MAX_ATTEMPTS = 5;

type NotificationKind = "message" | "photo" | "gift" | "letter";

type QueueRow = {
  id: string;
  couple_id: string;
  recipient_id: string;
  actor_id: string | null;
  kind: NotificationKind;
  target_id: string;
  attempts: number;
};

type SubscriptionRow = {
  id: string;
  user_id: string;
  couple_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  failure_count: number;
};

type PreferenceRow = {
  user_id: string;
  enabled: boolean;
  messages: boolean;
  photos: boolean;
  gifts: boolean;
  letters: boolean;
};

type MemberRow = {
  couple_id: string;
  user_id: string;
};

const COPY: Record<
  NotificationKind,
  { body: string; url: string; urgency: "normal" | "high" }
> = {
  message: {
    body: "You have a new private message.",
    url: "/messages",
    urgency: "high",
  },
  photo: {
    body: "A new photo was shared with you.",
    url: "/messages",
    urgency: "high",
  },
  gift: {
    body: "A gift is waiting for you in your private space.",
    url: "/gifts",
    urgency: "normal",
  },
  letter: {
    body: "A love letter has arrived for you.",
    url: "/gifts",
    urgency: "normal",
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function secureEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return difference === 0;
}

function isAuthorized(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return false;
  const token = header.slice(7).trim();
  if (!token) return false;

  if (SERVICE_ROLE_KEY && secureEqual(token, SERVICE_ROLE_KEY)) return true;
  if (PUSH_DISPATCH_SECRET && secureEqual(token, PUSH_DISPATCH_SECRET)) {
    return true;
  }
  return false;
}

function serviceHeaders(extra: Record<string, string> = {}) {
  return {
    apikey: SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    ...extra,
  };
}

async function restGet<T>(path: string): Promise<T> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: serviceHeaders({ Accept: "application/json" }),
  });
  if (!response.ok) {
    throw new Error(`rest_get_${response.status}`);
  }
  return (await response.json()) as T;
}

async function restPatch(path: string, body: unknown): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: "PATCH",
    headers: serviceHeaders({
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    }),
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`rest_patch_${response.status}`);
  }
}

async function claimBatch(): Promise<QueueRow[]> {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/rpc/m2u_claim_push_notifications`,
    {
      method: "POST",
      headers: serviceHeaders({
        "Content-Type": "application/json",
        Accept: "application/json",
      }),
      body: JSON.stringify({ p_limit: BATCH_LIMIT }),
    }
  );
  if (!response.ok) {
    throw new Error(`claim_${response.status}`);
  }
  const rows = (await response.json()) as QueueRow[];
  return Array.isArray(rows) ? rows : [];
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function uniqueUuids(values: string[]): string[] {
  return [...new Set(values.filter(isUuid))];
}

function inFilter(ids: string[]): string {
  return `in.(${ids.join(",")})`;
}

function preferenceAllows(
  preferences: PreferenceRow | undefined,
  kind: NotificationKind
): boolean {
  if (!preferences) return true;
  if (!preferences.enabled) return false;

  if (kind === "message") return Boolean(preferences.messages);
  if (kind === "photo") return Boolean(preferences.photos);
  if (kind === "gift") return Boolean(preferences.gifts);
  return Boolean(preferences.letters);
}

async function updateNotification(
  id: string,
  patch: Record<string, unknown>
): Promise<void> {
  await restPatch(
    `couple_push_notifications?id=eq.${encodeURIComponent(id)}`,
    patch
  );
}

async function recordSubscriptionResult(
  subscription: SubscriptionRow,
  result: PushSendResult,
  nowIso: string
): Promise<void> {
  const failures = Math.max(0, Number(subscription.failure_count) || 0) + 1;

  let patch: Record<string, unknown>;
  if (result.ok) {
    patch = {
      failure_count: 0,
      last_success_at: nowIso,
      updated_at: nowIso,
    };
  } else if (result.expired) {
    patch = {
      failure_count: failures,
      last_failure_at: nowIso,
      disabled_at: nowIso,
      updated_at: nowIso,
    };
  } else {
    patch = {
      failure_count: failures,
      last_failure_at: nowIso,
      updated_at: nowIso,
    };
  }

  await restPatch(
    `couple_push_subscriptions?id=eq.${encodeURIComponent(subscription.id)}`,
    patch
  );
}

function errorSummary(results: PushSendResult[]): string | null {
  const failed = results.filter((result) => !result.ok);
  if (failed.length === 0) return null;

  const codes = [
    ...new Set(
      failed.map((result) =>
        result.status ? `${result.status}` : result.error || "network"
      )
    ),
  ].slice(0, 5);
  return `delivery_failed:${codes.join(",")}`.slice(0, 240);
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    console.error("push-dispatch: missing Supabase environment");
    return jsonResponse({ error: "not_ready" }, 503);
  }

  if (!isAuthorized(request)) {
    return jsonResponse({ error: "forbidden" }, 403);
  }

  if (!VAPID_SUBJECT || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    console.error("push-dispatch: missing VAPID secrets");
    return jsonResponse({ error: "vapid_not_configured" }, 503);
  }

  let vapid: ImportedVapid;
  try {
    vapid = await importVapid({
      subject: VAPID_SUBJECT,
      publicKey: VAPID_PUBLIC_KEY,
      privateKey: VAPID_PRIVATE_KEY,
    });
  } catch (error) {
    console.error(
      "push-dispatch: invalid VAPID configuration",
      error instanceof Error ? error.message : "unknown"
    );
    return jsonResponse({ error: "vapid_invalid" }, 503);
  }

  let claimed: QueueRow[] = [];
  try {
    claimed = await claimBatch();
  } catch (error) {
    console.error(
      "push-dispatch: claim failed",
      error instanceof Error ? error.message : "unknown"
    );
    return jsonResponse({ error: "claim_failed" }, 500);
  }

  if (claimed.length === 0) {
    return jsonResponse({
      ok: true,
      claimed: 0,
      processed: 0,
      skipped: 0,
      sent: 0,
      retry: 0,
    });
  }

  const recipientIds = uniqueUuids(claimed.map((row) => row.recipient_id));

  let preferences: PreferenceRow[] = [];
  let subscriptions: SubscriptionRow[] = [];
  let memberships: MemberRow[] = [];
  try {
    const userIds = inFilter(recipientIds);
    [preferences, subscriptions, memberships] = await Promise.all([
      restGet<PreferenceRow[]>(
        `couple_push_preferences?select=user_id,enabled,messages,photos,gifts,letters&user_id=${userIds}`
      ),
      restGet<SubscriptionRow[]>(
        `couple_push_subscriptions?select=id,user_id,couple_id,endpoint,p256dh,auth,failure_count&disabled_at=is.null&user_id=${userIds}`
      ),
      restGet<MemberRow[]>(
        `couple_members?select=couple_id,user_id&user_id=${userIds}`
      ),
    ]);
  } catch (error) {
    console.error(
      "push-dispatch: lookup failed",
      error instanceof Error ? error.message : "unknown"
    );

    // Release the lease immediately so the next scheduled run can retry
    // without waiting for the five-minute claim timeout.
    const nowIso = new Date().toISOString();
    await Promise.allSettled(
      claimed.map((row) =>
        updateNotification(row.id, {
          claimed_at: null,
          last_error: "dispatch_lookup_failed",
          updated_at: nowIso,
        })
      )
    );
    return jsonResponse({ error: "lookup_failed" }, 500);
  }

  const preferencesByUser = new Map(
    preferences.map((row) => [row.user_id, row])
  );
  const membershipsByCoupleAndUser = new Set(
    memberships.map((row) => `${row.couple_id}:${row.user_id}`)
  );
  const subscriptionsByUser = new Map<string, SubscriptionRow[]>();
  for (const subscription of subscriptions) {
    const list = subscriptionsByUser.get(subscription.user_id) ?? [];
    list.push(subscription);
    subscriptionsByUser.set(subscription.user_id, list);
  }

  let processed = 0;
  let skipped = 0;
  let sent = 0;
  let retry = 0;

  for (const row of claimed) {
    const nowIso = new Date().toISOString();
    const copy = COPY[row.kind];

    try {
      // Defense in depth: the queue trigger already excludes self-actions,
      // removed members, and invalid kinds.
      if (
        !copy ||
        !isUuid(row.recipient_id) ||
        !isUuid(row.couple_id) ||
        row.recipient_id === row.actor_id ||
        !membershipsByCoupleAndUser.has(
          `${row.couple_id}:${row.recipient_id}`
        ) ||
        !preferenceAllows(preferencesByUser.get(row.recipient_id), row.kind)
      ) {
        await updateNotification(row.id, {
          processed_at: nowIso,
          last_error: null,
        });
        skipped += 1;
        continue;
      }

      const activeSubscriptions = (
        subscriptionsByUser.get(row.recipient_id) ?? []
      ).filter((subscription) => subscription.couple_id === row.couple_id);

      if (activeSubscriptions.length === 0) {
        await updateNotification(row.id, {
          processed_at: nowIso,
          last_error: null,
        });
        skipped += 1;
        continue;
      }

      const payload = JSON.stringify({
        title: "Me To U",
        body: copy.body,
        url: copy.url,
        kind: row.kind,
        tag: `m2u-${row.id}`,
      });

      const results = await Promise.all(
        activeSubscriptions.map(async (subscription) => {
          let result: PushSendResult;
          try {
            result = await sendWebPush(
              {
                endpoint: subscription.endpoint,
                p256dh: subscription.p256dh,
                auth: subscription.auth,
              },
              payload,
              vapid,
              { ttl: 3600, urgency: copy.urgency }
            );
          } catch (error) {
            result = {
              ok: false,
              status: 0,
              expired: false,
              error:
                error instanceof Error ? error.message : "delivery_error",
            };
          }

          try {
            await recordSubscriptionResult(subscription, result, nowIso);
          } catch (error) {
            console.error(
              "push-dispatch: subscription status update failed",
              error instanceof Error ? error.message : "unknown"
            );
          }
          return result;
        })
      );

      const successCount = results.filter((result) => result.ok).length;
      const transientFailures = results.filter(
        (result) => !result.ok && !result.expired && result.status !== 0
      ).length;
      const networkFailures = results.filter(
        (result) => !result.ok && !result.expired && result.status === 0
      ).length;
      const retryableFailures = transientFailures + networkFailures;
      const summary = errorSummary(results);

      sent += successCount;

      if (
        successCount === 0 &&
        retryableFailures > 0 &&
        Number(row.attempts) < MAX_ATTEMPTS
      ) {
        // Nothing reached a device this attempt; release the lease for a
        // later retry. The stable `tag` also replaces rather than duplicates
        // an in-flight notification if a crash caused a repeat.
        await updateNotification(row.id, {
          claimed_at: null,
          last_error: summary,
        });
        retry += 1;
      } else {
        const lastError =
          summary ??
          (successCount === 0 && results.every((result) => result.expired)
            ? "all_subscriptions_expired"
            : null);
        await updateNotification(row.id, {
          processed_at: nowIso,
          last_error: lastError,
        });
        processed += 1;
      }
    } catch (error) {
      console.error(
        "push-dispatch: notification failed",
        error instanceof Error ? error.message : "unknown"
      );
      const attempts = Number(row.attempts) || 0;
      const patch: Record<string, unknown> =
        attempts >= MAX_ATTEMPTS
          ? {
              processed_at: new Date().toISOString(),
              last_error: "dispatch_error_max_attempts",
            }
          : {
              claimed_at: null,
              last_error: "dispatch_error",
            };
      await updateNotification(row.id, patch).catch(() => {});
      if (attempts >= MAX_ATTEMPTS) processed += 1;
      else retry += 1;
    }
  }

  return jsonResponse({
    ok: true,
    claimed: claimed.length,
    processed,
    skipped,
    sent,
    retry,
  });
});
