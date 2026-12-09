export interface LiveLocationData {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  placeName: string | null;
  status: string;
  updatedAt: string | null;
}

export async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}`,
      {
        headers: {
          Accept: "application/json",
        },
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return (
      data.display_name ||
      data.address?.road ||
      data.address?.suburb ||
      data.address?.city ||
      null
    );
  } catch {
    return null;
  }
}