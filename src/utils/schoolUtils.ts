import ExcelJS from 'exceljs';
import { KML_ZONES, OUT_OF_COVERAGE_VALUE } from '../data/kmlNetworkData.ts';
import type { School, SchoolLocationGroup, SchoolStatus } from '../types/school.ts';
import { analyzeSchoolNetworkLocation, formatDistanceArabic } from './geoUtils.ts';

export const STATUS_CONFIG: Record<
  SchoolStatus,
  {
    label: string;
    textClass: string;
    bgClass: string;
    borderClass: string;
    barClass: string;
  }
> = {
  completed: {
    label: 'تم الربط',
    textClass: 'text-emerald-700',
    bgClass: 'bg-emerald-50',
    borderClass: 'border-emerald-200',
    barClass: 'bg-emerald-600',
  },
  in_progress: {
    label: 'قيد التنفيذ',
    textClass: 'text-amber-700',
    bgClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
    barClass: 'bg-amber-500',
  },
  pending: {
    label: 'بانتظار التجهيز',
    textClass: 'text-slate-600',
    bgClass: 'bg-slate-100',
    borderClass: 'border-slate-200',
    barClass: 'bg-slate-400',
  },
};

export function parseCoordinates(coords: string): { lat: number; lng: number } | null {
  const parts = coords
    .trim()
    .split(/[,\s]+/)
    .filter(Boolean);
  if (parts.length < 2) return null;
  const lat = Number(parts[0]);
  const lng = Number(parts[1]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}

export function normalizeCoordKey(coords: string): string | null {
  const parsed = parseCoordinates(coords);
  if (!parsed) return null;
  return `${parsed.lat.toFixed(6)},${parsed.lng.toFixed(6)}`;
}

export function formatCompactCoordinates(coords: string): string {
  const parsed = parseCoordinates(coords);
  if (!parsed) return coords.trim() || '—';
  return `${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)}`;
}

export function getGoogleMapsUrl(coords: string): string | null {
  const parsed = parseCoordinates(coords);
  if (!parsed) return null;
  return `https://www.google.com/maps?q=${parsed.lat},${parsed.lng}`;
}

export function getSafeTelHref(phone: string): string | null {
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (cleaned.length < 5) return null;
  return `tel:${cleaned}`;
}

export function formatArabicDateTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('ar-IQ', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '—';
  }
}

function resolveGroupStatus(schools: School[]): SchoolStatus {
  if (schools.some((s) => s.status === 'completed')) return 'completed';
  if (schools.some((s) => s.status === 'in_progress')) return 'in_progress';
  return 'pending';
}

export function groupSchoolsByCoordinates(schools: School[]): SchoolLocationGroup[] {
  const sorted = [...schools].sort((a, b) => a.serial - b.serial);
  const buckets = new Map<string, School[]>();

  for (const school of sorted) {
    const coordKey = normalizeCoordKey(school.coordinates);
    const key = coordKey ? `geo:${coordKey}` : `nogeo:${school.id}`;
    const list = buckets.get(key);
    if (list) {
      list.push(school);
    } else {
      buckets.set(key, [school]);
    }
  }

  let siteSerial = 0;
  const groups: SchoolLocationGroup[] = [];

  for (const [groupKey, groupSchools] of buckets.entries()) {
    siteSerial += 1;
    const primarySchool = groupSchools[0];
    const zone = groupSchools.find((s) => s.zone.trim() !== '')?.zone.trim() ?? '';
    const fat = groupSchools.find((s) => s.fat.trim() !== '')?.fat.trim() ?? '';
    const notes = groupSchools.find((s) => s.notes.trim() !== '')?.notes.trim() ?? '';
    const neighborhood =
      groupSchools.find((s) => s.neighborhood.trim() !== '')?.neighborhood.trim() ?? 'مركز البطحاء';

    const photoSet = new Set<string>();
    let latestUpdatedAt = primarySchool.updatedAt;
    for (const s of groupSchools) {
      if (s.updatedAt > latestUpdatedAt) {
        latestUpdatedAt = s.updatedAt;
      }
      if (Array.isArray(s.photos)) {
        for (const p of s.photos) {
          if (typeof p === 'string' && p.trim() && photoSet.size < 2) {
            photoSet.add(p.trim());
          }
        }
      }
    }

    groups.push({
      groupKey,
      siteSerial,
      coordinates: primarySchool.coordinates,
      schools: groupSchools,
      primarySchool,
      neighborhood,
      zone,
      fat,
      status: resolveGroupStatus(groupSchools),
      notes,
      photos: Array.from(photoSet),
      updatedAt: latestUpdatedAt,
    });
  }

  return groups;
}

export interface NeighborhoodStat {
  neighborhood: string;
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  rate: number;
}

export interface SchoolStats {
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  completionRate: number;
  totalLocations: number;
  completedLocations: number;
  inProgressLocations: number;
  pendingLocations: number;
  zoneAssigned: number;
  fatAssigned: number;
  outOfCoverageCount: number;
  detectedOutsideCount: number;
  techConfigured: number;
  neighborhoods: NeighborhoodStat[];
  uniqueNeighborhoods: string[];
  uniqueZones: string[];
}

export function computeSchoolStats(schools: School[]): SchoolStats {
  const total = schools.length;
  let completed = 0;
  let inProgress = 0;
  let pending = 0;
  let zoneAssigned = 0;
  let fatAssigned = 0;
  let outOfCoverageCount = 0;
  let detectedOutsideCount = 0;
  let techConfigured = 0;

  const neighborhoodMap = new Map<
    string,
    { total: number; completed: number; inProgress: number; pending: number }
  >();
  const zoneSet = new Set<string>(KML_ZONES.map((z) => z.zoneId));

  for (const s of schools) {
    if (s.status === 'completed') completed += 1;
    else if (s.status === 'in_progress') inProgress += 1;
    else pending += 1;

    const trimmedZone = s.zone.trim();
    const trimmedFat = s.fat.trim();
    const isMarkedOutside = trimmedZone === OUT_OF_COVERAGE_VALUE;
    const hasZone = trimmedZone.length > 0 && !isMarkedOutside;
    const hasFat = trimmedFat.length > 0 && trimmedFat !== OUT_OF_COVERAGE_VALUE;

    if (isMarkedOutside) {
      outOfCoverageCount += 1;
    }
    if (hasZone) {
      zoneAssigned += 1;
      zoneSet.add(trimmedZone);
    }
    if (hasFat) {
      fatAssigned += 1;
    }
    if (hasZone || hasFat) {
      techConfigured += 1;
    }

    const geo = analyzeSchoolNetworkLocation(s.coordinates, trimmedZone);
    if (geo.isOutsideCoverage) {
      detectedOutsideCount += 1;
    }

    const hood = s.neighborhood.trim() || 'غير محدد';
    const current = neighborhoodMap.get(hood) ?? {
      total: 0,
      completed: 0,
      inProgress: 0,
      pending: 0,
    };
    current.total += 1;
    if (s.status === 'completed') current.completed += 1;
    else if (s.status === 'in_progress') current.inProgress += 1;
    else current.pending += 1;
    neighborhoodMap.set(hood, current);
  }

  const groups = groupSchoolsByCoordinates(schools);
  let completedLocations = 0;
  let inProgressLocations = 0;
  let pendingLocations = 0;
  for (const g of groups) {
    if (g.status === 'completed') completedLocations += 1;
    else if (g.status === 'in_progress') inProgressLocations += 1;
    else pendingLocations += 1;
  }

  const neighborhoods: NeighborhoodStat[] = Array.from(neighborhoodMap.entries())
    .map(([neighborhood, counts]) => ({
      neighborhood,
      ...counts,
      rate: counts.total > 0 ? Math.round((counts.completed / counts.total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total || a.neighborhood.localeCompare(b.neighborhood, 'ar'));

  const uniqueNeighborhoods = Array.from(neighborhoodMap.keys()).sort((a, b) =>
    a.localeCompare(b, 'ar')
  );
  const uniqueZones = Array.from(zoneSet).sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true })
  );

  return {
    total,
    completed,
    inProgress,
    pending,
    completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    totalLocations: groups.length,
    completedLocations,
    inProgressLocations,
    pendingLocations,
    zoneAssigned,
    fatAssigned,
    outOfCoverageCount,
    detectedOutsideCount,
    techConfigured,
    neighborhoods,
    uniqueNeighborhoods,
    uniqueZones,
  };
}

export async function exportSchoolsToExcel(
  schools: School[],
  subtitle?: string,
  includeSuggestions = false
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'مديرية اتصالات ومعلوماتية ذي قار - شعبة FTTX';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('مدارس قضاء البطحاء', {
    views: [{ rightToLeft: true }],
  });

  const lastColLetter = includeSuggestions ? 'I' : 'H';

  // Title Row
  sheet.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = sheet.getCell('A1');
  titleCell.value =
    'مديرية اتصالات ومعلوماتية ذي قار (شعبة FTTX) — مشروع الإنترنت المجاني لمدارس قضاء البطحاء | ITPC & Earthlink';
  titleCell.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F766E' },
  };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 30;

  // Subtitle Row
  sheet.mergeCells(`A2:${lastColLetter}2`);
  const subCell = sheet.getCell('A2');
  const dateStr = new Intl.DateTimeFormat('ar-IQ', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date());
  subCell.value = subtitle
    ? `${subtitle} · تاريخ التصدير: ${dateStr}`
    : `تاريخ التصدير: ${dateStr} · العدد: ${schools.length} مدرسة`;
  subCell.font = { name: 'Arial', size: 10, color: { argb: 'FF334155' } };
  subCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF1F5F9' },
  };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 22;

  const headers = includeSuggestions
    ? [
        'ت',
        'اسم المدرسة',
        'الحي / الموقع',
        'أقرب FAT مقترح',
        'حالة التنفيذ',
        'الإحداثيات (GPS)',
        'رقم الهاتف',
        'اسم مدير المدرسة',
        'الملاحظات',
      ]
    : [
        'ت',
        'اسم المدرسة',
        'الحي / الموقع',
        'حالة التنفيذ',
        'الإحداثيات (GPS)',
        'رقم الهاتف',
        'اسم مدير المدرسة',
        'الملاحظات',
      ];

  const headerRow = sheet.addRow(headers);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  const groups = groupSchoolsByCoordinates(schools);
  const siteSerialBySchoolId = new Map<string, number>();
  for (const group of groups) {
    for (const s of group.schools) {
      siteSerialBySchoolId.set(s.id, group.siteSerial);
    }
  }

  schools.forEach((school, idx) => {
    const statusLabel = STATUS_CONFIG[school.status]?.label ?? 'بانتظار التجهيز';
    const siteSerial = siteSerialBySchoolId.get(school.id) ?? school.serial;

    const rowValues = includeSuggestions
      ? (() => {
          const geo = analyzeSchoolNetworkLocation(school.coordinates, school.zone);
          const suggestedFatText = geo.recommendedFat
            ? `${geo.recommendedFat.fatId} (${formatDistanceArabic(geo.recommendedFat.distanceMeters)})`
            : '—';
          return [
            siteSerial,
            school.name,
            school.neighborhood || 'غير محدد',
            suggestedFatText,
            statusLabel,
            school.coordinates.trim() || '—',
            school.phone.trim() || '—',
            school.principal.trim() || '—',
            school.notes.trim() || '—',
          ];
        })()
      : [
          siteSerial,
          school.name,
          school.neighborhood || 'غير محدد',
          statusLabel,
          school.coordinates.trim() || '—',
          school.phone.trim() || '—',
          school.principal.trim() || '—',
          school.notes.trim() || '—',
        ];

    const statusColIdx = includeSuggestions ? 5 : 4;
    const notesColIdx = includeSuggestions ? 9 : 8;

    const row = sheet.addRow(rowValues);
    row.height = 22;
    const isAlt = idx % 2 === 1;
    row.eachCell((cell, colNumber) => {
      const cellStr = String(cell.value ?? '');
      const isOutsideCell = cellStr === OUT_OF_COVERAGE_VALUE;
      cell.font = {
        name: 'Arial',
        size: 10,
        bold: isOutsideCell || colNumber === statusColIdx,
        color: {
          argb: isOutsideCell
            ? 'FFB91C1C'
            : colNumber === statusColIdx
              ? school.status === 'completed'
                ? 'FF15803D'
                : school.status === 'in_progress'
                  ? 'FFB45309'
                  : 'FF475569'
              : 'FF0F172A',
        },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isAlt ? 'FFF8FAFC' : 'FFFFFFFF' },
      };
      cell.alignment = {
        horizontal: colNumber === 2 || colNumber === notesColIdx ? 'right' : 'center',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  sheet.columns = includeSuggestions
    ? [
        { width: 6 },
        { width: 32 },
        { width: 16 },
        { width: 22 },
        { width: 15 },
        { width: 30 },
        { width: 16 },
        { width: 22 },
        { width: 32 },
      ]
    : [
        { width: 6 },
        { width: 32 },
        { width: 16 },
        { width: 15 },
        { width: 30 },
        { width: 16 },
        { width: 22 },
        { width: 32 },
      ];

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const fileDate = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `مدارس_قضاء_البطحاء_FTTH_${fileDate}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
