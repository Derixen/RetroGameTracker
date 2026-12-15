import { supabase } from "../supabase.js";

export async function getGameCollection(gameId) {
  const { data, error } = await supabase
    .from("game_collection_items")
    .select("*")
    .eq("game_id", gameId)
    .order("created_at", { ascending: true });

  if (error) throw error;

  return data ?? [];
}

export async function addCollectionItem(gameId, item) {
  const { data, error } = await supabase
    .from("game_collection_items")
    .insert({
      ...getCollectionFields(item),
      game_id: gameId,
    })
    .select()
    .single();

  if (error) throw error;

  return data;
}

export async function updateCollectionItem(gameId, itemId, item) {
  const { data, error } = await supabase
    .from("game_collection_items")
    .update(getCollectionFields(item))
    .eq("game_id", gameId)
    .eq("id", itemId)
    .select()
    .single();

  if (error) throw error;

  return data;
}

export async function deleteCollectionItem(gameId, itemId) {
  const { error } = await supabase
    .from("game_collection_items")
    .delete()
    .eq("game_id", gameId)
    .eq("id", itemId)
    .select("id")
    .single();

  if (error) throw error;
}

function getCollectionFields(item) {
  return {
    edition: item.edition?.trim() || null,
    ownership: item.ownership || "owned",
    format: item.format || null,
    completeness: item.completeness || null,
    condition: item.condition || null,
    region: item.region || null,
    purchase_date: item.purchase_date || null,
    purchase_price: item.purchase_price ?? null,
    purchase_currency: item.purchase_currency || null,
    purchased_from: item.purchased_from?.trim() || null,
    notes: item.notes?.trim() || null,
  };
}
