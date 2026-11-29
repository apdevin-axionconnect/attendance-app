/**
 * Distance maths for the geofence.
 *
 * The phone uses this only to SHOW the distance and the Inside / Outside
 * badge. The decision that counts is made on the server by the SQL function
 * distance_m (db/schema.sql), because a phone's own answer can be faked.
 * Both use the same haversine formula, so they agree to well under a metre.
 */

const EARTH_RADIUS_M = 6_371_000;

/** Accuracy worse than this many metres is reported to the user as a weak signal. */
export const WEAK_SIGNAL_ACCURACY_M = 50;

export type Coordinates = {
  latitude: number;
  longitude: number;
};

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance in metres between two GPS points (haversine formula). */
export function distanceInMetres(from: Coordinates, to: Coordinates): number {
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);

  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(to.latitude)) * Math.sin(longitudeDelta / 2) ** 2;

  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(haversine));
}

export function isInsideGeofence(distanceM: number, radiusM: number): boolean {
  return distanceM <= radiusM;
}

/** 85 -> "85 m", 1240 -> "1.2 km". */
export function formatDistance(distanceM: number): string {
  if (distanceM < 1000) {
    return `${Math.round(distanceM)} m`;
  }
  return `${(distanceM / 1000).toFixed(1)} km`;
}
