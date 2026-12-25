import { supabase } from "./supabase";

export const MESSAGE_MAX_LENGTH = 2000;
export const MESSAGE_PAGE_SIZE = 30;
export const MESSAGE_PHOTO_BUCKET = "message-photos";
export const MESSAGE_PHOTO_MAX_BYTES = 8 * 1024 * 1024;
export const MESSAGE_PHOTO_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
export const MESSAGE_PHOTO_ACCEPT = Object.keys(MESSAGE_PHOTO_TYPES).join(",");
export const MESSAGE_REACTIONS = [
  "❤️",
  "😍",
  "😂",
  "🥹",
  "✨",
  "💕",
  "👍",
  "😘",
];

function normalizeReactions(value) {
  let parsed = value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];

  return parsed
    .filter((item) => item && typeof item.emoji === "string")
    .map((item) => ({
      emoji: item.emoji,
      count: Number(item.count) || 0,
      mine: Boolean(item.mine),
    }))
    .filter((item) => item.count > 0)
    .sort((a, b) => a.emoji.localeCompare(b.emoji));
}

export function mapMessageRow(row) {
  if (!row) return null;

  const mapped = {
    id: row.id,
    coupleId: row.couple_id ?? row.coupleId,
    senderId: row.sender_id ?? row.senderId,
    body: row.body ?? "",
    photoPath: row.photo_path ?? row.photoPath ?? null,
    photoMime: row.photo_mime ?? row.photoMime ?? null,
    photoSize:
      row.photo_size === null || row.photo_size === undefined
        ? (row.photoSize ?? null)
        : Number(row.photo_size ?? row.photoSize),
    clientId: row.client_id ?? row.clientId ?? null,
    createdAt: row.created_at ?? row.createdAt,
    status: "sent",
    editedAt: row.edited_at ?? row.editedAt ?? null,
    deliveredAt: row.delivered_at ?? row.deliveredAt ?? null,
  };

  // Realtime rows come straight from couple_messages and do not carry the
  // joined reply snapshot or aggregated reactions, so only set the fields
  // actually present on the row.
  if ("reply_to_id" in row || "replyToId" in row) {
    mapped.replyToId = row.reply_to_id ?? row.replyToId ?? null;
  }
  if ("reply_to_sender_id" in row || "replyToSenderId" in row) {
    mapped.replyToSenderId = row.reply_to_sender_id ?? row.replyToSenderId ?? null;
  }
  if ("reply_to_body" in row || "replyToBody" in row) {
    mapped.replyToBody = row.reply_to_body ?? row.replyToBody ?? null;
  }
  if ("reply_to_deleted" in row || "replyToDeleted" in row) {
    mapped.replyToDeleted = Boolean(row.reply_to_deleted ?? row.replyToDeleted);
  }
  if ("reply_to_has_photo" in row || "replyToHasPhoto" in row) {
    mapped.replyToHasPhoto = Boolean(
      row.reply_to_has_photo ?? row.replyToHasPhoto
    );
  }
  if ("reactions" in row) {
    mapped.reactions = normalizeReactions(row.reactions);
  }
  if ("partner_read_at" in row || "partnerReadAt" in row) {
    mapped.partnerReadAt = row.partner_read_at ?? row.partnerReadAt ?? null;
  }

  return mapped;
}

export function validateMessageBody(value, { allowEmpty = false } = {}) {
  const body = (value ?? "").trim();

  if (!body && !allowEmpty) return "Write a few words first.";
  if (body.length > MESSAGE_MAX_LENGTH) {
    return `Keep it to ${MESSAGE_MAX_LENGTH.toLocaleString()} characters or fewer.`;
  }

  return "";
}

export function messagePhotoExtension(mime) {
  return MESSAGE_PHOTO_TYPES[mime] || "";
}

export function validateMessagePhoto(file) {
  if (!file) return "";

  if (!MESSAGE_PHOTO_TYPES[file.type]) {
    return "Please choose a JPG, PNG, WebP, or GIF image.";
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return "That photo looks empty. Please choose another one.";
  }

  if (file.size > MESSAGE_PHOTO_MAX_BYTES) {
    return "Please choose a photo smaller than 8 MB.";
  }

  return "";
}

export function messagePhotoPath(coupleId, clientId, mime) {
  const extension = messagePhotoExtension(mime);
  if (!coupleId || !clientId || !extension) return "";
  return `${coupleId}/${clientId}.${extension}`;
}

function firstRow(data) {
  return Array.isArray(data) ? data[0] : data;
}

/**
 * Newest-first page of messages for one space. Passing the oldest message's
 * (createdAt, id) loads the page before it.
 */
export async function fetchMessages(
  coupleId,
  { beforeCreatedAt = null, beforeId = null, limit = MESSAGE_PAGE_SIZE } = {}
) {
  const { data, error } = await supabase.rpc("get_couple_messages", {
    p_couple_id: coupleId,
    p_before_created_at: beforeCreatedAt,
    p_before_id: beforeId,
    p_limit: limit,
  });

  if (error) throw error;

  const rows = Array.isArray(data) ? data : data ? [data] : [];
  return rows.map(mapMessageRow).filter(Boolean);
}

export async function sendMessage(
  coupleId,
  body,
  clientId,
  replyToId = null,
  photo = null
) {
  const params = {
    p_couple_id: coupleId,
    p_body: body,
    p_client_id: clientId,
    p_reply_to_id: replyToId,
  };

  if (photo) {
    params.p_photo_path = photo.path;
    params.p_photo_mime = photo.mime;
    params.p_photo_size = photo.size;
  }

  const { data, error } = await supabase.rpc("send_couple_message", params);

  if (error) throw error;

  const message = mapMessageRow(firstRow(data));
  if (!message?.id) throw new Error("M2U_MESSAGE_SEND_FAILED");

  return message;
}

export async function editMessage(messageId, body) {
  const { data, error } = await supabase.rpc("edit_couple_message", {
    p_message_id: messageId,
    p_body: body,
  });

  if (error) throw error;

  const message = mapMessageRow(firstRow(data));
  if (!message?.id) throw new Error("M2U_MESSAGE_NOT_FOUND");

  return message;
}

export async function deleteMessage(messageId) {
  const { error } = await supabase.rpc("delete_couple_message", {
    p_message_id: messageId,
  });

  if (error) throw error;
}

export async function toggleReaction(messageId, emoji) {
  const { data, error } = await supabase.rpc("toggle_couple_reaction", {
    p_message_id: messageId,
    p_emoji: emoji,
  });

  if (error) throw error;

  const rows = Array.isArray(data) ? data : data ? [data] : [];
  return rows
    .map((row) => ({
      emoji: row.emoji,
      count: Number(row.reaction_count) || 0,
      mine: Boolean(row.mine),
    }))
    .sort((a, b) => a.emoji.localeCompare(b.emoji));
}

export async function clearChat(coupleId) {
  const { error } = await supabase.rpc("clear_couple_messages", {
    p_couple_id: coupleId,
  });

  if (error) throw error;
}

export async function markDelivered(coupleId, messageIds) {
  const { error } = await supabase.rpc("mark_couple_messages_delivered", {
    p_couple_id: coupleId,
    p_message_ids: messageIds,
  });

  if (error) throw error;
}

export async function markRead(coupleId, upToMessageId) {
  const { error } = await supabase.rpc("mark_couple_messages_read", {
    p_couple_id: coupleId,
    p_up_to_message_id: upToMessageId,
  });

  if (error) throw error;
}

export function newClientId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  // RFC 4122 v4 fallback for older browsers without randomUUID.
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < 16; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
}

const ERROR_MESSAGES = [
  [
    "m2u_not_a_member",
    "Only the two people inside this space can read or send its messages.",
  ],
  ["m2u_not_authenticated", "Please sign in again to keep messaging."],
  [
    "m2u_partner_not_joined",
    "Your private messages open once your person joins the space.",
  ],
  [
    "m2u_space_membership_invalid",
    "This space's membership needs attention. Please reload and try again.",
  ],
  ["m2u_message_empty", "Write a few words first."],
  [
    "m2u_message_too_long",
    `That message is longer than ${MESSAGE_MAX_LENGTH.toLocaleString()} characters.`,
  ],
  ["m2u_message_conflict", "That message couldn't be sent. Please try again."],
  ["m2u_message_send_failed", "That message couldn't be sent. Please try again."],
  ["m2u_message_not_found", "That message is no longer available."],
  ["m2u_reply_invalid", "The message you replied to is no longer available."],
  ["m2u_reaction_invalid", "That reaction isn't available."],
  ["m2u_photo_invalid", "Please choose a JPG, PNG, WebP, or GIF image up to 8 MB."],
  ["m2u_photo_too_large", "That photo is larger than the 8 MB limit."],
  [
    "m2u_photo_upload_failed",
    "That photo couldn't finish uploading. Check your connection and try again.",
  ],
  [
    "m2u_photo_not_uploaded",
    "The photo didn't finish uploading. Tap Retry to send it again.",
  ],
];

function storageUploadError(status, payload) {
  const code =
    status === 413
      ? "M2U_PHOTO_TOO_LARGE"
      : status === 415
        ? "M2U_PHOTO_INVALID"
        : status === 401
          ? "M2U_NOT_AUTHENTICATED"
          : status === 403
            ? "M2U_NOT_A_MEMBER"
            : "M2U_PHOTO_UPLOAD_FAILED";
  const error = new Error(code);
  error.status = status;
  error.code = code;
  error.details = payload?.message || payload?.error || "";
  return error;
}

/**
 * Uploads a message photo with real upload progress. Supabase's storage-js
 * upload() uses fetch and cannot report progress, so this posts the same
 * multipart body to the Storage endpoint with XMLHttpRequest while keeping the
 * publishable key as the only credential embedded in the browser.
 */
export async function uploadMessagePhoto(
  coupleId,
  clientId,
  file,
  mime,
  onProgress
) {
  const path = messagePhotoPath(coupleId, clientId, mime);
  if (!path || !file) throw new Error("M2U_PHOTO_INVALID");

  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();
  if (sessionError || !session?.access_token) {
    throw new Error("M2U_NOT_AUTHENTICATED");
  }

  const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || "").replace(
    /\/+$/,
    ""
  );
  const apikey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
  if (!supabaseUrl || !apikey) throw new Error("M2U_PHOTO_UPLOAD_FAILED");

  const url = `${supabaseUrl}/storage/v1/object/${MESSAGE_PHOTO_BUCKET}/${path}`;
  const extension = messagePhotoExtension(mime) || "jpg";

  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", url, true);
    request.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
    request.setRequestHeader("apikey", apikey);
    request.setRequestHeader("x-upsert", "false");

    request.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return;
      onProgress?.(Math.min(0.99, event.loaded / event.total));
    };

    request.onerror = () => {
      reject(new Error("M2U_PHOTO_UPLOAD_FAILED"));
    };
    request.onabort = () => {
      reject(new Error("M2U_PHOTO_UPLOAD_FAILED"));
    };
    request.onload = () => {
      let payload = null;
      try {
        payload = JSON.parse(request.responseText || "null");
      } catch {
        payload = null;
      }

      if (request.status >= 200 && request.status < 300) {
        onProgress?.(1);
        resolve(path);
        return;
      }

      // A retry after a lost response can legitimately hit the same path for
      // this client id. The send RPC still verifies ownership and metadata.
      const duplicate =
        request.status === 409 || String(payload?.statusCode || "") === "409";
      if (duplicate) {
        onProgress?.(1);
        resolve(path);
        return;
      }

      reject(storageUploadError(request.status, payload));
    };

    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append("", file, file.name || `photo.${extension}`);
    request.send(form);
  });
}

export async function removeMessagePhotos(paths) {
  const unique = [...new Set((paths || []).filter(Boolean))];
  if (unique.length === 0) return;

  for (let index = 0; index < unique.length; index += 100) {
    const chunk = unique.slice(index, index + 100);
    const { error } = await supabase.storage
      .from(MESSAGE_PHOTO_BUCKET)
      .remove(chunk);
    if (error) throw error;
  }
}

export async function listCouplePhotoPaths(coupleId) {
  if (!coupleId) return [];

  const { data, error } = await supabase
    .from("couple_messages")
    .select("photo_path")
    .eq("couple_id", coupleId)
    .not("photo_path", "is", null);

  if (error) throw error;

  return (Array.isArray(data) ? data : [])
    .map((row) => row.photo_path)
    .filter(Boolean);
}

const signedPhotoCache = new Map();

export async function signedMessagePhotoUrl(
  path,
  expiresIn = 3600,
  { force = false } = {}
) {
  if (!path) return "";

  const cacheKey = `${path}:${expiresIn}`;
  const cached = signedPhotoCache.get(cacheKey);
  if (!force && cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.url;
  }

  const { data, error } = await supabase.storage
    .from(MESSAGE_PHOTO_BUCKET)
    .createSignedUrl(path, expiresIn);

  if (error || !data?.signedUrl) return "";

  signedPhotoCache.set(cacheKey, {
    url: data.signedUrl,
    expiresAt: Date.now() + expiresIn * 1000,
  });

  return data.signedUrl;
}

export function messageErrorMessage(
  error,
  fallback = "Something went wrong with your messages. Please try again."
) {
  if (!error) return fallback;

  const raw = `${error.code || ""} ${error.message || ""}`.toLowerCase();

  if (
    raw.includes("pgrst202") ||
    raw.includes("pgrst205") ||
    raw.includes("schema cache") ||
    raw.includes("could not find the function") ||
    raw.includes("could not find the table")
  ) {
    return "Private messaging isn't set up yet. Apply supabase/messaging.sql, then supabase/photos_pwa_push.sql in the Supabase SQL Editor, then try again.";
  }

  for (const [needle, message] of ERROR_MESSAGES) {
    if (raw.includes(needle)) return message;
  }

  if (raw.includes("failed to fetch") || raw.includes("network")) {
    return "We couldn't reach the server. Check your connection and try again.";
  }

  return error.message || fallback;
}
