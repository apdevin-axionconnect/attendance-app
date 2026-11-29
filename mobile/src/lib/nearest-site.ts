import type { Site } from './api';
import { type Coordinates, distanceInMetres, isInsideGeofence } from './geo';

export type SiteDistance = {
  site: Site;
  distanceM: number;
  isInside: boolean;
};

/**
 * Of the sites a person is assigned to, picks the one closest to where they
 * are standing. Returns null when they have no sites.
 */
export function findNearestSite(sites: Site[], position: Coordinates): SiteDistance | null {
  let nearest: SiteDistance | null = null;

  for (const site of sites) {
    const distanceM = distanceInMetres(position, site);
    if (!nearest || distanceM < nearest.distanceM) {
      nearest = { site, distanceM, isInside: isInsideGeofence(distanceM, site.radius_m) };
    }
  }
  return nearest;
}
