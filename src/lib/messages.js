import { supabase } from "./supabase";

export const MESSAGE_MAX_LENGTH = 2000;
export const MESSAGE_PAGE_SIZE = 30;

export function mapMessageRow(row) {
  if (!row) return null;

  return {
    id: row.id,
    coupleId: row.couple_id,
    senderId: row.sender_id,
    body: row.body ?? "",
    clientId: row.client_id || null,
    createdAt: row.created_at,
    status: "sent",
  };
}

export function validateMessageBody(value) {
  const body = (value ?? "").trim();

  if (!body) return "Write a few words first.";
  if (body.length > MESSAGE_MAX_LENGTH) {
    return `Keep it to ${MESSAGE_MAX_LENGTH.toLocaleString()} characters or fewer.`;
  }

  return "";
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

export async function sendMessage(coupleId, body, clientId) {
  const { data, error } = await supabase.rpc("send_couple_message", {
    p_couple_id: coupleId,
    p_body: body,
    p_client_id: clientId,
  });

  if (error) throw error;

  const row = Array.isArray(data) ? data[0] : data;
  const message = mapMessageRow(row);
  if (!message?.id) throw new Error("M2U_MESSAGE_SEND_FAILED");

  return message;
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
  ["m2u_message_empty", "Write a few words first."],
  [
    "m2u_message_too_long",
    `That message is longer than ${MESSAGE_MAX_LENGTH.toLocaleString()} characters.`,
  ],
  ["m2u_message_conflict", "That message couldn't be sent. Please try again."],
  ["m2u_message_send_failed", "That message couldn't be sent. Please try again."],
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
