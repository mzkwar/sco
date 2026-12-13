import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  CircleDashed,
  Clock,
  Copy,
  Download,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  Printer,
  Radio,
  RotateCcw,
  Search,
  User,
  X,
} from 'lucide-react';
import { OUT_OF_COVERAGE_VALUE } from '../data/kmlNetworkData.ts';
import type { School, SchoolStatus } from '../types/school.ts';
import {
  STATUS_CONFIG,
  computeSchoolStats,
  exportSchoolsToExcel,
  formatArabicDateTime,
  formatCompactCoordinates,
  getGoogleMapsUrl,
  getSafeTelHref,
  groupSchoolsByCoordinates,
} from '../utils/schoolUtils.ts';

interface PublicViewProps {
  schools: School[];
  lastUpdated: string;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onGoToAdmin: () => void;
}

function StatusBadge({ status }: { status: SchoolStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap ${cfg.bgClass} ${cfg.textClass} ${cfg.borderClass}`}
    >
      {status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {status === 'in_progress' && <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {status === 'pending' && <CircleDashed className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{cfg.label}</span>
    </span>
  );
}

export default function PublicView({
  schools,
  lastUpdated,
  loading,
  error,
  onRetry,
  onGoToAdmin,
}: PublicViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNeighborhood, setSelectedNeighborhood] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<'all' | SchoolStatus>('all');
  const [selectedZone, setSelectedZone] = useState<string>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const stats = useMemo(() => computeSchoolStats(schools), [schools]);
  const locationGroups = useMemo(() => groupSchoolsByCoordinates(schools), [schools]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return locationGroups.filter((group) => {
      if (
        selectedNeighborhood !== 'all' &&
        !group.schools.some((s) => s.neighborhood.trim() === selectedNeighborhood)
      ) {
        return false;
      }
      if (selectedStatus !== 'all' && group.status !== selectedStatus) {
        return false;
      }
      const trimmedZone = group.zone.trim();
      if (selectedZone === 'unassigned') {
        if (trimmedZone !== '') return false;
      } else if (selectedZone === OUT_OF_COVERAGE_VALUE) {
        if (trimmedZone !== OUT_OF_COVERAGE_VALUE) return false;
      } else if (selectedZone !== 'all') {
        if (trimmedZone !== selectedZone) return false;
      }
      if (!q) return true;
      const haystack = [
        String(group.siteSerial),
        group.neighborhood,
        group.zone,
        group.fat,
        group.coordinates,
        group.notes,
        ...group.schools.flatMap((s) => [String(s.serial), s.name, s.phone, s.principal]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [locationGroups, searchQuery, selectedNeighborhood, selectedStatus, selectedZone]);

  const filteredSchools = useMemo(
    () => filteredGroups.flatMap((g) => g.schools),
    [filteredGroups]
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedNeighborhood !== 'all' ||
    selectedStatus !== 'all' ||
    selectedZone !== 'all';

  function resetFilters() {
    setSearchQuery('');
    setSelectedNeighborhood('all');
    setSelectedStatus('all');
    setSelectedZone('all');
  }

  async function handleCopyCoords(groupKey: string, coords: string) {
    const text = coords.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(groupKey);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === groupKey ? null : prev));
      }, 1800);
    } catch {
      // Clipboard fallback ignored silently
    }
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      const filterDesc = hasActiveFilters
        ? `كشف مفلتر (${filteredSchools.length} من أصل ${schools.length} مدرسة)`
        : 'كشف جميع المدارس';
      await exportSchoolsToExcel(filteredSchools, filterDesc, false);
    } finally {
      setExporting(false);
    }
  }

  function handlePrint() {
    window.print();
  }

  if (loading) {
    return (
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-56 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-xl mx-auto my-16 p-6 bg-white border border-red-200 rounded-lg text-center space-y-4">
        <p className="text-base font-semibold text-red-700">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Official Print-Only Letterhead */}
      <div className="print-only border-b-2 border-slate-800 pb-4 mb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-600">
              وزارة الاتصالات (ITPC) · مديرية اتصالات ذي قار (شعبة FTTX) · شركة إيرثلنك — مركز وار لخدمات الأنترنت - قضاء البطحاء
            </p>
            <h1 className="text-xl font-bold text-slate-900">
              مشروع خدمة الإنترنت المجاني (FTTH) لمدارس قضاء البطحاء
            </h1>
            <p className="text-xs text-slate-600">
              عدد المواقع: {filteredGroups.length} ({filteredSchools.length} مدرسة)
            </p>
          </div>
          <div className="text-left text-xs text-slate-600 space-y-0.5 tabular-nums">
            <p>تاريخ الطباعة: {formatArabicDateTime(new Date().toISOString())}</p>
            <p>
              تم الربط: {stats.completed} · قيد التنفيذ: {stats.inProgress} · بانتظار التجهيز:{' '}
              {stats.pending} ({stats.completionRate}٪)
            </p>
          </div>
        </div>
      </div>

      {/* Screen Hero / Institutional Summary */}
      <section className="no-print bg-white border border-slate-200 rounded-lg p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-teal-800">وزارة الاتصالات (ITPC)</p>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 [text-wrap:balance]">
              مشروع خدمة الإنترنت المجاني (FTTH) لمدارس قضاء البطحاء
            </h1>
          </div>

          <div className="lg:min-w-[280px] space-y-2 border-t lg:border-t-0 lg:border-r border-slate-200 pt-3 lg:pt-0 lg:pr-6">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600">نسبة الإنجاز الإجمالية</span>
              <span className="font-mono-tabular font-semibold text-teal-700 text-sm">
                {stats.completionRate}%
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden">
              <div
                className="h-full bg-teal-700 transition-all duration-300"
                style={{ width: `${stats.completionRate}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 tabular-nums">
              آخر تحديث: {formatArabicDateTime(lastUpdated)}
            </p>
          </div>
        </div>
      </section>

      {/* Live Statistics & Neighborhood Distribution */}
      <section id="stats-section" className="no-print space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
            <p className="text-xs font-medium text-slate-500">إجمالي المواقع والمدارس</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">
              {stats.totalLocations}{' '}
              <span className="text-xs font-normal text-slate-500">
                موقع ({stats.total} مدرسة)
              </span>
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {stats.zoneAssigned} محددة بـ Zone · {stats.outOfCoverageCount} خارج التغطية
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
            <p className="text-xs font-medium text-emerald-700">تم الربط / المكتملة</p>
            <p className="text-2xl font-bold text-emerald-700 tabular-nums">{stats.completed}</p>
            <p className="text-xs text-slate-500 tabular-nums">
              بنسبة {stats.completionRate}٪ ({stats.completedLocations} موقع منجز)
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
            <p className="text-xs font-medium text-amber-700">قيد التنفيذ</p>
            <p className="text-2xl font-bold text-amber-700 tabular-nums">{stats.inProgress}</p>
            <p className="text-xs text-slate-500 tabular-nums">
              جارٍ السحب أو الفحص الفني
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
            <p className="text-xs font-medium text-slate-600">بانتظار التجهيز</p>
            <p className="text-2xl font-bold text-slate-700 tabular-nums">{stats.pending}</p>
            <p className="text-xs text-slate-500 tabular-nums">
              {stats.fatAssigned} محددة بـ FAT
            </p>
          </div>
        </div>

        {/* Neighborhood Distribution */}
        {stats.neighborhoods.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                توزيع المدارس ونسبة الإنجاز حسب الأحياء والمناطق
              </h2>
              <span className="text-xs text-slate-500">
                اضغط على أي حي لتصفية البطاقات مباشرة
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {stats.neighborhoods.map((item) => {
                const isSelected = selectedNeighborhood === item.neighborhood;
                return (
                  <button
                    key={item.neighborhood}
                    type="button"
                    onClick={() =>
                      setSelectedNeighborhood((prev) =>
                        prev === item.neighborhood ? 'all' : item.neighborhood
                      )
                    }
                    className={`text-right p-3 rounded-md border transition-colors ${
                      isSelected
                        ? 'bg-teal-50 border-teal-600'
                        : 'bg-slate-50/60 border-slate-200 hover:bg-slate-100/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {item.neighborhood}
                      </span>
                      <span className="text-xs font-mono-tabular text-slate-600 shrink-0">
                        {item.completed}/{item.total} ({item.rate}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-teal-700 transition-all duration-300"
                        style={{ width: `${item.rate}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Search, Filters & Actions Bar */}
      <section className="no-print bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث فوري بالاسم، الرقم، الحي، Zone، FAT، الهاتف..."
              className="w-full pr-9 pl-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="تصفية حسب الحي"
              value={selectedNeighborhood}
              onChange={(e) => setSelectedNeighborhood(e.target.value)}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-teal-700"
            >
              <option value="all">جميع الأحياء ({stats.uniqueNeighborhoods.length})</option>
              {stats.uniqueNeighborhoods.map((hood) => (
                <option key={hood} value={hood}>
                  {hood}
                </option>
              ))}
            </select>

            <select
              aria-label="تصفية حسب رقم Zone"
              value={selectedZone}
              onChange={(e) => setSelectedZone(e.target.value)}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-teal-700"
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

            <div
              role="group"
              aria-label="تصفية حسب حالة التنفيذ"
              className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-md border border-slate-200"
            >
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'completed', label: 'تم الربط' },
                  { id: 'in_progress', label: 'قيد التنفيذ' },
                  { id: 'pending', label: 'بانتظار التجهيز' },
                ] as const
              ).map((tab) => {
                const active = selectedStatus === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedStatus(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting || filteredSchools.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exporting ? 'جارٍ التصدير...' : 'تصدير Excel'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={filteredSchools.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>طباعة الكشف الرسمي</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1 border-t border-slate-100">
          <span className="tabular-nums">
            عرض <strong className="text-slate-800">{filteredGroups.length}</strong> موقع (
            <strong className="text-slate-800">{filteredSchools.length}</strong> من أصل{' '}
            <strong className="text-slate-800">{schools.length}</strong> مدرسة)
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-800 font-medium"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>إعادة ضبط الفلاتر</span>
            </button>
          )}
        </div>
      </section>

      {/* Responsive Schools Cards (Grouped by Coordinates, No KML Suggestions Shown to Public) */}
      <section id="schools-table" className="no-print">
        {schools.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg py-14 px-6 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              لم يتم تحميل بيانات المدارس في قاعدة البيانات بعد.
            </p>
            <p className="text-xs text-slate-500">
              يرجى تسجيل دخول المدير لتحميل قائمة المدارس الرسمية لأول مرة.
            </p>
            <button
              type="button"
              onClick={onGoToAdmin}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors"
            >
              تسجيل دخول المدير
            </button>
          </div>
        ) : filteredGroups.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg py-14 px-6 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">
              لا توجد مدارس مطابقة لمعايير البحث والتصفية الحالية.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors"
            >
              عرض جميع المدارس
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredGroups.map((group) => {
              const mapsUrl = getGoogleMapsUrl(group.coordinates);
              const trimmedZone = group.zone.trim();
              const trimmedFat = group.fat.trim();
              const isMarkedOutOfCoverage = trimmedZone === OUT_OF_COVERAGE_VALUE;
              const isFatOutOfCoverage = trimmedFat === OUT_OF_COVERAGE_VALUE;
              const isSharedSite = group.schools.length > 1;

              return (
                <article
                  key={group.groupKey}
                  className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                >
                  {/* Card Top: Site Serial, School Names, Neighborhood, Status */}
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="inline-flex items-center justify-center w-7 h-7 shrink-0 rounded bg-slate-100 border border-slate-200 font-mono-tabular text-xs font-bold text-slate-700">
                          {group.siteSerial}
                        </span>
                        <div className="min-w-0">
                          {isSharedSite ? (
                            <div className="flex items-center gap-1.5">
                              <Building2 className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                              <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                                موقع مشترك ({group.schools.length} مدارس)
                              </h3>
                            </div>
                          ) : (
                            <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                              {group.primarySchool.name}
                            </h3>
                          )}
                          <p className="text-xs text-slate-500 mt-0.5">
                            {group.neighborhood || 'غير محدد'}
                          </p>
                        </div>
                      </div>
                      <StatusBadge status={group.status} />
                    </div>

                    {/* Co-located Schools Details List */}
                    <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-md bg-slate-50/50">
                      {group.schools.map((school) => {
                        const telHref = getSafeTelHref(school.phone);
                        return (
                          <div key={school.id} className="px-3 py-2 space-y-1">
                            {isSharedSite && (
                              <p className="text-xs sm:text-sm font-semibold text-slate-900 leading-snug">
                                {school.name}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                              <div className="inline-flex items-center gap-1.5 min-w-0">
                                <User className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                <span className="truncate">
                                  {school.principal.trim() || 'المدير: غير محدد'}
                                </span>
                              </div>
                              {telHref ? (
                                <a
                                  href={telHref}
                                  dir="ltr"
                                  className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-teal-800 hover:text-teal-900 shrink-0"
                                >
                                  <Phone className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                                  <span>{school.phone}</span>
                                </a>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Approved Zone & FAT Display Only (No Unapproved KML Suggestions) */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div
                        className={`p-2.5 rounded-md border ${
                          isMarkedOutOfCoverage
                            ? 'bg-rose-50/70 border-rose-200'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 mb-1">
                          <span className="font-medium">رقم Zone</span>
                          <Radio className="w-3 h-3 text-slate-400" aria-hidden="true" />
                        </div>
                        {isMarkedOutOfCoverage ? (
                          <div className="inline-flex items-center gap-1 text-xs font-bold text-rose-700">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{OUT_OF_COVERAGE_VALUE}</span>
                          </div>
                        ) : trimmedZone ? (
                          <div className="font-mono-tabular text-sm font-bold text-slate-900">
                            {trimmedZone}
                          </div>
                        ) : (
                          <div className="text-xs font-medium text-slate-400">غير محدد</div>
                        )}
                      </div>

                      <div
                        className={`p-2.5 rounded-md border ${
                          isFatOutOfCoverage
                            ? 'bg-rose-50/70 border-rose-200'
                            : trimmedFat
                              ? 'bg-teal-50/50 border-teal-200'
                              : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 mb-1">
                          <span className="font-medium">رقم FAT</span>
                          <Navigation className="w-3 h-3 text-slate-400" aria-hidden="true" />
                        </div>
                        {isFatOutOfCoverage ? (
                          <div className="text-xs font-bold text-rose-700">
                            {OUT_OF_COVERAGE_VALUE}
                          </div>
                        ) : trimmedFat ? (
                          <div className="font-mono-tabular text-sm font-bold text-teal-900">
                            {trimmedFat}
                          </div>
                        ) : (
                          <div className="text-xs font-medium text-slate-400">غير محدد</div>
                        )}
                      </div>
                    </div>

                    {/* Uploaded Site Photos (Max 2) */}
                    {group.photos.length > 0 && (
                      <div className="grid grid-cols-2 gap-2">
                        {group.photos.map((url, idx) => (
                          <button
                            key={url}
                            type="button"
                            onClick={() => setLightboxUrl(url)}
                            className="h-24 rounded-md overflow-hidden border border-slate-200 bg-slate-100 hover:opacity-90 transition-opacity"
                            title="عرض الصورة بالحجم الكامل"
                          >
                            <img
                              src={url}
                              alt={`صورة ${idx + 1} - ${group.primarySchool.name}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Card Footer: GPS Actions & Notes */}
                  <div className="space-y-2.5 pt-2 border-t border-slate-100 text-xs">
                    {group.coordinates.trim() && (
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded px-2.5 py-1.5">
                        <span
                          dir="ltr"
                          title={group.coordinates}
                          className="font-mono-tabular text-[11px] text-slate-600"
                        >
                          {formatCompactCoordinates(group.coordinates)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyCoords(group.groupKey, group.coordinates)}
                            title="نسخ الإحداثيات"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded transition-colors"
                          >
                            {copiedKey === group.groupKey ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                                <span className="text-emerald-700">تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" aria-hidden="true" />
                                <span>نسخ</span>
                              </>
                            )}
                          </button>

                          {mapsUrl && (
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="فتح على خرائط جوجل"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-teal-700 hover:text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded transition-colors"
                            >
                              <MapPin className="w-3 h-3" aria-hidden="true" />
                              <span>خرائط جوجل</span>
                              <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {group.notes.trim() && (
                      <p className="text-xs text-slate-600 bg-amber-50/50 border border-amber-200/70 rounded px-2.5 py-1.5 leading-relaxed">
                        {group.notes}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Lightbox Photo Modal */}
      {lightboxUrl && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4"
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
              alt="صورة المدرسة"
              className="w-full max-h-[80vh] object-contain bg-slate-950"
            />
          </div>
        </div>
      )}

      {/* Print-Only Official Compact Table for Clean A4 Output */}
      <section className="print-only print-table-wrapper bg-white border border-slate-300 rounded overflow-hidden">
        <table className="w-full text-right border-collapse">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300 text-xs font-semibold text-slate-800">
              <th className="py-2 px-2 text-center w-8">ت</th>
              <th className="py-2 px-2">اسم المدرسة</th>
              <th className="py-2 px-2">الحي</th>
              <th className="py-2 px-2">المدير</th>
              <th className="py-2 px-2">الهاتف</th>
              <th className="py-2 px-2 text-center">Zone</th>
              <th className="py-2 px-2 text-center">FAT</th>
              <th className="py-2 px-2 text-center">الحالة</th>
              <th className="py-2 px-2">الإحداثيات</th>
              <th className="py-2 px-2">الملاحظات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-[11px]">
            {filteredGroups.map((group) => (
              <tr key={group.groupKey}>
                <td className="py-1.5 px-2 text-center font-mono-tabular">{group.siteSerial}</td>
                <td className="py-1.5 px-2 font-semibold">
                  {group.schools.map((s) => s.name).join(' / ')}
                </td>
                <td className="py-1.5 px-2">{group.neighborhood || '—'}</td>
                <td className="py-1.5 px-2">
                  {group.schools
                    .map((s) => s.principal.trim())
                    .filter(Boolean)
                    .join(' / ') || '—'}
                </td>
                <td className="py-1.5 px-2 font-mono-tabular" dir="ltr">
                  {group.schools
                    .map((s) => s.phone.trim())
                    .filter(Boolean)
                    .join(' / ') || '—'}
                </td>
                <td className="py-1.5 px-2 text-center font-mono-tabular">
                  {group.zone.trim() || 'غير محدد'}
                </td>
                <td className="py-1.5 px-2 text-center font-mono-tabular">
                  {group.fat.trim() || 'غير محدد'}
                </td>
                <td className="py-1.5 px-2 text-center">
                  {STATUS_CONFIG[group.status]?.label ?? 'بانتظار التجهيز'}
                </td>
                <td className="py-1.5 px-2 font-mono-tabular" dir="ltr">
                  {formatCompactCoordinates(group.coordinates)}
                </td>
                <td className="py-1.5 px-2">{group.notes.trim() || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Official Print Footer */}
      <footer className="print-only pt-8 mt-6 border-t border-slate-300">
        <div className="grid grid-cols-3 gap-8 text-center text-xs text-slate-700">
          <div className="space-y-8">
            <p className="font-semibold">مسؤول التنفيذ الميداني</p>
            <p className="border-t border-slate-400 pt-1 mx-6">الاسم والتوقيع</p>
          </div>
          <div className="space-y-8">
            <p className="font-semibold">ممثل تربية قضاء البطحاء</p>
            <p className="border-t border-slate-400 pt-1 mx-6">الاسم والتوقيع</p>
          </div>
          <div className="space-y-8">
            <p className="font-semibold">المصادقة والختم الرسمي</p>
            <p className="border-t border-slate-400 pt-1 mx-6">التاريخ والختم</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
