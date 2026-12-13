import { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Sparkles, Trash2, X } from 'lucide-react';
import { KML_FATS, KML_ZONES, OUT_OF_COVERAGE_VALUE } from '../data/kmlNetworkData.ts';
import type { School, SchoolStatus } from '../types/school.ts';
import { analyzeSchoolNetworkLocation, formatDistanceArabic } from '../utils/geoUtils.ts';
import { deleteUploadedPhoto, uploadSchoolPhoto } from '../utils/imageUpload.ts';

export interface SchoolFormValues {
  serial?: number;
  name: string;
  stage: string;
  gender: string;
  neighborhood: string;
  coordinates: string;
  phone: string;
  principal: string;
  zone: string;
  fat: string;
  status: SchoolStatus;
  notes: string;
  photos: string[];
}

interface SchoolFormModalProps {
  open: boolean;
  school: School | null;
  existingNeighborhoods: string[];
  onClose: () => void;
  onSubmit: (values: SchoolFormValues) => Promise<void>;
}

const EMPTY_VALUES: SchoolFormValues = {
  name: '',
  stage: 'ابتدائية',
  gender: 'بنين',
  neighborhood: 'مركز البطحاء',
  coordinates: '',
  phone: '',
  principal: '',
  zone: '',
  fat: '',
  status: 'pending',
  notes: '',
  photos: [],
};

export default function SchoolFormModal({
  open,
  school,
  existingNeighborhoods,
  onClose,
  onSubmit,
}: SchoolFormModalProps) {
  const [values, setValues] = useState<SchoolFormValues>(EMPTY_VALUES);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      if (school) {
        setValues({
          serial: school.serial,
          name: school.name,
          stage: school.stage || 'ابتدائية',
          gender: school.gender || 'بنين',
          neighborhood: school.neighborhood || 'مركز البطحاء',
          coordinates: school.coordinates || '',
          phone: school.phone || '',
          principal: school.principal || '',
          zone: school.zone || '',
          fat: school.fat || '',
          status: school.status,
          notes: school.notes || '',
          photos: Array.isArray(school.photos) ? school.photos.slice(0, 2) : [],
        });
      } else {
        setValues(EMPTY_VALUES);
      }
      setError(null);
    }
  }, [open, school]);

  const geo = useMemo(
    () => analyzeSchoolNetworkLocation(values.coordinates, values.zone),
    [values.coordinates, values.zone]
  );

  const activeZoneFilter =
    values.zone.trim() !== '' && values.zone.trim() !== OUT_OF_COVERAGE_VALUE
      ? values.zone.trim()
      : geo.detectedZone;

  const zoneFats = useMemo(() => {
    if (!activeZoneFilter) return [];
    return geo.fatsByDistance.filter((f) => f.zoneId === activeZoneFilter);
  }, [activeZoneFilter, geo.fatsByDistance]);

  const otherFats = useMemo(() => {
    if (!activeZoneFilter) return geo.fatsByDistance;
    return geo.fatsByDistance.filter((f) => f.zoneId !== activeZoneFilter);
  }, [activeZoneFilter, geo.fatsByDistance]);

  const knownZoneIds = useMemo(() => new Set(KML_ZONES.map((z) => z.zoneId)), []);
  const knownFatIds = useMemo(() => new Set(KML_FATS.map((f) => f.fatId)), []);

  if (!open) return null;

  function applySuggestedLocation() {
    if (!geo.hasCoordinates) return;
    if (geo.detectedZone) {
      setValues((v) => ({
        ...v,
        zone: geo.detectedZone ?? '',
        fat: geo.recommendedFat?.fatId ?? v.fat,
      }));
    } else {
      setValues((v) => ({
        ...v,
        zone: OUT_OF_COVERAGE_VALUE,
        fat: OUT_OF_COVERAGE_VALUE,
      }));
    }
  }

  async function handlePhotoFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (values.photos.length >= 2) {
      setError('الحد الأقصى هو صورتان فقط لكل مدرسة.');
      return;
    }
    setUploadingPhoto(true);
    setError(null);
    try {
      const url = await uploadSchoolPhoto(file);
      setValues((v) => ({
        ...v,
        photos: [...v.photos, url].slice(0, 2),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر رفع الصورة.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleRemovePhoto(url: string) {
    setValues((v) => ({
      ...v,
      photos: v.photos.filter((item) => item !== url),
    }));
    await deleteUploadedPhoto(url);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!values.name.trim()) {
      setError('يرجى إدخال اسم المدرسة.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        ...values,
        name: values.name.trim(),
        neighborhood: values.neighborhood.trim() || 'مركز البطحاء',
        coordinates: values.coordinates.trim(),
        phone: values.phone.trim(),
        principal: values.principal.trim(),
        zone: values.zone.trim(),
        fat: values.fat.trim(),
        notes: values.notes.trim(),
        photos: values.photos.slice(0, 2),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ بيانات المدرسة.');
    } finally {
      setSaving(false);
    }
  }

  const trimmedZone = values.zone.trim();
  const trimmedFat = values.fat.trim();
  const hasCustomZone =
    trimmedZone !== '' && trimmedZone !== OUT_OF_COVERAGE_VALUE && !knownZoneIds.has(trimmedZone);
  const hasCustomFat =
    trimmedFat !== '' && trimmedFat !== OUT_OF_COVERAGE_VALUE && !knownFatIds.has(trimmedFat);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="school-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="school-modal-title" className="text-base font-bold text-slate-900">
            {school ? `تعديل بيانات: ${school.name}` : 'إضافة مدرسة جديدة'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}

          {geo.hasCoordinates && (
            <div
              className={`p-3 rounded-md border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                geo.isOutsideCoverage
                  ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                  : 'bg-teal-50/60 border-teal-200 text-teal-950'
              }`}
            >
              <div className="space-y-0.5">
                <p>
                  مقترح الشبكة (للمدير فقط):{' '}
                  <strong>
                    {geo.detectedZone
                      ? `ضمن ${geo.detectedZone}`
                      : `${OUT_OF_COVERAGE_VALUE}${geo.nearestZone ? ` (أقرب زون: ${geo.nearestZone.zoneId} · ${formatDistanceArabic(geo.nearestZone.distanceMeters)})` : ''}`}
                  </strong>
                </p>
                {geo.recommendedFat && (
                  <p>
                    أقرب FAT مقترح:{' '}
                    <strong dir="ltr" className="font-mono-tabular">
                      {geo.recommendedFat.fatId}
                    </strong>{' '}
                    ({formatDistanceArabic(geo.recommendedFat.distanceMeters)})
                    {geo.recommendationReason ? ` — ${geo.recommendationReason}` : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={applySuggestedLocation}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-white hover:bg-teal-50 border border-teal-300 rounded transition-colors shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>الموافقة واعتماد المقترح</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {school && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  التسلسل (ت)
                </label>
                <input
                  type="number"
                  min={1}
                  value={values.serial ?? school.serial}
                  onChange={(e) =>
                    setValues((v) => ({
                      ...v,
                      serial: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                />
              </div>
            )}

            <div className={school ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                اسم المدرسة <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={values.name}
                onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
                placeholder="مثال: مدرسة البطحاء الابتدائية للبنين"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">المرحلة</label>
              <select
                value={values.stage}
                onChange={(e) => setValues((v) => ({ ...v, stage: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-teal-700"
              >
                <option value="ابتدائية">ابتدائية</option>
                <option value="متوسطة">متوسطة</option>
                <option value="ثانوية">ثانوية</option>
                <option value="إعدادية">إعدادية</option>
                <option value="رياض أطفال">رياض أطفال</option>
                <option value="تعليم مسرع">تعليم مسرع</option>
                <option value="أخرى">أخرى</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">النوع</label>
              <select
                value={values.gender}
                onChange={(e) => setValues((v) => ({ ...v, gender: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-teal-700"
              >
                <option value="بنين">بنين</option>
                <option value="بنات">بنات</option>
                <option value="مختلطة">مختلطة</option>
                <option value="غير محدد">غير محدد</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                الحي / المنطقة
              </label>
              <input
                type="text"
                list="neighborhood-options"
                maxLength={100}
                value={values.neighborhood}
                onChange={(e) => setValues((v) => ({ ...v, neighborhood: e.target.value }))}
                placeholder="مركز البطحاء"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
              <datalist id="neighborhood-options">
                {existingNeighborhoods.map((hood) => (
                  <option key={hood} value={hood} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                حالة التنفيذ
              </label>
              <select
                value={values.status}
                onChange={(e) =>
                  setValues((v) => ({ ...v, status: e.target.value as SchoolStatus }))
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-teal-700"
              >
                <option value="pending">بانتظار التجهيز</option>
                <option value="in_progress">قيد التنفيذ</option>
                <option value="completed">تم الربط</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                رقم Zone (قائمة منسدلة)
              </label>
              <select
                value={values.zone}
                onChange={(e) => setValues((v) => ({ ...v, zone: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-md bg-white focus:outline-none focus:border-teal-700"
              >
                <option value="">غير محدد</option>
                <option value={OUT_OF_COVERAGE_VALUE}>
                  {OUT_OF_COVERAGE_VALUE}
                  {geo.isOutsideCoverage ? ' ★ (خارج حدود الزونات)' : ''}
                </option>
                {hasCustomZone && <option value={trimmedZone}>{trimmedZone} (مخصص)</option>}
                {KML_ZONES.map((z) => (
                  <option key={z.zoneId} value={z.zoneId}>
                    {z.zoneId}
                    {geo.detectedZone === z.zoneId ? ' ★ (موقع المدرسة)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                رقم FAT (قائمة منسدلة مرتبة بالأقرب)
              </label>
              <select
                value={values.fat}
                onChange={(e) => setValues((v) => ({ ...v, fat: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-md bg-white focus:outline-none focus:border-teal-700"
              >
                <option value="">غير محدد</option>
                <option value={OUT_OF_COVERAGE_VALUE}>{OUT_OF_COVERAGE_VALUE}</option>
                {hasCustomFat && <option value={trimmedFat}>{trimmedFat} (مخصص)</option>}
                {zoneFats.length > 0 && (
                  <optgroup label={`FATs زون ${activeZoneFilter} (الأقرب أولاً)`}>
                    {zoneFats.map((f, idx) => (
                      <option key={f.fatId} value={f.fatId}>
                        {f.fatId}
                        {geo.hasCoordinates ? ` · ${formatDistanceArabic(f.distanceMeters)}` : ''}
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
                      ? 'أقرب FATs من الزونات المجاورة'
                      : 'جميع الـ FATs (الأقرب أولاً)'
                  }
                >
                  {otherFats.map((f, idx) => (
                    <option key={f.fatId} value={f.fatId}>
                      {f.fatId}
                      {geo.hasCoordinates ? ` · ${formatDistanceArabic(f.distanceMeters)}` : ''}
                      {zoneFats.length === 0 && idx === 0 && geo.hasCoordinates ? ' ★ الأقرب' : ''}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                الإحداثيات (خط العرض، خط الطول)
              </label>
              <input
                type="text"
                dir="ltr"
                maxLength={80}
                value={values.coordinates}
                onChange={(e) => setValues((v) => ({ ...v, coordinates: e.target.value }))}
                placeholder="31.1187, 45.8752"
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                رقم الهاتف للتواصل
              </label>
              <input
                type="tel"
                dir="ltr"
                maxLength={40}
                value={values.phone}
                onChange={(e) => setValues((v) => ({ ...v, phone: e.target.value }))}
                placeholder="07801234567"
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                اسم مدير المدرسة / المسؤول
              </label>
              <input
                type="text"
                maxLength={120}
                value={values.principal}
                onChange={(e) => setValues((v) => ({ ...v, principal: e.target.value }))}
                placeholder="الاسم الثلاثي"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                الملاحظات الفنية والميدانية
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={values.notes}
                onChange={(e) => setValues((v) => ({ ...v, notes: e.target.value }))}
                placeholder="أدخل أي ملاحظات حول سحب الكابل أو الفحص أو التفعيل..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              />
            </div>

            {/* Photos Upload (Max 2) */}
            <div className="sm:col-span-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700">
                  صور الموقع / التجهيز (بحد أقصى صورتان)
                </label>
                <span className="text-[11px] font-mono-tabular text-slate-500">
                  {values.photos.length} / 2
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {values.photos.map((url, idx) => (
                  <div
                    key={url}
                    className="relative w-24 h-20 rounded-md overflow-hidden border border-slate-200 bg-slate-100"
                  >
                    <img
                      src={url}
                      alt={`صورة ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRemovePhoto(url)}
                      aria-label="حذف الصورة"
                      className="absolute top-1 left-1 p-1 bg-slate-900/75 text-white rounded hover:bg-red-600 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}

                {values.photos.length < 2 && (
                  <label className="w-28 h-20 rounded-md border border-dashed border-slate-300 hover:border-teal-600 hover:bg-teal-50/40 flex flex-col items-center justify-center gap-1 text-xs text-slate-600 cursor-pointer transition-colors">
                    <ImagePlus className="w-4 h-4 text-teal-700" />
                    <span>{uploadingPhoto ? 'جارٍ الرفع...' : 'رفع صورة'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingPhoto}
                      onChange={handlePhotoFileSelect}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving || uploadingPhoto}
              className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md transition-colors"
            >
              {saving ? 'جارٍ الحفظ...' : school ? 'حفظ التعديلات' : 'إضافة المدرسة'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
