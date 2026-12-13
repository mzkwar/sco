import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { INITIAL_SCHOOLS } from '../data/initialSchools.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  db,
  handleFirestoreError,
} from '../firebase.ts';
import type { School, SchoolStatus } from '../types/school.ts';
import { parseCoordinates } from '../utils/schoolUtils.ts';

function sanitizeString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function sanitizeStatus(val: unknown): SchoolStatus {
  if (val === 'completed' || val === 'in_progress' || val === 'pending') return val;
  return 'pending';
}

function sanitizePhotos(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter(
      (item): item is string =>
        typeof item === 'string' &&
        /^\/uploads\/[a-zA-Z0-9._-]+$/.test(item.trim()) &&
        item.trim().length <= 300
    )
    .map((item) => item.trim())
    .slice(0, 2);
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return new Date().toISOString();
}

function mapDocToSchool(raw: Record<string, unknown>, docId: string): School {
  return {
    id: sanitizeString(raw.id, 128, docId),
    serial:
      typeof raw.serial === 'number' && Number.isInteger(raw.serial) && raw.serial >= 1
        ? raw.serial
        : 1,
    name: sanitizeString(raw.name, 160),
    stage: sanitizeString(raw.stage, 60, 'ابتدائية'),
    gender: sanitizeString(raw.gender, 40, 'غير محدد'),
    neighborhood: sanitizeString(raw.neighborhood, 100, 'مركز البطحاء'),
    coordinates: sanitizeString(raw.coordinates, 80),
    phone: sanitizeString(raw.phone, 40),
    principal: sanitizeString(raw.principal, 120),
    zone: sanitizeString(raw.zone, 40),
    fat: sanitizeString(raw.fat, 40),
    status: sanitizeStatus(raw.status),
    notes: sanitizeString(raw.notes, 500),
    photos: sanitizePhotos(raw.photos),
    updatedAt: timestampToIso(raw.updatedAt),
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

function buildSchoolPayload(
  school: {
    id: string;
    serial: number;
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
    photos?: string[];
  },
  user: User
) {
  return {
    id: sanitizeString(school.id, 128),
    serial: Math.max(1, Math.min(10000, Math.round(school.serial))),
    name: sanitizeString(school.name, 160),
    stage: sanitizeString(school.stage, 60) || 'ابتدائية',
    gender: sanitizeString(school.gender, 40) || 'غير محدد',
    neighborhood: sanitizeString(school.neighborhood, 100) || 'مركز البطحاء',
    coordinates: sanitizeString(school.coordinates, 80),
    phone: sanitizeString(school.phone, 40),
    principal: sanitizeString(school.principal, 120),
    zone: sanitizeString(school.zone, 40),
    fat: sanitizeString(school.fat, 40),
    status: sanitizeStatus(school.status),
    notes: sanitizeString(school.notes, 500),
    photos: sanitizePhotos(school.photos ?? []),
    updatedAt: serverTimestamp(),
    updatedBy: sanitizeString(user.email || user.uid, 160),
  };
}

export async function checkIsUserAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function subscribeToSchools(
  onData: (schools: School[], lastUpdated: string) => void,
  onError: (message: string) => void
): () => void {
  const path = 'schools';
  const q = query(collection(db, path), orderBy('serial', 'asc'), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: School[] = [];
      let latestIso = '';
      for (const docSnap of snapshot.docs) {
        const mapped = mapDocToSchool(docSnap.data() as Record<string, unknown>, docSnap.id);
        list.push(mapped);
        if (!latestIso || mapped.updatedAt > latestIso) {
          latestIso = mapped.updatedAt;
        }
      }
      onData(list, latestIso || new Date().toISOString());
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        const msg =
          wrapped instanceof Error && wrapped.message.includes('Quota')
            ? 'تم بلوغ الحد اليومي لقراءة قاعدة البيانات.'
            : 'تعذر تحميل بيانات المدارس من قاعدة البيانات.';
        onError(msg);
      }
    }
  );
}

export async function seedInitialSchoolsIfEmpty(user: User): Promise<boolean> {
  try {
    const metaRef = doc(db, 'meta', 'seed');
    const metaSnap = await getDoc(metaRef);
    const existingSnap = await getDocs(query(collection(db, 'schools'), limit(1)));
    if (metaSnap.exists() && !existingSnap.empty) {
      return false;
    }

    const batch = writeBatch(db);
    INITIAL_SCHOOLS.forEach((s, idx) => {
      const ref = doc(db, 'schools', s.id);
      batch.set(
        ref,
        buildSchoolPayload(
          {
            ...s,
            serial: idx + 1,
            photos: s.photos ?? [],
          },
          user
        )
      );
    });
    batch.set(metaRef, {
      seeded: true,
      version: 1,
      seededAt: serverTimestamp(),
      seededBy: sanitizeString(user.email || user.uid, 160),
    });
    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'schools');
  }
}

export async function restoreOfficialSchools(
  currentSchools: School[],
  user: User
): Promise<void> {
  try {
    const initialIds = new Set(INITIAL_SCHOOLS.map((s) => s.id));
    const batch = writeBatch(db);
    for (const existing of currentSchools) {
      if (!initialIds.has(existing.id)) {
        batch.delete(doc(db, 'schools', existing.id));
      }
    }
    INITIAL_SCHOOLS.forEach((s, idx) => {
      batch.set(
        doc(db, 'schools', s.id),
        buildSchoolPayload(
          {
            ...s,
            serial: idx + 1,
            photos: [],
          },
          user
        )
      );
    });
    batch.set(doc(db, 'meta', 'seed'), {
      seeded: true,
      version: 1,
      seededAt: serverTimestamp(),
      seededBy: sanitizeString(user.email || user.uid, 160),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'schools');
  }
}

export async function updateSchoolGroupFields(
  groupSchools: School[],
  patch: Partial<Pick<School, 'zone' | 'fat' | 'status' | 'notes' | 'photos'>>,
  user: User
): Promise<void> {
  if (groupSchools.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const school of groupSchools) {
      const ref = doc(db, 'schools', school.id);
      const nextPayload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
        updatedBy: sanitizeString(user.email || user.uid, 160),
      };
      if (patch.zone !== undefined) nextPayload.zone = sanitizeString(patch.zone, 40);
      if (patch.fat !== undefined) nextPayload.fat = sanitizeString(patch.fat, 40);
      if (patch.status !== undefined) nextPayload.status = sanitizeStatus(patch.status);
      if (patch.notes !== undefined) nextPayload.notes = sanitizeString(patch.notes, 500);
      if (patch.photos !== undefined) nextPayload.photos = sanitizePhotos(patch.photos);
      batch.update(ref, nextPayload);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${groupSchools[0].id}`);
  }
}

export async function createSchoolDoc(
  values: {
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
    photos?: string[];
  },
  allSchools: School[],
  user: User
): Promise<void> {
  const id = `sch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const maxSerial = allSchools.reduce((m, s) => Math.max(m, s.serial), 0);
  try {
    const batch = writeBatch(db);
    const parsedNew = parseCoordinates(values.coordinates);
    // Sync shared coordinates schools if status/zone/fat were explicitly set on the new school
    const matchingCoords = parsedNew
      ? allSchools.filter((s) => {
          const p = parseCoordinates(s.coordinates);
          return (
            p &&
            p.lat.toFixed(6) === parsedNew.lat.toFixed(6) &&
            p.lng.toFixed(6) === parsedNew.lng.toFixed(6)
          );
        })
      : [];

    let syncedStatus = values.status;
    let syncedZone = values.zone;
    let syncedFat = values.fat;
    let syncedPhotos = values.photos ?? [];
    if (matchingCoords.length > 0) {
      const firstMatch = matchingCoords[0];
      if (!syncedZone.trim() && firstMatch.zone.trim()) syncedZone = firstMatch.zone;
      if (!syncedFat.trim() && firstMatch.fat.trim()) syncedFat = firstMatch.fat;
      if (syncedStatus === 'pending' && firstMatch.status !== 'pending') {
        syncedStatus = firstMatch.status;
      }
      if (syncedPhotos.length === 0 && firstMatch.photos && firstMatch.photos.length > 0) {
        syncedPhotos = firstMatch.photos;
      }
      // If user explicitly marked new one completed, mark co-located schools completed too
      if (values.status === 'completed') {
        for (const peer of matchingCoords) {
          batch.update(doc(db, 'schools', peer.id), {
            status: 'completed',
            updatedAt: serverTimestamp(),
            updatedBy: sanitizeString(user.email || user.uid, 160),
          });
        }
      }
    }

    batch.set(
      doc(db, 'schools', id),
      buildSchoolPayload(
        {
          id,
          serial: maxSerial + 1,
          ...values,
          status: syncedStatus,
          zone: syncedZone,
          fat: syncedFat,
          photos: syncedPhotos,
        },
        user
      )
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${id}`);
  }
}

export async function updateSchoolWithCoordinateSync(
  school: School,
  values: {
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
    photos?: string[];
  },
  allSchools: School[],
  user: User
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const updatedBy = sanitizeString(user.email || user.uid, 160);

    batch.update(doc(db, 'schools', school.id), {
      serial: Math.max(1, Math.min(10000, Math.round(values.serial ?? school.serial))),
      name: sanitizeString(values.name, 160),
      stage: sanitizeString(values.stage, 60) || 'ابتدائية',
      gender: sanitizeString(values.gender, 40) || 'غير محدد',
      neighborhood: sanitizeString(values.neighborhood, 100) || 'مركز البطحاء',
      coordinates: sanitizeString(values.coordinates, 80),
      phone: sanitizeString(values.phone, 40),
      principal: sanitizeString(values.principal, 120),
      zone: sanitizeString(values.zone, 40),
      fat: sanitizeString(values.fat, 40),
      status: sanitizeStatus(values.status),
      notes: sanitizeString(values.notes, 500),
      photos: sanitizePhotos(values.photos ?? school.photos ?? []),
      updatedAt: serverTimestamp(),
      updatedBy,
    });

    // Sync status/zone/fat/photos with any other school sharing identical coordinates
    const parsedTarget = parseCoordinates(values.coordinates);
    if (parsedTarget) {
      const targetKey = `${parsedTarget.lat.toFixed(6)},${parsedTarget.lng.toFixed(6)}`;
      for (const peer of allSchools) {
        if (peer.id === school.id) continue;
        const p = parseCoordinates(peer.coordinates);
        if (!p) continue;
        const peerKey = `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
        if (peerKey === targetKey) {
          batch.update(doc(db, 'schools', peer.id), {
            zone: sanitizeString(values.zone, 40),
            fat: sanitizeString(values.fat, 40),
            status: sanitizeStatus(values.status),
            photos: sanitizePhotos(values.photos ?? school.photos ?? []),
            updatedAt: serverTimestamp(),
            updatedBy,
          });
        }
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${school.id}`);
  }
}

export async function deleteSchoolAndReindex(
  schoolId: string,
  allSchools: School[],
  user: User
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'schools', schoolId));
    const remaining = allSchools.filter((s) => s.id !== schoolId);
    remaining.forEach((s, idx) => {
      const nextSerial = idx + 1;
      if (s.serial !== nextSerial) {
        batch.update(doc(db, 'schools', s.id), {
          serial: nextSerial,
          updatedAt: serverTimestamp(),
          updatedBy: sanitizeString(user.email || user.uid, 160),
        });
      }
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `schools/${schoolId}`);
  }
}

export async function batchApplySuggestions(
  updates: Array<{ id: string; zone: string; fat: string }>,
  user: User
): Promise<void> {
  if (updates.length === 0) return;
  try {
    const batch = writeBatch(db);
    const updatedBy = sanitizeString(user.email || user.uid, 160);
    for (const item of updates) {
      batch.update(doc(db, 'schools', item.id), {
        zone: sanitizeString(item.zone, 40),
        fat: sanitizeString(item.fat, 40),
        updatedAt: serverTimestamp(),
        updatedBy,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'schools');
  }
}

export async function importSchoolsToFirestore(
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
  replaceAll: boolean,
  existingSchools: School[],
  user: User
): Promise<void> {
  try {
    const batch = writeBatch(db);
    let nextSerial = 1;
    if (replaceAll) {
      for (const existing of existingSchools) {
        batch.delete(doc(db, 'schools', existing.id));
      }
    } else {
      nextSerial = existingSchools.reduce((m, s) => Math.max(m, s.serial), 0) + 1;
    }

    rows.slice(0, 300).forEach((row, idx) => {
      const id = `sch-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      batch.set(
        doc(db, 'schools', id),
        buildSchoolPayload(
          {
            id,
            serial: nextSerial + idx,
            name: row.name,
            stage: 'ابتدائية',
            gender: 'غير محدد',
            neighborhood: row.neighborhood || 'مركز البطحاء',
            coordinates: row.coordinates || '',
            phone: row.phone || '',
            principal: '',
            zone: row.zone || '',
            fat: row.fat || '',
            status: row.status,
            notes: row.notes || '',
            photos: [],
          },
          user
        )
      );
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'schools');
  }
}
