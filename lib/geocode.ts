/**
 * Reverse geocoding with the Google Geocoding API (same key the app already uses).
 * Returns a short place name such as "Indiranagar, Bengaluru", or null.
 */
export async function reverseGeocodeGoogle(lat: number, lng: number): Promise<string | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  try {
    const url =
      `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}` +
      `&result_type=neighborhood|sublocality|locality&key=${encodeURIComponent(key)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status !== "OK" || !Array.isArray(data.results) || data.results.length === 0) return null;

    const components: Array<{ long_name: string; types: string[] }> = data.results[0].address_components ?? [];
    const find = (type: string) => components.find((c) => c.types.includes(type))?.long_name;
    const area = find("neighborhood") || find("sublocality_level_1") || find("sublocality");
    const city = find("locality") || find("administrative_area_level_2");
    const name = [area, city].filter(Boolean).join(", ");
    return name || data.results[0].formatted_address?.split(",").slice(0, 2).join(",").trim() || null;
  } catch (err) {
    console.error("[geocode] Google reverse geocode failed:", err);
    return null;
  }
}
