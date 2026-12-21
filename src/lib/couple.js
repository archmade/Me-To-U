import { supabase } from "./supabase";

export function mapCoupleRow(row) {
  if (!row) return null;

  let members = row.members ?? [];
  if (typeof members === "string") {
    try {
      members = JSON.parse(members);
    } catch {
      members = [];
    }
  }

  return {
    id: row.couple_id,
    name: row.space_name,
    role: row.my_role,
    memberCount: Number(row.member_count) || 0,
    members: Array.isArray(members) ? members : [],
    createdAt: row.created_at,
  };
}

export async function fetchCoupleState() {
  const { data, error } = await supabase.rpc("get_my_couple");
  if (error) throw error;

  const row = Array.isArray(data) ? data[0] : data;
  return mapCoupleRow(row);
}

/**
 * Where an authenticated person should land after signing in.
 * - No space yet: onboarding (profile setup, then create a space).
 * - One member: onboarding's invitation/waiting step.
 * - Two members: their private messages.
 */
export function postAuthDestination(couple) {
  if (couple && Number(couple.memberCount) >= 2) return "/messages";
  return "/onboarding";
}

export async function createCoupleSpace(name) {
  const { data, error } = await supabase.rpc("create_couple_space", {
    p_name: name?.trim() || null,
  });

  if (error) throw error;
  return data;
}

export async function createCoupleInvitation(coupleId, expiresInHours = 24) {
  const { data, error } = await supabase.rpc("create_couple_invitation", {
    p_couple_id: coupleId,
    p_expires_in_hours: expiresInHours,
  });

  if (error) throw error;

  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.token) throw new Error("M2U_INVITE_CREATE_FAILED");

  return {
    id: row.invitation_id,
    token: row.token,
    expiresAt: row.expires_at,
  };
}

export async function previewInvitation(token) {
  const { data, error } = await supabase.rpc("get_invitation_preview", {
    p_token: token,
  });

  if (error) throw error;

  const row = Array.isArray(data) ? data[0] : data;

  return {
    status: row?.status || "invalid",
    spaceName: row?.space_name || "",
    inviterName: row?.inviter_name || "",
    expiresAt: row?.expires_at || null,
    coupleId: row?.couple_id || null,
  };
}

export async function acceptInvitation(token) {
  const { data, error } = await supabase.rpc("accept_couple_invitation", {
    p_token: token,
  });

  if (error) throw error;

  const row = Array.isArray(data) ? data[0] : data;
  return {
    coupleId: row?.couple_id || null,
    status: row?.status || "joined",
  };
}

const MESSAGES = [
  [
    "m2u_invite_expired",
    "This invitation has expired. Ask your partner to share a fresh link.",
  ],
  [
    "m2u_invite_used",
    "This invitation has already been used. Each link only works once.",
  ],
  [
    "m2u_invite_revoked",
    "This invitation was replaced or cancelled. Ask your partner for a new one.",
  ],
  [
    "m2u_invite_invalid",
    "This invitation link isn't valid. Please ask your partner to send a new one.",
  ],
  [
    "m2u_space_full",
    "This couple space already has its two people. Nothing else can be added.",
  ],
  [
    "m2u_already_in_couple",
    "You're already part of a couple space. A person can only belong to one.",
  ],
  [
    "m2u_not_member",
    "Only someone inside this couple space can do that.",
  ],
  [
    "m2u_not_authenticated",
    "Please sign in first, then try again.",
  ],
];

export function coupleErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  if (!error) return fallback;

  const raw = `${error.code || ""} ${error.message || ""}`.toLowerCase();

  // PostgREST returns PGRST202/PGRST205 when a function or table is missing.
  // Point the developer at the migration instead of showing a schema-cache
  // message as if it were a network failure.
  if (
    raw.includes("pgrst202") ||
    raw.includes("pgrst205") ||
    raw.includes("schema cache") ||
    raw.includes("could not find the function") ||
    raw.includes("could not find the table")
  ) {
    return "The database setup is incomplete. Apply supabase/schema.sql and supabase/onboarding.sql in the Supabase SQL Editor, then try again.";
  }

  for (const [needle, message] of MESSAGES) {
    if (raw.includes(needle)) return message;
  }

  if (raw.includes("failed to fetch") || raw.includes("network")) {
    return "We couldn't reach the server. Check your connection and try again.";
  }

  return error.message || fallback;
}

export function invitationTone(status) {
  if (status === "valid") return "success";
  if (status === "used") return "info";
  return "error";
}
