import { supabase } from "../supabase.js";

export async function getOnThisDay(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  const { data, error } = await supabase
    .from("gaming_history_events")
    .select(
      "id, event_date, event_type, title, platform, region, descriptions, image_url, source_url",
    )
    .eq("is_published", true)
    .order("event_date", { ascending: true });

  if (error) throw error;

  return (data ?? []).filter(
    (event) => event.event_date.slice(5) === `${month}-${day}`,
  );
}
