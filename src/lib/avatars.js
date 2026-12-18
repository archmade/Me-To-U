import { supabase } from "./supabase";

const MIME_TO_EXTENSION = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

export function validateAvatarFile(file) {
  if (!file) return "";

  if (!MIME_TO_EXTENSION[file.type]) {
    return "Please choose a JPG, PNG, or WebP image.";
  }

  if (file.size > MAX_AVATAR_BYTES) {
    return "Please choose an image smaller than 2 MB.";
  }

  return "";
}

export function isLocalOrRemoteImage(value) {
  return (
    typeof value === "string" &&
    (value.startsWith("blob:") ||
      value.startsWith("data:") ||
      value.startsWith("http://") ||
      value.startsWith("https://"))
  );
}

export async function uploadAvatar(userId, file) {
  if (!userId || !file) throw new Error("Missing avatar details.");

  const extension = MIME_TO_EXTENSION[file.type] || "jpg";
  const path = `${userId}/avatar-${Date.now()}.${extension}`;

  const { error } = await supabase.storage.from("avatars").upload(path, file, {
    cacheControl: "3600",
    contentType: file.type,
    upsert: false,
  });

  if (error) throw error;
  return path;
}

export async function removeAvatar(path) {
  if (!path || isLocalOrRemoteImage(path)) return;

  await supabase.storage.from("avatars").remove([path]);
}

const signedUrlCache = new Map();

export async function signedAvatarUrl(path, expiresIn = 3600) {
  if (!path) return "";
  if (isLocalOrRemoteImage(path)) return path;

  const cacheKey = `${path}:${expiresIn}`;
  const cached = signedUrlCache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.url;
  }

  const { data, error } = await supabase.storage
    .from("avatars")
    .createSignedUrl(path, expiresIn);

  if (error || !data?.signedUrl) return "";

  signedUrlCache.set(cacheKey, {
    url: data.signedUrl,
    expiresAt: Date.now() + expiresIn * 1000,
  });

  return data.signedUrl;
}

export function initialsFor(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "♥";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
