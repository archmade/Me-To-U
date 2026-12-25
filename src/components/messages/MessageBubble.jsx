import { useState } from "react";
import Avatar from "../Avatar";
import { Camera, Close, Pencil, Refresh, Reply, Smile, Trash } from "../Icons";
import MessagePhoto from "./MessagePhoto";
import {
  MESSAGE_MAX_LENGTH,
  MESSAGE_REACTIONS,
  validateMessageBody,
} from "../../lib/messages";

function timeLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

const actionButton =
  "grid size-6 place-items-center rounded-full transition-colors hover:bg-white/70 hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400";

export default function MessageBubble({
  message,
  isOwn,
  senderName,
  senderAvatar,
  showAvatar = true,
  onRetry,
  onReply,
  onEdit,
  onDelete,
  onReact,
  partnerName,
  currentUserId,
  canAct = true,
}) {
  const sending = message.status === "sending";
  const failed = message.status === "failed";
  const isServer = !String(message.id).startsWith("pending:");
  const canManage = isServer && !sending && !failed && canAct;

  const [pickerOpen, setPickerOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [editError, setEditError] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const edited = Boolean(message.editedAt);
  const createdMs = Date.parse(message.createdAt);
  const readMs = Date.parse(message.partnerReadAt || "");
  const isRead =
    isOwn &&
    isServer &&
    !Number.isNaN(createdMs) &&
    !Number.isNaN(readMs) &&
    createdMs <= readMs;
  const isDelivered = isOwn && isServer && Boolean(message.deliveredAt);
  const receiptLabel = isRead ? "Read" : isDelivered ? "Delivered" : "Sent";

  const reactions = Array.isArray(message.reactions) ? message.reactions : [];
  const replyAuthor =
    message.replyToSenderId === currentUserId
      ? "You"
      : message.replyToSenderId
        ? partnerName || senderName
        : "A message";

  async function saveEdit() {
    const validation = validateMessageBody(draft, {
      allowEmpty: Boolean(message.photoPath),
    });
    if (validation) {
      setEditError(validation);
      return;
    }

    setEditError("");
    setEditBusy(true);
    const result = await onEdit?.(message, draft.trim());
    setEditBusy(false);

    if (result?.ok) {
      setEditing(false);
    } else {
      setEditError(result?.error || "That message couldn't be edited.");
    }
  }

  async function handleDelete() {
    setDeleteBusy(true);
    await onDelete?.(message);
    setDeleteBusy(false);
    setConfirmDelete(false);
  }

  function startEdit() {
    setDraft(message.body);
    setEditError("");
    setEditing(true);
    setPickerOpen(false);
  }

  return (
    <div className={`group flex items-end gap-2 ${isOwn ? "justify-end" : "justify-start"}`}>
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
        {editing ? (
          <div className="w-full min-w-[min(18rem,70vw)] rounded-[1.25rem] border border-blush-200 bg-white/95 p-2.5 shadow-[0_16px_34px_-24px_rgba(61,32,71,0.7)]">
            <textarea
              value={draft}
              rows={1}
              maxLength={MESSAGE_MAX_LENGTH}
              autoFocus
              aria-label={message.photoPath ? "Edit photo caption" : "Edit your message"}
              placeholder={message.photoPath ? "Add a caption (optional)…" : undefined}
              onChange={(event) => {
                setDraft(event.target.value);
                if (editError) setEditError("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setEditing(false);
                } else if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent?.isComposing
                ) {
                  event.preventDefault();
                  saveEdit();
                }
              }}
              className="min-h-[2.5rem] max-h-[8rem] w-full resize-none rounded-xl border border-white/80 bg-white/80 px-3 py-2 text-[13px] leading-relaxed text-plum-800 outline-none transition focus:border-blush-300 focus:ring-2 focus:ring-lilac-200/70"
            />
            {editError ? (
              <p role="alert" className="mt-1 px-1 text-[11px] text-blush-600">
                {editError}
              </p>
            ) : null}
            <div className="mt-1.5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-full px-2.5 py-1 text-[11px] font-medium text-plum-500 transition-colors hover:bg-white/70 hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEdit}
                disabled={
                  editBusy || (!message.photoPath && !draft.trim())
                }
                className="rounded-full bg-[linear-gradient(115deg,#c14e7d_0%,#a25ba8_55%,#7d63cf_100%)] px-3 py-1 text-[11px] font-medium text-white shadow-sm transition hover:brightness-105 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
              >
                Save
              </button>
            </div>
          </div>
        ) : (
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
            {message.replyToId || message.replyToDeleted ? (
              <div
                className={`mb-2 border-l-2 pl-2.5 text-[11px] leading-snug ${
                  isOwn
                    ? "border-white/45 text-white/85"
                    : "border-blush-300 text-plum-500"
                }`}
              >
                <p className="font-medium">{replyAuthor}</p>
                <p className="flex items-center gap-1 truncate [overflow-wrap:anywhere]">
                  {message.replyToDeleted ? (
                    "Original message deleted"
                  ) : (
                    <>
                      {message.replyToHasPhoto ? (
                        <Camera className="size-3 shrink-0 opacity-80" />
                      ) : null}
                      <span className="truncate">
                        {message.replyToBody ||
                          (message.replyToHasPhoto ? "Photo" : "Quoted message")}
                      </span>
                    </>
                  )}
                </p>
              </div>
            ) : null}

            {message.photoPath ? (
              <MessagePhoto message={message} isOwn={isOwn} />
            ) : null}

            {message.body ? (
              <p
                className={`whitespace-pre-wrap break-words text-[13px] leading-relaxed [overflow-wrap:anywhere] ${
                  message.photoPath ? "mt-2" : ""
                }`}
              >
                {message.body}
              </p>
            ) : null}
          </div>
        )}

        {reactions.length > 0 && !editing ? (
          <div
            className={`mt-1 flex flex-wrap gap-1 ${
              isOwn ? "justify-end" : "justify-start"
            }`}
          >
            {reactions.map((reaction) => (
              <button
                key={reaction.emoji}
                type="button"
                disabled={!canManage}
                onClick={() => onReact?.(message, reaction.emoji)}
                aria-label={`${reaction.emoji} ${reaction.count}${
                  reaction.mine ? ", your reaction" : ""
                }`}
                aria-pressed={Boolean(reaction.mine)}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 disabled:cursor-default ${
                  reaction.mine
                    ? "border-blush-300 bg-blush-100/90 text-plum-900"
                    : "border-white/80 bg-white/75 text-plum-700 hover:border-blush-300"
                }`}
              >
                <span>{reaction.emoji}</span>
                <span>{reaction.count}</span>
              </button>
            ))}
          </div>
        ) : null}

        {!editing ? (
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
              <>
                <time dateTime={message.createdAt}>
                  {timeLabel(message.createdAt)}
                </time>
                {edited ? <span>· edited</span> : null}
                {isOwn ? (
                  <span className={isRead ? "text-blush-500" : ""}>
                    · {receiptLabel}
                  </span>
                ) : null}
              </>
            )}
          </p>
        ) : null}

        {canManage && !editing ? (
          <div
            className={`mt-1 flex items-center gap-0.5 text-plum-400 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100 ${
              isOwn ? "justify-end" : "justify-start"
            }`}
          >
            <button
              type="button"
              onClick={() => onReply?.(message)}
              title="Reply"
              aria-label="Reply to message"
              className={actionButton}
            >
              <Reply className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPickerOpen((open) => !open)}
              title="React with an emoji"
              aria-label="React with an emoji"
              aria-expanded={pickerOpen}
              className={actionButton}
            >
              <Smile className="size-3.5" />
            </button>
            {isOwn ? (
              <>
                <button
                  type="button"
                  onClick={startEdit}
                  title="Edit"
                  aria-label="Edit message"
                  className={actionButton}
                >
                  <Pencil className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  title="Delete"
                  aria-label="Delete message"
                  className={actionButton}
                >
                  <Trash className="size-3.5" />
                </button>
              </>
            ) : null}
          </div>
        ) : null}

        {pickerOpen && canManage ? (
          <div
            className={`mt-1 flex flex-wrap items-center gap-0.5 rounded-2xl border border-white/80 bg-white/90 p-1 shadow-[0_12px_28px_-18px_rgba(61,32,71,0.8)] backdrop-blur-md ${
              isOwn ? "self-end" : "self-start"
            }`}
          >
            {MESSAGE_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  setPickerOpen(false);
                  onReact?.(message, emoji);
                }}
                aria-label={`React with ${emoji}`}
                className="grid size-7 place-items-center rounded-full text-[15px] transition-colors hover:bg-blush-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
              >
                {emoji}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              aria-label="Close reactions"
              className="grid size-7 place-items-center rounded-full text-plum-400 transition-colors hover:bg-blush-50 hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
            >
              <Close className="size-3.5" />
            </button>
          </div>
        ) : null}

        {confirmDelete ? (
          <div
            className={`mt-1 flex items-center gap-2 rounded-full border border-blush-200 bg-white/90 px-3 py-1 text-[10.5px] text-plum-700 shadow-sm ${
              isOwn ? "self-end" : "self-start"
            }`}
          >
            <span>Delete this message?</span>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="font-medium text-plum-500 transition-colors hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleteBusy}
              onClick={handleDelete}
              className="font-medium text-blush-600 transition-colors hover:text-plum-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
            >
              Delete
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
