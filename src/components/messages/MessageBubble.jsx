import Avatar from "../Avatar";
import { Refresh } from "../Icons";

function timeLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function MessageBubble({
  message,
  isOwn,
  senderName,
  senderAvatar,
  showAvatar = true,
  onRetry,
}) {
  const sending = message.status === "sending";
  const failed = message.status === "failed";

  return (
    <div
      className={`flex items-end gap-2 ${
        isOwn ? "justify-end" : "justify-start"
      }`}
    >
      {!isOwn ? (
        <span className="size-8 shrink-0" aria-hidden="true">
          {showAvatar ? (
            <Avatar
              src={senderAvatar}
              name={senderName}
              className="size-8 rounded-[0.75rem]"
              textClassName="text-[10px]"
            />
          ) : null}
        </span>
      ) : null}

      <div
        className={`flex max-w-[82%] flex-col sm:max-w-[76%] ${
          isOwn ? "items-end" : "items-start"
        }`}
      >
        <div
          className={
            isOwn
              ? `rounded-[1.25rem] rounded-br-md bg-[linear-gradient(115deg,#c14e7d_0%,#a25ba8_55%,#7d63cf_100%)] px-3.5 py-2.5 text-white shadow-[0_16px_34px_-20px_rgba(146,74,138,0.8)] ${
                  sending ? "opacity-70" : ""
                }`
              : `rounded-[1.25rem] rounded-bl-md border border-white/80 bg-white/75 px-3.5 py-2.5 text-plum-800 shadow-[0_16px_34px_-26px_rgba(61,32,71,0.7)] ${
                  sending ? "opacity-70" : ""
                }`
          }
        >
          <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed [overflow-wrap:anywhere]">
            {message.body}
          </p>
        </div>

        <p
          className={`mt-1 flex items-center gap-1.5 px-1 text-[10px] ${
            failed ? "text-blush-600" : "text-plum-400"
          }`}
        >
          {failed ? (
            <>
              <span>Not sent</span>
              {onRetry ? (
                <button
                  type="button"
                  onClick={() => onRetry(message)}
                  title={message.error || "Try sending this message again."}
                  className="inline-flex items-center gap-1 rounded-full font-medium underline decoration-blush-300 underline-offset-2 transition-colors hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
                >
                  <Refresh className="size-3" />
                  Retry
                </button>
              ) : null}
            </>
          ) : sending ? (
            <span>Sending…</span>
          ) : (
            <time dateTime={message.createdAt}>
              {timeLabel(message.createdAt)}
            </time>
          )}
        </p>
      </div>
    </div>
  );
}
