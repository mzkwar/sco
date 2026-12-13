import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import AdminAuthGate from './components/AdminAuthGate.tsx';
import AdminView from './components/AdminView.tsx';
import PublicView from './components/PublicView.tsx';
import { auth } from './firebase.ts';
import { checkIsUserAdmin, subscribeToSchools } from './services/firestoreSchools.ts';
import type { School } from './types/school.ts';

type PageRoute = 'public' | 'admin';

function resolveRouteFromLocation(): PageRoute {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (path === '/admin' || hash.startsWith('#/admin')) {
    return 'admin';
  }
  return 'public';
}

export default function App() {
  const [route, setRoute] = useState<PageRoute>(() => resolveRouteFromLocation());
  const [schools, setSchools] = useState<School[]>([]);
  const [lastUpdated, setLastUpdated] = useState<string>(new Date().toISOString());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subVersion, setSubVersion] = useState(0);

  // Firebase Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const navigate = useCallback((target: PageRoute, sectionId?: string) => {
    const nextHash = target === 'admin' ? '#/admin' : '#/public';
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
    setRoute(target);
    if (sectionId) {
      window.requestAnimationFrame(() => {
        const el = document.getElementById(sectionId);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const onNavChange = () => {
      setRoute(resolveRouteFromLocation());
    };
    window.addEventListener('popstate', onNavChange);
    window.addEventListener('hashchange', onNavChange);
    return () => {
      window.removeEventListener('popstate', onNavChange);
      window.removeEventListener('hashchange', onNavChange);
    };
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        const adminOk = await checkIsUserAdmin(nextUser);
        setIsAdmin(adminOk);
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Firestore real-time listener for schools
  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsubscribe = subscribeToSchools(
      (nextSchools, nextUpdated) => {
        setSchools(nextSchools);
        setLastUpdated(nextUpdated);
        setLoading(false);
        setError(null);
      },
      (errMsg) => {
        setError(errMsg);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [subVersion]);

  async function handleLogout() {
    await signOut(auth);
    navigate('public');
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="no-print bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigate('public')}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 hover:text-teal-700 transition-colors whitespace-nowrap shrink-0"
          >
            مشروع FTTH · مدارس البطحاء
          </button>

          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <button
              type="button"
              onClick={() => navigate('public')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                route === 'public'
                  ? 'border-teal-700 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              صفحة العرض العام
            </button>

            <button
              type="button"
              onClick={() => navigate('admin')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                route === 'admin'
                  ? 'border-teal-700 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              لوحة تحكم المدير
            </button>

            <button
              type="button"
              onClick={() => navigate('public', 'stats-section')}
              className="py-1 border-b-2 border-transparent hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              الإحصائيات
            </button>

            <button
              type="button"
              onClick={() => navigate('public', 'schools-table')}
              className="py-1 border-b-2 border-transparent hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              بطاقات المدارس
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            {route === 'public' ? (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {user && isAdmin ? 'إدارة المدارس' : 'دخول المدير'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('public')}
                className="px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                صفحة العرض العام
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {route === 'public' ? (
          <PublicView
            schools={schools}
            lastUpdated={lastUpdated}
            loading={loading}
            error={error}
            onRetry={() => setSubVersion((v) => v + 1)}
            onGoToAdmin={() => navigate('admin')}
          />
        ) : !authReady ? (
          <div className="max-w-md mx-auto my-16 px-4">
            <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
          </div>
        ) : !user || !isAdmin ? (
          <AdminAuthGate
            user={user}
            isAdmin={isAdmin}
            onBackToPublic={() => navigate('public')}
          />
        ) : (
          <AdminView
            user={user}
            schools={schools}
            lastUpdated={lastUpdated}
            onLogout={handleLogout}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="no-print border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            وزارة الاتصالات (ITPC) · مديرية اتصالات ذي قار (شعبة FTTX) · شركة إيرثلنك — مركز وار لخدمات الأنترنت - قضاء البطحاء
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('public')}
              className="hover:text-slate-900 transition-colors"
            >
              صفحة العرض العام
            </button>
            <button
              type="button"
              onClick={() => navigate('admin')}
              className="hover:text-slate-900 transition-colors"
            >
              لوحة تحكم المدير
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
