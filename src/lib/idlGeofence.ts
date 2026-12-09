export const IDL_CENTER_LAT =6.917211 ; // Google Maps Latitude එක මෙතනට දාන්න
export const IDL_CENTER_LNG =79.979820 ; // Google Maps Longitude එක මෙතනට දාන්න
export const IDL_MAX_RADIUS_METERS = 1000; // IDL වටේට ඉඩ දෙන meters ගණන

export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadius = 6371000;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadius * c);
}

export function checkInsideIdl(
  latitude: number | null | undefined,
  longitude: number | null | undefined
): { inside: boolean; distanceMeters: number | null; reason?: string } {
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return {
      inside: false,
      distanceMeters: null,
      reason: "IDL ඇතුළේ බව තහවුරු කරන්න GPS location අවශ්‍යයි.",
    };
  }

  const distanceMeters = calculateDistanceMeters(
    latitude,
    longitude,
    IDL_CENTER_LAT,
    IDL_CENTER_LNG
  );

  if (distanceMeters > IDL_MAX_RADIUS_METERS) {
    return {
      inside: false,
      distanceMeters,
      reason: `ඔබ IDL එකෙන් පිටත ඉන්නවා (${distanceMeters}m දුරින්; උපරිම ${IDL_MAX_RADIUS_METERS}m).`,
    };
  }

  return { inside: true, distanceMeters };
}