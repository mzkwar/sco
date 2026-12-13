import {
  KML_FAT_REGIONS,
  KML_FATS,
  KML_TRENCH_LINES,
  KML_ZONES,
  OUT_OF_COVERAGE_VALUE,
  type KmlFat,
  type KmlZone,
} from '../data/kmlNetworkData.ts';
import { parseCoordinates } from './schoolUtils.ts';

export interface FatDistanceCandidate extends KmlFat {
  distanceMeters: number;
  sameFatRegion: boolean;
  streetCrossings: number;
  samePathScore: number;
}

export interface ZoneDistanceCandidate {
  zoneId: string;
  distanceMeters: number;
}

export interface SchoolNetworkAnalysis {
  hasCoordinates: boolean;
  detectedZone: string | null;
  containingZones: string[];
  detectedFatRegion: string | null;
  isOutsideCoverage: boolean;
  nearestZone: ZoneDistanceCandidate | null;
  nearestFatInZone: FatDistanceCandidate | null;
  nearestFatOverall: FatDistanceCandidate | null;
  recommendedFat: FatDistanceCandidate | null;
  recommendationReason: string | null;
  fatsByDistance: FatDistanceCandidate[];
}

const EARTH_RADIUS_METERS = 6371000;

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isPointInPolygonRing(
  lat: number,
  lng: number,
  ring: [number, number][]
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]; // lng
    const yi = ring[i][1]; // lat
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

function ccw(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (cy - ay) * (bx - ax) - (by - ay) * (cx - ax);
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const d1 = ccw(cx, cy, dx, dy, ax, ay);
  const d2 = ccw(cx, cy, dx, dy, bx, by);
  const d3 = ccw(ax, ay, bx, by, cx, cy);
  const d4 = ccw(ax, ay, bx, by, dx, dy);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function countStreetCrossings(
  schoolLng: number,
  schoolLat: number,
  fatLng: number,
  fatLat: number,
  zoneId: string
): number {
  let crossings = 0;

  // Check intersections against street trench lines in this zone (FDT excavation / street axes)
  for (const line of KML_TRENCH_LINES) {
    if (zoneId && line.zoneId && line.zoneId !== zoneId) continue;
    for (let i = 0; i < line.pts.length - 1; i++) {
      const [cLng, cLat] = line.pts[i];
      const [dLng, dLat] = line.pts[i + 1];
      if (segmentsIntersect(schoolLng, schoolLat, fatLng, fatLat, cLng, cLat, dLng, dLat)) {
        crossings += 1;
        break;
      }
    }
  }

  return crossings;
}

function minDistanceToZoneMeters(lat: number, lng: number, zone: KmlZone): number {
  let minDist = Infinity;
  for (const [zLng, zLat] of zone.ring) {
    const d = haversineDistanceMeters(lat, lng, zLat, zLng);
    if (d < minDist) {
      minDist = d;
    }
  }
  return Math.round(minDist);
}

export function formatDistanceArabic(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} كم`;
  }
  return `${Math.round(meters)} م`;
}

export function analyzeSchoolNetworkLocation(
  coordinates: string,
  preferredZone?: string
): SchoolNetworkAnalysis {
  const parsed = parseCoordinates(coordinates);
  if (!parsed) {
    return {
      hasCoordinates: false,
      detectedZone: null,
      containingZones: [],
      detectedFatRegion: null,
      isOutsideCoverage: false,
      nearestZone: null,
      nearestFatInZone: null,
      nearestFatOverall: null,
      recommendedFat: null,
      recommendationReason: null,
      fatsByDistance: KML_FATS.map((f) => ({
        ...f,
        distanceMeters: Number.POSITIVE_INFINITY,
        sameFatRegion: false,
        streetCrossings: 0,
        samePathScore: Number.POSITIVE_INFINITY,
      })),
    };
  }

  const { lat, lng } = parsed;
  const containingZones = KML_ZONES.filter((z) => isPointInPolygonRing(lat, lng, z.ring)).map(
    (z) => z.zoneId
  );
  const detectedZone = containingZones[0] ?? null;
  const isOutsideCoverage = containingZones.length === 0;

  // Detect exact FAT service block (same street side / path without crossing main road)
  const matchingFatRegion = KML_FAT_REGIONS.find((fr) => isPointInPolygonRing(lat, lng, fr.ring));
  const detectedFatRegion = matchingFatRegion?.fatId ?? null;

  let nearestZone: ZoneDistanceCandidate | null = null;
  for (const zone of KML_ZONES) {
    const dist = minDistanceToZoneMeters(lat, lng, zone);
    if (!nearestZone || dist < nearestZone.distanceMeters) {
      nearestZone = { zoneId: zone.zoneId, distanceMeters: dist };
    }
  }

  const fatsWithMetrics: FatDistanceCandidate[] = KML_FATS.map((fat) => {
    const distanceMeters = Math.round(haversineDistanceMeters(lat, lng, fat.lat, fat.lng));
    const sameFatRegion = detectedFatRegion === fat.fatId;
    const streetCrossings =
      distanceMeters <= 800
        ? countStreetCrossings(lng, lat, fat.lng, fat.lat, fat.zoneId)
        : 0;
    // Lower score is better:
    // 1. Inside exact fat_region polygon (-10000)
    // 2. Penalize each street/trench crossing (+450m equivalent) so same-side FAT wins
    const samePathScore =
      (sameFatRegion ? -10000 : 0) + streetCrossings * 450 + distanceMeters;

    return {
      ...fat,
      distanceMeters,
      sameFatRegion,
      streetCrossings,
      samePathScore,
    };
  });

  const fatsByDistance = [...fatsWithMetrics].sort((a, b) => a.distanceMeters - b.distanceMeters);

  const activeZone =
    preferredZone &&
    preferredZone.trim() !== '' &&
    preferredZone.trim() !== OUT_OF_COVERAGE_VALUE
      ? preferredZone.trim()
      : detectedZone;

  const sortBySamePath = (a: FatDistanceCandidate, b: FatDistanceCandidate) =>
    a.samePathScore - b.samePathScore || a.distanceMeters - b.distanceMeters;

  const zoneCandidates = activeZone
    ? fatsWithMetrics.filter((f) => f.zoneId === activeZone).sort(sortBySamePath)
    : [];
  const overallCandidates = [...fatsWithMetrics].sort(sortBySamePath);

  const nearestFatInZone = zoneCandidates[0] ?? null;
  const nearestFatOverall = fatsByDistance[0] ?? null;
  const recommendedFat = nearestFatInZone ?? overallCandidates[0] ?? null;

  let recommendationReason: string | null = null;
  if (recommendedFat) {
    if (recommendedFat.sameFatRegion) {
      recommendationReason = 'ضمن نفس نطاق ومسار الـ FAT مباشرة بدون عبور الشارع';
    } else if (recommendedFat.streetCrossings === 0) {
      recommendationReason = 'على نفس المسار بدون عبور مسار حفر أو شارع';
    } else {
      recommendationReason = 'أقرب FAT متاح ضمن نطاق الزون';
    }
  }

  return {
    hasCoordinates: true,
    detectedZone,
    containingZones,
    detectedFatRegion,
    isOutsideCoverage,
    nearestZone,
    nearestFatInZone,
    nearestFatOverall,
    recommendedFat,
    recommendationReason,
    fatsByDistance,
  };
}

export function getAllZoneIds(): string[] {
  return KML_ZONES.map((z) => z.zoneId);
}

export function getZoneFats(zoneId: string): KmlFat[] {
  return KML_FATS.filter((f) => f.zoneId === zoneId);
}
