import { useState } from 'react';
import type { User } from 'firebase/auth';
import { signInWithPopup, signOut } from 'firebase/auth';
import { LogOut, ShieldAlert, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../firebase.ts';

interface AdminAuthGateProps {
  user: User | null;
  isAdmin: boolean;
  onBackToPublic: () => void;
}

export default function AdminAuthGate({
  user,
  isAdmin,
  onBackToPublic,
}: AdminAuthGateProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setError(null);
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user') {
        setError('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else if (code === 'auth/popup-blocked') {
        setError('قام المتصفح بحظر نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة.');
      } else {
        setError('تعذر تسجيل الدخول عبر حساب جوجل. يرجى المحاولة مجدداً.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    setError(null);
    setSubmitting(true);
    try {
      await signOut(auth);
    } finally {
      setSubmitting(false);
    }
  }

  const unauthorizedUser = Boolean(user && !isAdmin);

  return (
    <div className="max-w-md mx-auto my-12 px-4">
      <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-6">
        <div className="space-y-2 text-center">
          <div
            className={`w-11 h-11 rounded-lg border flex items-center justify-center mx-auto ${
              unauthorizedUser
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-teal-50 border-teal-200 text-teal-700'
            }`}
          >
            {unauthorizedUser ? (
              <ShieldAlert className="w-5 h-5" />
            ) : (
              <ShieldCheck className="w-5 h-5" />
            )}
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            {unauthorizedUser ? 'حساب غير مخول بالإدارة' : 'تسجيل دخول المدير'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {unauthorizedUser
              ? 'تم تسجيل الدخول بالحساب التالي، ولكن لا يملك صلاحية تعديل بيانات مدارس قضاء البطحاء.'
              : 'سجل الدخول بحساب جوجل المعتمد للمدير للوصول إلى لوحة إدارة Zone و FAT والمقترحات ورفع صور المدارس.'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md"
          >
            {error}
          </div>
        )}

        {unauthorizedUser && user ? (
          <div className="space-y-4">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-center space-y-1">
              <p className="text-xs font-semibold text-slate-800">{user.displayName || 'مستخدم'}</p>
              <p dir="ltr" className="text-xs font-mono-tabular text-slate-500">
                {user.email}
              </p>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleSignOut}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-50 rounded-md transition-colors"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>تسجيل الخروج وتبديل الحساب</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogleSignIn}
            className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md transition-colors"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>{submitting ? 'جارٍ فتح نافذة الدخول...' : 'تسجيل الدخول عبر Google'}</span>
          </button>
        )}

        <div className="pt-4 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={onBackToPublic}
            className="text-xs font-medium text-slate-600 hover:text-teal-700 transition-colors"
          >
            العودة إلى صفحة العرض العام (للقراءة فقط)
          </button>
        </div>
      </div>
    </div>
  );
}
