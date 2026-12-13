import { useState } from 'react';
import { X } from 'lucide-react';
import type { SchoolStatus } from '../types/school.ts';

interface BulkImportModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (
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
  ) => Promise<void>;
}

function parseStatus(raw: string): SchoolStatus {
  const s = raw.trim().toLowerCase();
  if (s === 'تم الربط' || s === 'منجز' || s === 'مكتمل' || s === 'completed') return 'completed';
  if (s === 'قيد التنفيذ' || s === 'in_progress' || s === 'جاري') return 'in_progress';
  return 'pending';
}

export default function BulkImportModal({ open, onClose, onImport }: BulkImportModalProps) {
  const [rawText, setRawText] = useState('');
  const [replaceAll, setReplaceAll] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setError('يرجى لصق بيانات المدارس أولاً.');
      return;
    }

    const parsed = lines.map((line) => {
      const cols = line.includes('\t') ? line.split('\t') : line.split(',');
      return {
        name: (cols[0] ?? '').trim(),
        neighborhood: (cols[1] ?? '').trim() || 'مركز البطحاء',
        zone: (cols[2] ?? '').trim(),
        fat: (cols[3] ?? '').trim(),
        status: parseStatus(cols[4] ?? ''),
        coordinates: (cols[5] ?? '').trim(),
        phone: (cols[6] ?? '').trim(),
        notes: (cols[7] ?? '').trim(),
      };
    }).filter((r) => r.name.length > 0);

    if (parsed.length === 0) {
      setError('تعذر استخراج أسماء مدارس صالحة من النص المدخل.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onImport(parsed, replaceAll);
      setRawText('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل استيراد القائمة.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="import-modal-title" className="text-base font-bold text-slate-900">
            استيراد قائمة مدارس من Excel أو CSV
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            الصق الصفوف مباشرة من جدول Excel (مفصولة بـ Tab) أو بصيغة CSV بالترتيب التالي لكل سطر:
            <br />
            <span className="font-mono-tabular text-slate-800">
              اسم المدرسة, الحي, Zone, FAT, الحالة (منجز/قيد التنفيذ/قيد الانتظار), الإحداثيات, الهاتف, الملاحظات
            </span>
          </p>

          {error && (
            <div className="p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}

          <textarea
            rows={8}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="مدرسة البطحاء الابتدائية, مركز البطحاء, Z-01, FAT-01, منجز, 31.0234 46.0182, 07801420101, تم التفعيل"
            className="w-full p-3 text-xs font-mono-tabular border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
          />

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={replaceAll}
              onChange={(e) => setReplaceAll(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
            />
            <span>استبدال القائمة الحالية بالكامل بدلاً من الإضافة عليها</span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md"
            >
              {submitting ? 'جارٍ الاستيراد...' : 'استيراد البيانات'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
