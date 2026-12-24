import { supabase } from "./supabase";

export const MESSAGE_MAX_LENGTH = 2000;
export const MESSAGE_PAGE_SIZE = 30;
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
  if ("reactions" in row) {
    mapped.reactions = normalizeReactions(row.reactions);
  }
  if ("partner_read_at" in row || "partnerReadAt" in row) {
    mapped.partnerReadAt = row.partner_read_at ?? row.partnerReadAt ?? null;
  }

  return mapped;
}

export function validateMessageBody(value) {
  const body = (value ?? "").trim();

  if (!body) return "Write a few words first.";
  if (body.length > MESSAGE_MAX_LENGTH) {
    return `Keep it to ${MESSAGE_MAX_LENGTH.toLocaleString()} characters or fewer.`;
  }

  return "";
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
  replyToId = null
) {
  const { data, error } = await supabase.rpc("send_couple_message", {
    p_couple_id: coupleId,
    p_body: body,
    p_client_id: clientId,
    p_reply_to_id: replyToId,
  });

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
];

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
    return "Private messaging isn't set up yet. Apply supabase/messaging.sql in the Supabase SQL Editor, then try again.";
  }

  for (const [needle, message] of ERROR_MESSAGES) {
    if (raw.includes(needle)) return message;
  }

  if (raw.includes("failed to fetch") || raw.includes("network")) {
    return "We couldn't reach the server. Check your connection and try again.";
  }

  return error.message || fallback;
}
