import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Building2,
  Check,
  Download,
  Edit3,
  ExternalLink,
  ImagePlus,
  LogOut,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import { KML_FATS, KML_ZONES, OUT_OF_COVERAGE_VALUE } from '../data/kmlNetworkData.ts';
import {
  batchApplySuggestions,
  createSchoolDoc,
  deleteSchoolAndReindex,
  importSchoolsToFirestore,
  restoreOfficialSchools,
  seedInitialSchoolsIfEmpty,
  updateSchoolGroupFields,
  updateSchoolWithCoordinateSync,
} from '../services/firestoreSchools.ts';
import type { School, SchoolLocationGroup, SchoolStatus } from '../types/school.ts';
import { analyzeSchoolNetworkLocation, formatDistanceArabic } from '../utils/geoUtils.ts';
import { deleteUploadedPhoto, uploadSchoolPhoto } from '../utils/imageUpload.ts';
import {
  STATUS_CONFIG,
  computeSchoolStats,
  exportSchoolsToExcel,
  formatArabicDateTime,
  formatCompactCoordinates,
  getGoogleMapsUrl,
  groupSchoolsByCoordinates,
} from '../utils/schoolUtils.ts';
import BulkImportModal from './BulkImportModal.tsx';
import SchoolFormModal from './SchoolFormModal.tsx';
import type { SchoolFormValues } from './SchoolFormModal.tsx';

interface AdminViewProps {
  user: User;
  schools: School[];
  lastUpdated: string;
  onLogout: () => void;
}

type GroupSaveState = 'idle' | 'saving' | 'saved' | 'error';

export default function AdminView({ user, schools, lastUpdated, onLogout }: AdminViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | SchoolStatus>('all');
  const [filterNeighborhood, setFilterNeighborhood] = useState<string>('all');
  const [filterZone, setFilterZone] = useState<string>('all');
  const [filterMissing, setFilterMissing] = useState<'all' | 'missing_zone_fat'>('all');

  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [groupStates, setGroupStates] = useState<Record<string, GroupSaveState>>({});
  const [uploadingGroupKey, setUploadingGroupKey] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const debounceTimers = useRef<Record<string, number>>({});
  const autoSeedAttempted = useRef(false);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingSchool, setEditingSchool] = useState<School | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<School | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [seedingInitial, setSeedingInitial] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Auto-seed official 28 schools into Firestore on first admin visit when empty
  useEffect(() => {
    if (schools.length > 0 || autoSeedAttempted.current) return;
    autoSeedAttempted.current = true;
    setSeedingInitial(true);
    seedInitialSchoolsIfEmpty(user)
      .catch((err) => {
        setBannerError(
          err instanceof Error ? err.message : 'تعذر تهيئة البيانات الأولية في قاعدة البيانات.'
        );
      })
      .finally(() => {
        setSeedingInitial(false);
      });
  }, [schools.length, user]);

  const stats = useMemo(() => computeSchoolStats(schools), [schools]);
  const knownZoneIds = useMemo(() => new Set(KML_ZONES.map((z) => z.zoneId)), []);
  const knownFatIds = useMemo(() => new Set(KML_FATS.map((f) => f.fatId)), []);

  const locationGroups = useMemo(() => groupSchoolsByCoordinates(schools), [schools]);

  const enrichedGroups = useMemo(() => {
    return locationGroups.map((group) => ({
      group,
      geo: analyzeSchoolNetworkLocation(group.coordinates, group.zone),
    }));
  }, [locationGroups]);

  // Sync inline note drafts by groupKey
  useEffect(() => {
    setNoteDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const group of locationGroups) {
        const state = groupStates[group.groupKey];
        if (prev[group.groupKey] !== undefined && state === 'saving') {
          next[group.groupKey] = prev[group.groupKey];
        } else {
          next[group.groupKey] = group.notes;
        }
      }
      return next;
    });
  }, [locationGroups]);

  useEffect(() => {
    return () => {
      for (const timer of Object.values(debounceTimers.current)) {
        window.clearTimeout(timer);
      }
    };
  }, []);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedGroups.filter(({ group, geo }) => {
      if (filterStatus !== 'all' && group.status !== filterStatus) return false;
      if (
        filterNeighborhood !== 'all' &&
        !group.schools.some((s) => s.neighborhood.trim() === filterNeighborhood)
      ) {
        return false;
      }
      const trimmedZone = group.zone.trim();
      if (filterZone === 'unassigned') {
        if (trimmedZone !== '') return false;
      } else if (filterZone === OUT_OF_COVERAGE_VALUE) {
        if (trimmedZone !== OUT_OF_COVERAGE_VALUE && !geo.isOutsideCoverage) return false;
      } else if (filterZone !== 'all') {
        if (trimmedZone !== filterZone && geo.detectedZone !== filterZone) return false;
      }
      if (filterMissing === 'missing_zone_fat') {
        if (trimmedZone !== '' && group.fat.trim() !== '') return false;
      }
      if (!q) return true;
      const haystack = [
        String(group.siteSerial),
        group.neighborhood,
        group.zone,
        group.fat,
        group.notes,
        geo.detectedZone ?? OUT_OF_COVERAGE_VALUE,
        geo.recommendedFat?.fatId ?? '',
        ...group.schools.flatMap((s) => [String(s.serial), s.name, s.phone, s.principal]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [
    enrichedGroups,
    searchQuery,
    filterStatus,
    filterNeighborhood,
    filterZone,
    filterMissing,
  ]);

  const unassignedSuggestedCount = useMemo(() => {
    return enrichedGroups.filter(
      ({ group, geo }) =>
        geo.hasCoordinates && (group.zone.trim() === '' || group.fat.trim() === '')
    ).length;
  }, [enrichedGroups]);

  async function saveGroupPatch(
    group: SchoolLocationGroup,
    patch: Partial<Pick<School, 'zone' | 'fat' | 'status' | 'notes' | 'photos'>>
  ) {
    setGroupStates((prev) => ({ ...prev, [group.groupKey]: 'saving' }));
    setBannerError(null);
    try {
      await updateSchoolGroupFields(group.schools, patch, user);
      setGroupStates((prev) => ({ ...prev, [group.groupKey]: 'saved' }));
      window.setTimeout(() => {
        setGroupStates((prev) =>
          prev[group.groupKey] === 'saved' ? { ...prev, [group.groupKey]: 'idle' } : prev
        );
      }, 1500);
    } catch (err) {
      setGroupStates((prev) => ({ ...prev, [group.groupKey]: 'error' }));
      setBannerError(err instanceof Error ? err.message : 'تعذر حفظ التعديل في قاعدة البيانات.');
    }
  }

  function handleNotesChange(group: SchoolLocationGroup, value: string) {
    setNoteDrafts((prev) => ({ ...prev, [group.groupKey]: value }));
    const key = `${group.groupKey}:notes`;
    if (debounceTimers.current[key]) {
      window.clearTimeout(debounceTimers.current[key]);
    }
    debounceTimers.current[key] = window.setTimeout(() => {
      void saveGroupPatch(group, { notes: value.trim() });
    }, 650);
  }

  function handleNotesBlur(group: SchoolLocationGroup) {
    const key = `${group.groupKey}:notes`;
    if (debounceTimers.current[key]) {
      window.clearTimeout(debounceTimers.current[key]);
      delete debounceTimers.current[key];
    }
    const val = (noteDrafts[group.groupKey] ?? '').trim();
    if (val !== group.notes.trim()) {
      void saveGroupPatch(group, { notes: val });
    }
  }

  function handleApplySuggestion(
    group: SchoolLocationGroup,
    geo: ReturnType<typeof analyzeSchoolNetworkLocation>
  ) {
    if (!geo.hasCoordinates) return;
    if (geo.detectedZone) {
      void saveGroupPatch(group, {
        zone: geo.detectedZone,
        fat: geo.recommendedFat?.fatId ?? group.fat,
      });
    } else {
      void saveGroupPatch(group, {
        zone: OUT_OF_COVERAGE_VALUE,
        fat: OUT_OF_COVERAGE_VALUE,
      });
    }
  }

  async function handleAutoAssignUnassigned() {
    const updates: Array<{ id: string; zone: string; fat: string }> = [];
    for (const { group, geo } of enrichedGroups) {
      if (!geo.hasCoordinates) continue;
      if (group.zone.trim() !== '' && group.fat.trim() !== '') continue;
      const nextZone =
        group.zone.trim() !== ''
          ? group.zone.trim()
          : geo.detectedZone ?? OUT_OF_COVERAGE_VALUE;
      const nextFat =
        group.fat.trim() !== ''
          ? group.fat.trim()
          : nextZone === OUT_OF_COVERAGE_VALUE
            ? OUT_OF_COVERAGE_VALUE
            : geo.recommendedFat?.fatId ?? '';
      for (const s of group.schools) {
        updates.push({ id: s.id, zone: nextZone, fat: nextFat });
      }
    }

    if (updates.length === 0) return;
    setActionBusy(true);
    setBannerError(null);
    try {
      await batchApplySuggestions(updates, user);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'تعذر اعتماد المقترحات التلقائية.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleUploadGroupPhoto(group: SchoolLocationGroup, file: File) {
    if (group.photos.length >= 2) {
      setBannerError('الحد الأقصى للصور هو صورتان فقط لكل موقع مدرسة.');
      return;
    }
    setUploadingGroupKey(group.groupKey);
    setBannerError(null);
    try {
      const url = await uploadSchoolPhoto(file);
      const nextPhotos = [...group.photos, url].slice(0, 2);
      await saveGroupPatch(group, { photos: nextPhotos });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'تعذر رفع الصورة.');
    } finally {
      setUploadingGroupKey(null);
    }
  }

  async function handleDeleteGroupPhoto(group: SchoolLocationGroup, url: string) {
    const nextPhotos = group.photos.filter((p) => p !== url);
    await saveGroupPatch(group, { photos: nextPhotos });
    await deleteUploadedPhoto(url);
  }

  async function handleModalSubmit(values: SchoolFormValues) {
    if (editingSchool) {
      await updateSchoolWithCoordinateSync(editingSchool, values, schools, user);
    } else {
      await createSchoolDoc(values, schools, user);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setActionBusy(true);
    setBannerError(null);
    try {
      await deleteSchoolAndReindex(deleteTarget.id, schools, user);
      setDeleteTarget(null);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'تعذر حذف المدرسة.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleConfirmReset() {
    setActionBusy(true);
    setBannerError(null);
    try {
      await restoreOfficialSchools(schools, user);
      setResetConfirmOpen(false);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'تعذر استعادة القائمة الأصلية.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleBulkImport(
    rows: Array<{
      name: string;
      neighborhood: string;
      zone: string;
      fat: string;
      status: SchoolStatus;
      coordinates: string;
      phone: string;
      notes: string;
    }>,
    replaceAll: boolean
  ) {
    await importSchoolsToFirestore(rows, replaceAll, schools, user);
  }

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Admin Header & Primary Actions */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>لوحة تحكم المدير</span>
              <span aria-hidden="true">·</span>
              <span dir="ltr" className="font-mono-tabular text-teal-800 font-medium">
                {user.email}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">آخر تحديث: {formatArabicDateTime(lastUpdated)}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              إدارة المدارس والمقترحات (Zone / FAT) والصور الميدانية
            </h1>
            <p className="text-sm text-slate-600">
              تُجمع المدارس المتطابقة في الإحداثيات في بطاقة واحدة برقم واحد، وتُزامَن حالة الإنجاز والموافقات والصور تلقائياً عبر Firebase.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingSchool(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>إضافة مدرسة جديدة</span>
            </button>

            {unassignedSuggestedCount > 0 && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleAutoAssignUnassigned}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-300 hover:bg-teal-100 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>اعتماد المقترحات لغير المحدد ({unassignedSuggestedCount})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>استيراد كشف</span>
            </button>

            <button
              type="button"
              onClick={() => exportSchoolsToExcel(schools, 'نسخة لوحة المدير', true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تصدير Excel</span>
            </button>

            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>استعادة القائمة الأصلية</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>خروج</span>
            </button>
          </div>
        </div>

        {/* Compact Summary Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 border-t border-slate-200 text-xs">
          <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
            <span className="text-slate-500 block">المواقع / المدارس</span>
            <strong className="text-base font-bold text-slate-900 tabular-nums">
              {stats.totalLocations} موقع ({stats.total} مدرسة)
            </strong>
          </div>
          <div className="p-2.5 bg-emerald-50/70 rounded border border-emerald-200">
            <span className="text-emerald-700 block">تم الربط</span>
            <strong className="text-base font-bold text-emerald-700 tabular-nums">
              {stats.completed} ({stats.completionRate}%)
            </strong>
          </div>
          <div className="p-2.5 bg-amber-50/70 rounded border border-amber-200">
            <span className="text-amber-700 block">قيد التنفيذ</span>
            <strong className="text-base font-bold text-amber-700 tabular-nums">
              {stats.inProgress}
            </strong>
          </div>
          <div className="p-2.5 bg-rose-50/70 rounded border border-rose-200">
            <span className="text-rose-700 block">خارج التغطية (مكتشف / معتمد)</span>
            <strong className="text-base font-bold text-rose-700 tabular-nums">
              {stats.detectedOutsideCount} / {stats.outOfCoverageCount}
            </strong>
          </div>
          <div className="p-2.5 bg-teal-50/60 rounded border border-teal-200 col-span-2 sm:col-span-1">
            <span className="text-teal-800 block">مخصص Zone / FAT</span>
            <strong className="text-base font-bold text-teal-800 tabular-nums">
              {stats.zoneAssigned} / {stats.fatAssigned}
            </strong>
          </div>
        </div>
      </section>

      {seedingInitial && (
        <div className="p-3.5 text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg">
          جارٍ تحميل بيانات المدارس الـ 28 الرسمية وحفظها في قاعدة البيانات لأول مرة...
        </div>
      )}

      {bannerError && (
        <div
          role="alert"
          className="p-3.5 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg"
        >
          {bannerError}
        </div>
      )}

      {/* Search & Filters */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col xl:flex-row xl:items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث سريع عن مدرسة، رقم، حي، Zone، FAT..."
            className="w-full pr-9 pl-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-teal-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="تصفية حسب الحي"
            value={filterNeighborhood}
            onChange={(e) => setFilterNeighborhood(e.target.value)}
            className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md"
          >
            <option value="all">جميع الأحياء</option>
            {stats.uniqueNeighborhoods.map((hood) => (
              <option key={hood} value={hood}>
                {hood}
              </option>
            ))}
          </select>

          <select
            aria-label="تصفية حسب رقم Zone"
            value={filterZone}
            onChange={(e) => setFilterZone(e.target.value)}
            className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md"
          >
            <option value="all">جميع الـ Zones</option>
            <option value={OUT_OF_COVERAGE_VALUE}>{OUT_OF_COVERAGE_VALUE}</option>
            <option value="unassigned">Zone غير محدد</option>
            {stats.uniqueZones.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>

          <select
            aria-label="تصفية حسب حالة التنفيذ"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as 'all' | SchoolStatus)}
            className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md"
          >
            <option value="all">جميع الحالات</option>
            <option value="completed">تم الربط</option>
            <option value="in_progress">قيد التنفيذ</option>
            <option value="pending">بانتظار التجهيز</option>
          </select>

          <button
            type="button"
            onClick={() =>
              setFilterMissing((prev) =>
                prev === 'missing_zone_fat' ? 'all' : 'missing_zone_fat'
              )
            }
            className={`px-3 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
              filterMissing === 'missing_zone_fat'
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            بدون Zone أو FAT فقط
          </button>
        </div>
      </section>

      {/* Responsive Editable Grouped Admin Cards */}
      <section>
        {filteredGroups.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg py-12 px-6 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">
              {schools.length === 0
                ? 'لا توجد مدارس محفوظة في قاعدة البيانات بعد.'
                : 'لا توجد نتائج مطابقة للبحث الحالي.'}
            </p>
            {schools.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFilterNeighborhood('all');
                  setFilterZone('all');
                  setFilterStatus('all');
                  setFilterMissing('all');
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md"
              >
                إظهار جميع المدارس
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredGroups.map(({ group, geo }) => {
              const state = groupStates[group.groupKey] ?? 'idle';
              const statusCfg = STATUS_CONFIG[group.status];
              const noteDraft = noteDrafts[group.groupKey] ?? group.notes;
              const mapsUrl = getGoogleMapsUrl(group.coordinates);
              const isSharedSite = group.schools.length > 1;

              const trimmedZone = group.zone.trim();
              const trimmedFat = group.fat.trim();
              const isOutOfCoverage = trimmedZone === OUT_OF_COVERAGE_VALUE;
              const activeZoneForFats =
                trimmedZone !== '' && !isOutOfCoverage ? trimmedZone : geo.detectedZone;

              const zoneFats = activeZoneForFats
                ? geo.fatsByDistance.filter((f) => f.zoneId === activeZoneForFats)
                : [];
              const otherFats = activeZoneForFats
                ? geo.fatsByDistance.filter((f) => f.zoneId !== activeZoneForFats)
                : geo.fatsByDistance;

              const hasCustomZone =
                trimmedZone !== '' && !isOutOfCoverage && !knownZoneIds.has(trimmedZone);
              const hasCustomFat =
                trimmedFat !== '' &&
                trimmedFat !== OUT_OF_COVERAGE_VALUE &&
                !knownFatIds.has(trimmedFat);

              const expectedZone = geo.detectedZone ?? OUT_OF_COVERAGE_VALUE;
              const expectedFat =
                expectedZone === OUT_OF_COVERAGE_VALUE
                  ? OUT_OF_COVERAGE_VALUE
                  : geo.recommendedFat?.fatId ?? '';
              const matchesSuggestion =
                trimmedZone === expectedZone && (expectedFat === '' || trimmedFat === expectedFat);

              return (
                <article
                  key={group.groupKey}
                  className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4 hover:border-slate-300 transition-colors"
                >
                  {/* Card Top Bar: Single Site Serial, Coordinates, Save Status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="inline-flex items-center justify-center w-8 h-8 shrink-0 rounded bg-slate-100 border border-slate-200 font-mono-tabular text-xs font-bold text-slate-800">
                        {group.siteSerial}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                            {isSharedSite
                              ? `${group.schools.length} مدارس في موقع مشترك`
                              : group.primarySchool.name}
                          </h3>
                          {isSharedSite && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200 rounded">
                              <Building2 className="w-3 h-3" aria-hidden="true" />
                              <span>تطابق إحداثيات</span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>{group.neighborhood || 'غير محدد'}</span>
                          {group.coordinates.trim() && mapsUrl && (
                            <>
                              <span aria-hidden="true">·</span>
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                dir="ltr"
                                className="inline-flex items-center gap-1 font-mono-tabular text-teal-700 hover:underline"
                              >
                                <MapPin className="w-3 h-3" aria-hidden="true" />
                                <span>{formatCompactCoordinates(group.coordinates)}</span>
                                <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                              </a>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {state === 'saving' && (
                        <span className="text-[11px] font-medium text-slate-500">حفظ...</span>
                      )}
                      {state === 'saved' && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700">
                          <Check className="w-3 h-3" />
                          تم
                        </span>
                      )}
                      {state === 'error' && (
                        <span className="text-[11px] font-semibold text-red-600">فشل</span>
                      )}
                    </div>
                  </div>

                  {/* Schools List at This Coordinate */}
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-md bg-slate-50/50">
                    {group.schools.map((school) => (
                      <div
                        key={school.id}
                        className="px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                            {school.name}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                            {school.principal.trim() && (
                              <span className="inline-flex items-center gap-1">
                                <UserIcon className="w-3 h-3 text-slate-400" aria-hidden="true" />
                                <span>{school.principal}</span>
                              </span>
                            )}
                            {school.phone.trim() && (
                              <span
                                dir="ltr"
                                className="inline-flex items-center gap-1 font-mono-tabular text-slate-600"
                              >
                                <Phone className="w-3 h-3 text-slate-400" aria-hidden="true" />
                                <span>{school.phone}</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSchool(school);
                              setFormOpen(true);
                            }}
                            title={`تعديل ${school.name}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded transition-colors"
                          >
                            <Edit3 className="w-3 h-3" aria-hidden="true" />
                            <span>تعديل</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(school)}
                            title={`حذف ${school.name}`}
                            aria-label={`حذف ${school.name}`}
                            className="p-1 text-red-600 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Admin-Only Network Suggestion & Same-Path FAT Approval Banner */}
                  {geo.hasCoordinates && (
                    <div
                      className={`p-2.5 rounded-md border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                        geo.isOutsideCoverage
                          ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                          : 'bg-teal-50/40 border-teal-200/80 text-slate-800'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-teal-900">
                            مقترح الشبكة (للمدير فقط):
                          </span>
                          {geo.detectedZone ? (
                            <span className="font-mono-tabular font-bold text-teal-800">
                              ضمن {geo.detectedZone}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-bold text-rose-700">
                              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{OUT_OF_COVERAGE_VALUE}</span>
                              {geo.nearestZone && (
                                <span className="font-normal text-rose-800">
                                  (أقرب زون: {geo.nearestZone.zoneId} ·{' '}
                                  {formatDistanceArabic(geo.nearestZone.distanceMeters)})
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                        {geo.recommendedFat && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium">أقرب FAT مقترح:</span>
                            <span dir="ltr" className="font-mono-tabular font-bold text-slate-900">
                              {geo.recommendedFat.fatId}
                            </span>
                            <span className="text-slate-600">
                              ({formatDistanceArabic(geo.recommendedFat.distanceMeters)})
                            </span>
                            {geo.recommendationReason && (
                              <span className="text-[11px] font-medium text-teal-800">
                                · {geo.recommendationReason}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {!matchesSuggestion && (
                        <button
                          type="button"
                          onClick={() => handleApplySuggestion(group, geo)}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-white hover:bg-teal-50 border border-teal-300 rounded transition-colors shrink-0"
                        >
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>الموافقة واعتماد المقترح</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Dropdown Controls: Zone, FAT, Status (Synced Across Co-Located Schools) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        رقم Zone
                      </label>
                      <select
                        aria-label={`رقم Zone للموقع ${group.siteSerial}`}
                        value={group.zone}
                        onChange={(e) => {
                          const nextZone = e.target.value;
                          if (nextZone === OUT_OF_COVERAGE_VALUE && !group.fat.trim()) {
                            void saveGroupPatch(group, {
                              zone: nextZone,
                              fat: OUT_OF_COVERAGE_VALUE,
                            });
                          } else {
                            void saveGroupPatch(group, { zone: nextZone });
                          }
                        }}
                        className={`w-full px-2.5 py-2 text-xs font-mono-tabular font-semibold rounded border focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 ${
                          isOutOfCoverage
                            ? 'bg-rose-50 text-rose-800 border-rose-300'
                            : 'bg-white text-slate-900 border-slate-300'
                        }`}
                      >
                        <option value="">غير محدد</option>
                        <option value={OUT_OF_COVERAGE_VALUE}>
                          {OUT_OF_COVERAGE_VALUE}
                          {geo.isOutsideCoverage ? ' ★' : ''}
                        </option>
                        {hasCustomZone && (
                          <option value={trimmedZone}>{trimmedZone} (مخصص)</option>
                        )}
                        {KML_ZONES.map((z) => (
                          <option key={z.zoneId} value={z.zoneId}>
                            {z.zoneId}
                            {geo.detectedZone === z.zoneId ? ' ★ (المقترح)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        رقم FAT
                      </label>
                      <select
                        aria-label={`رقم FAT للموقع ${group.siteSerial}`}
                        value={group.fat}
                        onChange={(e) => void saveGroupPatch(group, { fat: e.target.value })}
                        className={`w-full px-2.5 py-2 text-xs font-mono-tabular font-semibold rounded border focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 ${
                          trimmedFat === OUT_OF_COVERAGE_VALUE
                            ? 'bg-rose-50 text-rose-800 border-rose-300'
                            : 'bg-white text-slate-900 border-slate-300'
                        }`}
                      >
                        <option value="">غير محدد</option>
                        <option value={OUT_OF_COVERAGE_VALUE}>{OUT_OF_COVERAGE_VALUE}</option>
                        {hasCustomFat && (
                          <option value={trimmedFat}>{trimmedFat} (مخصص)</option>
                        )}
                        {zoneFats.length > 0 && (
                          <optgroup label={`FATs زون ${activeZoneForFats} (الأقرب أولاً)`}>
                            {zoneFats.map((f, idx) => (
                              <option key={f.fatId} value={f.fatId}>
                                {f.fatId}
                                {geo.hasCoordinates
                                  ? ` · ${formatDistanceArabic(f.distanceMeters)}`
                                  : ''}
                                {geo.recommendedFat?.fatId === f.fatId
                                  ? ' ★ الأنسب (نفس المسار)'
                                  : idx === 0 && geo.hasCoordinates
                                    ? ' ★ الأقرب'
                                    : ''}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup
                          label={
                            zoneFats.length > 0
                              ? 'أقرب FATs من الزونات الأخرى'
                              : 'جميع الـ FATs (الأقرب أولاً)'
                          }
                        >
                          {otherFats.map((f, idx) => (
                            <option key={f.fatId} value={f.fatId}>
                              {f.fatId}
                              {geo.hasCoordinates
                                ? ` · ${formatDistanceArabic(f.distanceMeters)}`
                                : ''}
                              {zoneFats.length === 0 && idx === 0 && geo.hasCoordinates
                                ? ' ★ الأقرب'
                                : ''}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        حالة التنفيذ {isSharedSite ? '(للجميع)' : ''}
                      </label>
                      <select
                        aria-label={`حالة التنفيذ للموقع ${group.siteSerial}`}
                        value={group.status}
                        onChange={(e) =>
                          void saveGroupPatch(group, {
                            status: e.target.value as SchoolStatus,
                          })
                        }
                        className={`w-full px-2.5 py-2 text-xs font-semibold rounded border focus:outline-none focus:ring-2 focus:ring-teal-700/15 ${statusCfg.bgClass} ${statusCfg.textClass} ${statusCfg.borderClass}`}
                      >
                        <option value="completed">تم الربط</option>
                        <option value="in_progress">قيد التنفيذ</option>
                        <option value="pending">بانتظار التجهيز</option>
                      </select>
                    </div>
                  </div>

                  {/* Notes Input */}
                  <div>
                    <input
                      type="text"
                      maxLength={500}
                      aria-label={`ملاحظات الموقع ${group.siteSerial}`}
                      value={noteDraft}
                      placeholder="أضف ملاحظة فنية أو ميدانية..."
                      onChange={(e) => handleNotesChange(group, e.target.value)}
                      onBlur={() => handleNotesBlur(group)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-full px-3 py-1.5 text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                    />
                  </div>

                  {/* Up to 2 Photos Upload Bar */}
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-600">
                        صور المدرسة / نقطة الربط (بحد أقصى 2)
                      </span>
                      <span className="font-mono-tabular">{group.photos.length} / 2</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {group.photos.map((url, idx) => (
                        <div
                          key={url}
                          className="relative w-20 h-16 rounded border border-slate-200 overflow-hidden bg-slate-100"
                        >
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(url)}
                            className="w-full h-full block"
                            title="تكبير الصورة"
                          >
                            <img
                              src={url}
                              alt={`صورة ${idx + 1} - ${group.primarySchool.name}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteGroupPhoto(group, url)}
                            aria-label="حذف الصورة"
                            className="absolute top-0.5 left-0.5 p-1 bg-slate-900/75 text-white rounded hover:bg-red-600 transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}

                      {group.photos.length < 2 && (
                        <label className="w-24 h-16 rounded border border-dashed border-slate-300 hover:border-teal-600 hover:bg-teal-50/40 flex flex-col items-center justify-center gap-0.5 text-[11px] text-slate-600 cursor-pointer transition-colors">
                          <ImagePlus className="w-4 h-4 text-teal-700" aria-hidden="true" />
                          <span>
                            {uploadingGroupKey === group.groupKey ? 'جارٍ الرفع...' : 'رفع صورة'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingGroupKey === group.groupKey}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) {
                                void handleUploadGroupPhoto(group, file);
                              }
                            }}
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Lightbox Photo Preview */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-white rounded-lg overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              aria-label="إغلاق"
              className="absolute top-3 left-3 p-1.5 bg-slate-900/70 text-white rounded-md hover:bg-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxUrl}
              alt="معاينة صورة المدرسة"
              className="w-full max-h-[80vh] object-contain bg-slate-950"
            />
          </div>
        </div>
      )}

      {/* Add / Full Edit School Modal */}
      <SchoolFormModal
        open={formOpen}
        school={editingSchool}
        existingNeighborhoods={stats.uniqueNeighborhoods}
        onClose={() => {
          setFormOpen(false);
          setEditingSchool(null);
        }}
        onSubmit={handleModalSubmit}
      />

      {/* Bulk Import Modal */}
      <BulkImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={handleBulkImport}
      />

      {/* Restore Original List Confirm Modal */}
      {resetConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              تأكيد استعادة القائمة الأصلية
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              هل أنت متأكد من استعادة قائمة المدارس الـ 28 الأصلية؟ سيؤدي هذا إلى مسح أي مدارس مضافة أو تعديلات حالية والعودة إلى البيانات الافتراضية.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmReset}
                className="px-4 py-2 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-md"
              >
                {actionBusy ? 'جارٍ الاستعادة...' : 'نعم، استعادة الأصلية'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">تأكيد حذف المدرسة</h3>
            <p className="text-sm text-slate-600">
              هل تريد حذف <strong>{deleteTarget.name}</strong> من الكشف نهائياً؟
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-md"
              >
                {actionBusy ? 'جارٍ الحذف...' : 'حذف المدرسة'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
