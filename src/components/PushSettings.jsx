import Button from "./Button";
import Notice from "./Notice";
import Spinner from "./Spinner";
import {
  Bell,
  Camera,
  Check,
  Feather,
  Gift,
  Lock,
  Message,
} from "./Icons";
import { useAuth } from "../lib/AuthContext";
import { usePushNotifications } from "../lib/usePushNotifications";

const CATEGORY_OPTIONS = [
  {
    key: "messages",
    label: "New messages",
    description: "A quiet heads-up when a text message arrives.",
    icon: Message,
  },
  {
    key: "photos",
    label: "Shared photos",
    description: "Know when a new photo is waiting for you.",
    icon: Camera,
  },
  {
    key: "gifts",
    label: "New gifts",
    description: "A little nudge when a gift arrives in your space.",
    icon: Gift,
  },
  {
    key: "letters",
    label: "Love letters",
    description: "Be told when a new letter reaches you.",
    icon: Feather,
  },
];

function statusBadge(push) {
  if (push.loading) return { label: "Checking…", tone: "muted" };
  if (push.setupNeeded) return { label: "Setup needed", tone: "warn" };
  if (!push.supported) return { label: "Unavailable", tone: "muted" };
  if (!push.configured) return { label: "Not configured", tone: "muted" };
  if (push.permission === "denied") return { label: "Blocked", tone: "warn" };
  if (push.subscribed && push.preferences.enabled) {
    return { label: "On", tone: "on" };
  }
  if (push.subscribed) return { label: "Paused", tone: "muted" };
  return { label: "Off", tone: "muted" };
}

function badgeClass(tone) {
  if (tone === "on") {
    return "border-blush-200/80 bg-white/80 text-blush-600";
  }
  if (tone === "warn") {
    return "border-amber-200/70 bg-amber-50/70 text-amber-700";
  }
  return "border-white/80 bg-white/60 text-plum-500";
}

function PreferenceToggle({
  icon: Icon,
  label,
  description,
  checked,
  onChange,
  disabled = false,
}) {
  return (
    <div
      className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition-colors ${
        checked
          ? "border-blush-200/80 bg-white/70"
          : "border-white/75 bg-white/45"
      } ${disabled ? "opacity-60" : ""}`}
    >
      <span
        className={`grid size-8 shrink-0 place-items-center rounded-xl shadow-sm ring-1 ring-white ${
          checked
            ? "bg-gradient-to-br from-blush-100 to-lilac-100 text-blush-600"
            : "bg-white/70 text-plum-400"
        }`}
      >
        <Icon className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-medium text-plum-800">{label}</p>
        <p className="mt-0.5 text-[10.5px] leading-snug text-plum-400">
          {description}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange?.(!checked)}
        className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-[3px] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 disabled:cursor-wait ${
          checked
            ? "border-transparent bg-[linear-gradient(115deg,#c14e7d,#7d63cf)]"
            : "border-plum-900/10 bg-plum-900/10"
        }`}
      >
        <span
          aria-hidden="true"
          className={`block size-[1.125rem] shrink-0 rounded-full bg-white shadow-[0_1px_3px_rgba(43,32,51,0.3)] transition-transform duration-200 ${
            checked ? "translate-x-[1.125rem]" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

export default function PushSettings({ className = "" }) {
  const { user } = useAuth();
  const push = usePushNotifications(user?.id ?? null);
  const badge = statusBadge(push);
  const busy = Boolean(push.busy);
  const working = busy && !push.loading;

  return (
    <section
      aria-labelledby="push-settings-title"
      className={`rounded-2xl border border-white/80 bg-gradient-to-br from-blush-50/85 via-white/55 to-lilac-50/80 px-4 py-4 shadow-[0_18px_44px_-38px_rgba(61,32,71,0.65)] ${className}`}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/80 shadow-sm ring-1 ring-white">
          <Bell className="size-4 text-blush-500" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
            Private notifications
          </p>
          <h2
            id="push-settings-title"
            className="mt-0.5 text-[13px] font-medium text-plum-800"
          >
            Gentle nudges, never private details
          </h2>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-plum-500">
            Get a web notification when something new arrives from your person.
            Alerts only say what kind of thing arrived — never your words or
            photos.
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-medium ${badgeClass(badge.tone)}`}
        >
          {badge.label}
        </span>
      </div>

      <div className="mt-3.5 space-y-3">
        {push.loading ? (
          <p className="flex items-center gap-2 px-1 text-[11.5px] text-plum-400">
            <Spinner className="size-3.5" />
            Checking notification settings…
          </p>
        ) : null}

        {!push.loading && push.setupNeeded ? (
          <Notice tone="error">
            {push.error ||
              "Notifications aren't set up yet. Apply supabase/photos_pwa_push.sql in the Supabase SQL Editor, then try again."}
          </Notice>
        ) : null}

        {!push.loading && !push.setupNeeded && !push.supported ? (
          <Notice tone="info">
            Web Push isn't available in this browser. On iPhone or iPad, install
            Me To U to your Home Screen first (iOS 16.4 or later), then open it
            from there to enable notifications.
          </Notice>
        ) : null}

        {!push.loading && !push.setupNeeded && push.supported && !push.configured ? (
          <Notice tone="info">
            Notifications aren't configured for this build yet. Add
            VITE_VAPID_PUBLIC_KEY to the app's environment and rebuild.
          </Notice>
        ) : null}

        {!push.loading &&
        !push.setupNeeded &&
        push.supported &&
        push.configured &&
        push.permission === "denied" ? (
          <div className="rounded-2xl border border-white/80 bg-white/55 px-3.5 py-3">
            <p className="text-[12px] leading-relaxed text-plum-600">
              Notifications are blocked in this browser. Open this site's
              permission settings, allow notifications, then check again.
            </p>
            <Button
              type="button"
              variant="ghost"
              onClick={push.refresh}
              disabled={push.loading}
              className="mt-2.5 h-9 px-3.5 text-[11.5px]"
            >
              Check again
            </Button>
          </div>
        ) : null}

        {!push.loading &&
        !push.setupNeeded &&
        push.supported &&
        push.configured &&
        push.permission !== "denied" &&
        !push.subscribed ? (
          <div className="rounded-2xl border border-white/80 bg-white/55 px-3.5 py-3">
            <p className="text-[12px] leading-relaxed text-plum-600">
              {push.permission === "granted"
                ? "This device is ready to receive private alerts — connect it below."
                : "Your browser will ask for permission first. Nothing is sent without your say-so."}
            </p>
            <Button
              type="button"
              onClick={push.enable}
              disabled={busy}
              className="mt-2.5 h-10 px-4 text-[12px]"
            >
              {push.busy === "enabling" ? (
                <Spinner className="size-3.5" />
              ) : (
                <Bell className="size-3.5" />
              )}
              {push.busy === "enabling"
                ? "Enabling notifications…"
                : "Enable notifications"}
            </Button>
          </div>
        ) : null}

        {!push.loading &&
        !push.setupNeeded &&
        push.supported &&
        push.configured &&
        push.subscribed ? (
          <>
            <div className="flex flex-col gap-2.5 rounded-2xl border border-blush-200/70 bg-white/60 px-3.5 py-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blush-100 to-lilac-100 text-blush-600 ring-1 ring-white">
                  <Check className="size-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] font-medium text-plum-800">
                    {push.preferences.enabled
                      ? "On for this device"
                      : "Paused for this device"}
                  </p>
                  <p className="text-[10.5px] leading-snug text-plum-400">
                    {push.preferences.enabled
                      ? "Private alerts will appear here when something new arrives."
                      : "This device stays connected, but alerts are paused."}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={push.disable}
                disabled={busy}
                className="h-9 shrink-0 self-start px-3.5 text-[11.5px] sm:self-auto"
              >
                {push.busy === "disabling" ? (
                  <Spinner className="size-3" />
                ) : null}
                {push.busy === "disabling"
                  ? "Turning off…"
                  : "Turn off on this device"}
              </Button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-plum-400">
                  What to tell me about
                </p>
                {push.busy === "saving" ? (
                  <span className="flex items-center gap-1.5 text-[10px] text-plum-400">
                    <Spinner className="size-3" />
                    Saving…
                  </span>
                ) : null}
              </div>

              <PreferenceToggle
                icon={Bell}
                label="All notifications"
                description="Pause every alert without removing this device."
                checked={push.preferences.enabled}
                disabled={busy}
                onChange={(checked) => push.updatePreferences({ enabled: checked })}
              />

              <div className="grid gap-2">
                {CATEGORY_OPTIONS.map((option) => (
                  <PreferenceToggle
                    key={option.key}
                    icon={option.icon}
                    label={option.label}
                    description={option.description}
                    checked={Boolean(push.preferences[option.key])}
                    disabled={busy}
                    onChange={(checked) =>
                      push.updatePreferences({ [option.key]: checked })
                    }
                  />
                ))}
              </div>
            </div>
          </>
        ) : null}

        {!push.setupNeeded && push.error ? (
          <Notice tone="error">{push.error}</Notice>
        ) : null}

        {!push.setupNeeded && push.notice && !push.error ? (
          <p
            role="status"
            className="flex items-center gap-1.5 px-1 text-[11px] text-plum-500"
          >
            <Check className="size-3 shrink-0 text-blush-500" />
            {push.notice}
          </p>
        ) : null}

        <div className="flex items-start gap-2 border-t border-plum-900/[0.06] pt-3">
          <Lock className="mt-0.5 size-3.5 shrink-0 text-plum-400" />
          <p className="text-[10.5px] leading-relaxed text-plum-400">
            Push payloads are generic and privacy-friendly. Your message text,
            photos, gift notes, and letter words never travel in a notification,
            and only your signed-in browser subscriptions can receive them.
          </p>
        </div>
      </div>
    </section>
  );
}
