import { supabase, supabaseUrl } from "../supabase.js";

/**
 * Extract an uploaded game cover's Storage path.
 * Ignore external URLs and URLs from other environments.
 */
export function getGameCoverPath(coverUrl) {
  if (!coverUrl) return null;

  const bucketPath = "/storage/v1/object/public/game-covers/";

  try {
    const url = new URL(coverUrl);

    if (
      url.origin !== new URL(supabaseUrl).origin ||
      !url.pathname.startsWith(bucketPath)
    ) {
      return null;
    }

    return decodeURIComponent(url.pathname.slice(bucketPath.length)) || null;
  } catch {
    return null;
  }
}

/**
 * Delete an uploaded cover belonging to the current user.
 */
export async function deleteGameCover(coverUrl) {
  const filePath = getGameCoverPath(coverUrl);

  if (!filePath) return;

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("You must be signed in to delete a cover.");
  }

  if (!filePath.startsWith(`${user.id}/`)) {
    return;
  }

  // Preserve covers still referenced by another visible game.
  const { data: references, error: referenceError } = await supabase
    .from("games")
    .select("id")
    .eq("user_id", user.id)
    .eq("cover_url", coverUrl)
    .limit(1);

  if (referenceError) throw referenceError;

  if (references?.length) return;

  const { error } = await supabase.storage
    .from("game-covers")
    .remove([filePath]);

  if (error) throw error;
}

/**
 * Delete a memory image belonging to the current user
 * and the specified game.
 */
export async function deleteMemoryImage(imagePath, gameId) {
  if (!imagePath) return;

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("You must be signed in to delete a memory image.");
  }

  if (!imagePath.startsWith(`${user.id}/${gameId}/`)) {
    return;
  }

  const { data: references, error: referenceError } = await supabase
    .from("game_memories")
    .select("id")
    .eq("user_id", user.id)
    .eq("image_path", imagePath)
    .limit(1);

  if (referenceError) throw referenceError;

  if (references?.length) return;

  const { error } = await supabase.storage
    .from("memory-images")
    .remove([imagePath]);

  if (error) throw error;
}
