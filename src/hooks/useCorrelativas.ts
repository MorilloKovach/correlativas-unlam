import { useState, useCallback, useEffect, useMemo } from 'react';
import { getCarreraById, getCachedCarreraPlan, loadCarreraPlan } from '../data/carreras';
import type { Materia } from '../data/types';
import { useAuth } from '../contexts/AuthContext';
import { loadFirestore } from '../lib/firebase';

export type SubjectStatus = 'approved' | 'cursada' | 'recursada' | 'available' | 'locked' | 'planned';
export type AppMode = 'approve' | 'plan';

export interface SubjectState {
  status: 'approved' | 'cursada' | 'recursada';
  attempts: number;
  p1?: number;
  p2?: number;
  finalGrade?: number;
  isPromediable?: boolean;
}

export interface SyncFriendSubject {
  materia: Materia;
  bothPlanned: boolean;
  friendPlanned: boolean;
  myPlanned: boolean;
}

export interface SyncFriendInfo {
  loading: boolean;
  friendCareerId: string | null;
  friendCareerName: string | null;
  differentCareer: boolean;
  sharedSubjects: SyncFriendSubject[];
  sharedIds: Set<string>;
  friendPlannedIds: Set<string>;
}

function extractCareerProgress(
  data: Record<string, unknown>,
  careerId: string
): { progress: Record<string, SubjectState>; hasExplicitProgress: boolean } {
  const progressKey = `subjectProgress_${careerId}`;
  const rawProgress = data[progressKey];
  if (rawProgress && typeof rawProgress === 'object') {
    return { progress: rawProgress as Record<string, SubjectState>, hasExplicitProgress: true };
  }
  if (careerId === 'informatica' && data.subjectProgress && typeof data.subjectProgress === 'object') {
    return { progress: data.subjectProgress as Record<string, SubjectState>, hasExplicitProgress: true };
  }
  if (careerId === 'informatica' && Array.isArray(data.approvedIds)) {
    const migrated: Record<string, SubjectState> = {};
    for (const id of data.approvedIds) {
      if (typeof id === 'string') {
        migrated[id] = { status: 'approved', attempts: 0 };
      }
    }
    return { progress: migrated, hasExplicitProgress: true };
  }
  return { progress: {}, hasExplicitProgress: false };
}

const DIFFICULTY_SCORE_MAP: Record<string, number> = {
  'Fácil': 1,
  'Medio-Fácil': 2,
  'Medio': 3,
  'Medio-Difícil': 4,
  'Difícil': 5,
  'Difícil Suprema': 6,
};

function sanitizeSubjectState(state: SubjectState): SubjectState {
  const clean: SubjectState = {
    status: state.status,
    attempts: state.attempts ?? 0,
  };
  if (typeof state.p1 === 'number' && !Number.isNaN(state.p1)) clean.p1 = state.p1;
  if (typeof state.p2 === 'number' && !Number.isNaN(state.p2)) clean.p2 = state.p2;
  if (typeof state.finalGrade === 'number' && !Number.isNaN(state.finalGrade)) {
    clean.finalGrade = state.finalGrade;
  }
  if (state.isPromediable === true) {
    clean.isPromediable = true;
  }
  return clean;
}

function sanitizeProgressMap(map: Record<string, SubjectState>): Record<string, SubjectState> {
  const clean: Record<string, SubjectState> = {};
  for (const [id, state] of Object.entries(map)) {
    clean[id] = sanitizeSubjectState(state);
  }
  return clean;
}

export function useCorrelativas(
  viewingFriendId?: string | null,
  guestCareerId?: string | null,
  syncingFriendId?: string | null
) {
  const { user, userProfile, loading: authLoading } = useAuth();
  const [mode, setMode] = useState<AppMode>('approve');
  const [subjectProgress, setSubjectProgress] = useState<Record<string, SubjectState>>({});
  const [plannedIds, setPlannedIds] = useState<Set<string>>(new Set());
  const [syncFriendPlannedIds, setSyncFriendPlannedIds] = useState<Set<string>>(new Set());
  const [syncFriendProgress, setSyncFriendProgress] = useState<Record<string, SubjectState>>({});
  const [syncFriendCareerId, setSyncFriendCareerId] = useState<string | null>(null);
  const [syncFriendHasExplicitProgress, setSyncFriendHasExplicitProgress] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [dbLoaded, setDbLoaded] = useState(false);

  const initialCareerId = guestCareerId || userProfile?.careerId || 'informatica';
  const [targetCareerId, setTargetCareerId] = useState<string>(initialCareerId);

  const carrera = useMemo(() => getCarreraById(targetCareerId), [targetCareerId]);

  const [planEstudios, setPlanEstudios] = useState<Materia[]>(
    () => getCachedCarreraPlan(initialCareerId) ?? []
  );
  const [planLoading, setPlanLoading] = useState<boolean>(
    () => !getCachedCarreraPlan(initialCareerId)
  );

  // Cargar el plan de estudios de la carrera seleccionada bajo demanda
  useEffect(() => {
    const cached = getCachedCarreraPlan(targetCareerId);
    if (cached) {
      setPlanEstudios(cached);
      setPlanLoading(false);
      return;
    }

    let cancelled = false;
    setPlanLoading(true);
    loadCarreraPlan(targetCareerId)
      .then((plan) => {
        if (!cancelled) {
          setPlanEstudios(plan);
          setPlanLoading(false);
        }
      })
      .catch((error) => {
        console.error('Error loading career plan:', error);
        if (!cancelled) {
          setPlanEstudios([]);
          setPlanLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [targetCareerId]);

  // Índices O(1) para evitar .find() dentro de bucles y recursiones
  const materiaById = useMemo(() => {
    const map = new Map<string, Materia>();
    for (const m of planEstudios) {
      map.set(m.id, m);
    }
    return map;
  }, [planEstudios]);

  const dependentsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const m of planEstudios) {
      for (const c of m.correlativas) {
        const list = map.get(c);
        if (list) list.push(m.id);
        else map.set(c, [m.id]);
      }
    }
    return map;
  }, [planEstudios]);

  // Precomputar peso de desbloqueo transitivo de cada materia una sola vez por carrera
  const unlockCountById = useMemo(() => {
    const counts = new Map<string, number>();
    const calcWeight = (id: string, visited: Set<string>): number => {
      if (visited.has(id)) return 0;
      visited.add(id);
      let weight = 1;
      const deps = dependentsMap.get(id);
      if (deps) {
        for (const dep of deps) {
          weight += calcWeight(dep, visited);
        }
      }
      return weight;
    };
    for (const m of planEstudios) {
      counts.set(m.id, calcWeight(m.id, new Set()) - 1);
    }
    return counts;
  }, [planEstudios, dependentsMap]);

  // Cargar datos del usuario al iniciar sesión o al cambiar de amigo
  useEffect(() => {
    if (authLoading) return;

    if (!user && guestCareerId) {
      setSubjectProgress({});
      setPlannedIds(new Set());
      setTargetCareerId(guestCareerId);
      setDbLoaded(true);
      return;
    }

    const targetUid = viewingFriendId || user?.uid;

    if (targetUid) {
      let cancelled = false;
      const loadUserData = async () => {
        try {
          const { db, doc, getDoc } = await loadFirestore();
          const userDoc = await getDoc(doc(db, 'users', targetUid));
          if (cancelled) return;
          if (userDoc.exists()) {
            const data = userDoc.data() as Record<string, unknown>;
            const loadedCareerId = (data.careerId as string | undefined) || 'informatica';
            setTargetCareerId(loadedCareerId);

            const plannedKey = `plannedIds_${loadedCareerId}`;
            const { progress } = extractCareerProgress(data, loadedCareerId);
            setSubjectProgress(progress);

            if (Array.isArray(data[plannedKey])) {
              setPlannedIds(new Set(data[plannedKey] as string[]));
            } else {
              setPlannedIds(new Set());
            }
          } else {
            setSubjectProgress({});
            setPlannedIds(new Set());
          }
        } catch (error) {
          console.error('Error loading user data:', error);
        } finally {
          if (!cancelled) setDbLoaded(true);
        }
      };
      loadUserData();
      return () => {
        cancelled = true;
      };
    } else {
      setSubjectProgress({});
      setPlannedIds(new Set());
      setDbLoaded(false);
    }
  }, [user, authLoading, viewingFriendId, guestCareerId]);

  // Cuando el usuario actual cambia su carrera localmente, actualizamos el target
  useEffect(() => {
    if (!viewingFriendId && userProfile?.careerId) {
      setTargetCareerId(userProfile.careerId);
    }
  }, [userProfile?.careerId, viewingFriendId]);

  // Cargar progreso y plan del amigo sincronizado si existe
  useEffect(() => {
    if (syncingFriendId && targetCareerId) {
      let cancelled = false;
      setSyncLoading(true);
      const loadSyncFriend = async () => {
        try {
          const { db, doc, getDoc } = await loadFirestore();
          const docRef = await getDoc(doc(db, 'users', syncingFriendId));
          if (cancelled) return;
          if (docRef.exists()) {
            const data = docRef.data() as Record<string, unknown>;
            const friendCareerId = (data.careerId as string | undefined) ?? null;
            const { progress, hasExplicitProgress } = extractCareerProgress(data, targetCareerId);
            const plannedKey = `plannedIds_${targetCareerId}`;
            setSyncFriendCareerId(friendCareerId);
            setSyncFriendProgress(progress);
            setSyncFriendHasExplicitProgress(hasExplicitProgress);
            setSyncFriendPlannedIds(
              Array.isArray(data[plannedKey]) ? new Set(data[plannedKey] as string[]) : new Set()
            );
          } else {
            setSyncFriendCareerId(null);
            setSyncFriendProgress({});
            setSyncFriendHasExplicitProgress(false);
            setSyncFriendPlannedIds(new Set());
          }
        } catch (error) {
          console.error('Error loading sync friend data:', error);
        } finally {
          if (!cancelled) setSyncLoading(false);
        }
      };
      loadSyncFriend();
      return () => {
        cancelled = true;
      };
    } else {
      setSyncFriendCareerId(null);
      setSyncFriendProgress({});
      setSyncFriendHasExplicitProgress(false);
      setSyncFriendPlannedIds(new Set());
      setSyncLoading(false);
    }
  }, [syncingFriendId, targetCareerId]);

  // Guardar en Firestore con debounce (sanitizando undefined para evitar errores de Firestore)
  useEffect(() => {
    if (user && dbLoaded && !viewingFriendId) {
      const saveUserData = async () => {
        try {
          const { db, doc, setDoc } = await loadFirestore();
          const progressKey = `subjectProgress_${targetCareerId}`;
          const plannedKey = `plannedIds_${targetCareerId}`;
          await setDoc(
            doc(db, 'users', user.uid),
            {
              [progressKey]: sanitizeProgressMap(subjectProgress),
              [plannedKey]: Array.from(plannedIds),
            },
            { mergeFields: [progressKey, plannedKey] }
          );
        } catch (error) {
          console.error('Error saving user data:', error);
        }
      };
      const timeoutId = setTimeout(saveUserData, 500);
      return () => clearTimeout(timeoutId);
    }
  }, [subjectProgress, plannedIds, user, dbLoaded, viewingFriendId, targetCareerId]);

  const checkPrereqsForCourse = useCallback(
    (
      subjectId: string,
      progressMap: Record<string, SubjectState>,
      level = 1,
      visited?: Set<string>
    ): boolean => {
      const materia = materiaById.get(subjectId);
      if (!materia) return true;

      const seen = visited ?? new Set<string>();
      if (seen.has(subjectId)) return true;
      seen.add(subjectId);

      for (const cId of materia.correlativas) {
        const p = progressMap[cId];
        if (!p) return false;

        if (level === 1) {
          if (p.status === 'cursada' && p.attempts >= 3) return false;
          if (p.status === 'recursada') return false;
        } else {
          if (p.status !== 'approved') return false;
        }

        if (!checkPrereqsForCourse(cId, progressMap, level + 1, seen)) {
          return false;
        }
      }
      return true;
    },
    [materiaById]
  );

  const checkCanApprove = useCallback(
    (subjectId: string, progressMap: Record<string, SubjectState>): boolean => {
      const materia = materiaById.get(subjectId);
      if (!materia) return true;
      return materia.correlativas.every((cId) => progressMap[cId]?.status === 'approved');
    },
    [materiaById]
  );

  // Precomputar mapas de estado y aprobación O(N) una sola vez por cambio de progreso
  const statusMap = useMemo<Record<string, SubjectStatus>>(() => {
    const map: Record<string, SubjectStatus> = {};
    for (const materia of planEstudios) {
      const id = materia.id;
      const prog = subjectProgress[id];
      if (prog) {
        if (prog.status === 'approved') {
          map[id] = 'approved';
          continue;
        }
        if (prog.status === 'recursada') {
          map[id] = 'recursada';
          continue;
        }
        if (prog.status === 'cursada') {
          map[id] = prog.attempts >= 3 ? 'recursada' : 'cursada';
          continue;
        }
      }

      if (plannedIds.has(id)) {
        map[id] = 'planned';
        continue;
      }

      map[id] = checkPrereqsForCourse(id, subjectProgress) ? 'available' : 'locked';
    }
    return map;
  }, [planEstudios, subjectProgress, plannedIds, checkPrereqsForCourse]);

  const canApproveMap = useMemo<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const materia of planEstudios) {
      map[materia.id] = checkCanApprove(materia.id, subjectProgress);
    }
    return map;
  }, [planEstudios, subjectProgress, checkCanApprove]);

  const getStatus = useCallback(
    (id: string): SubjectStatus => statusMap[id] ?? 'locked',
    [statusMap]
  );

  const canApprove = useCallback(
    (id: string): boolean => canApproveMap[id] ?? false,
    [canApproveMap]
  );

  const revalidateProgress = useCallback(
    (next: Record<string, SubjectState>, skipId?: string) => {
      let changed = true;
      while (changed) {
        changed = false;
        for (const subjectId of Object.keys(next)) {
          if (subjectId === skipId) continue;
          const materia = materiaById.get(subjectId);
          if (!materia) continue;
          const hasPrereqs = checkPrereqsForCourse(subjectId, next);
          if (!hasPrereqs) {
            delete next[subjectId];
            changed = true;
          } else if (next[subjectId].status === 'approved') {
            if (!checkCanApprove(subjectId, next)) {
              next[subjectId] = sanitizeSubjectState({
                ...next[subjectId],
                status: 'cursada',
                finalGrade: undefined,
              });
              changed = true;
            }
          }
        }
      }
    },
    [materiaById, checkPrereqsForCourse, checkCanApprove]
  );

  const handleNodeClick = useCallback(
    (id: string) => {
      if (viewingFriendId) return;

      if (mode === 'approve') {
        setSubjectProgress((prev) => {
          const next = { ...prev };
          const prog = next[id];

          if (!prog) {
            if (checkPrereqsForCourse(id, next)) {
              next[id] = { status: 'cursada', attempts: 0 };
            } else {
              return prev;
            }
          } else if (prog.status === 'cursada' && prog.attempts < 3) {
            if (checkCanApprove(id, next)) {
              next[id] = { status: 'approved', attempts: prog.attempts };
            } else {
              delete next[id];
            }
          } else {
            delete next[id];
          }

          revalidateProgress(next);
          return next;
        });

        setPlannedIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      } else {
        setPlannedIds((prev) => {
          const next = new Set(prev);
          if (next.has(id)) {
            next.delete(id);
          } else {
            const status = statusMap[id];
            if (status === 'available' || status === 'recursada') {
              next.add(id);
            } else {
              return prev;
            }
          }
          return next;
        });
      }
    },
    [mode, statusMap, viewingFriendId, checkPrereqsForCourse, checkCanApprove, revalidateProgress]
  );

  const incrementAttempt = useCallback(
    (id: string) => {
      if (viewingFriendId) return;
      setSubjectProgress((prev) => {
        const prog = prev[id];
        if (prog && prog.status === 'cursada' && prog.attempts < 3) {
          const next = { ...prev };
          next[id] = { ...prog, attempts: prog.attempts + 1 };

          if (next[id].attempts >= 3) {
            next[id].status = 'recursada';
            revalidateProgress(next, id);
          }
          return next;
        }
        return prev;
      });
    },
    [viewingFriendId, revalidateProgress]
  );

  const importApprovedSubjects = useCallback(
    (subjects: { id: string; finalGrade?: number }[]) => {
      if (viewingFriendId) return;
      setSubjectProgress((prev) => {
        const next = { ...prev };
        for (const { id, finalGrade } of subjects) {
          next[id] = sanitizeSubjectState({ status: 'approved', attempts: 0, finalGrade });
        }
        return next;
      });
      setPlannedIds((prev) => {
        if (prev.size === 0) return prev;
        let changed = false;
        const next = new Set(prev);
        for (const { id } of subjects) {
          if (next.delete(id)) changed = true;
        }
        return changed ? next : prev;
      });
    },
    [viewingFriendId]
  );

  const updateSubjectRecord = useCallback(
    (id: string, updates: Partial<SubjectState>) => {
      if (viewingFriendId) return;
      setSubjectProgress((prev) => {
        const prog = prev[id];
        if (!prog) return prev;

        const next = { ...prev };
        next[id] = sanitizeSubjectState({ ...prog, ...updates });

        if (
          next[id].status === 'recursada' ||
          (next[id].status === 'cursada' && next[id].attempts >= 3)
        ) {
          revalidateProgress(next, id);
        }
        return next;
      });
    },
    [viewingFriendId, revalidateProgress]
  );

  const deleteSubjectRecord = useCallback(
    (id: string) => {
      if (viewingFriendId) return;
      setSubjectProgress((prev) => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        revalidateProgress(next);
        return next;
      });
    },
    [viewingFriendId, revalidateProgress]
  );

  // Valores derivados completamente memoizados
  const recommendations = useMemo(() => {
    const available = planEstudios.filter((m) => {
      const s = statusMap[m.id];
      return s === 'available' || s === 'recursada';
    });

    return available
      .map((m) => ({
        ...m,
        unlocksCount: unlockCountById.get(m.id) ?? 0,
      }))
      .sort((a, b) => b.unlocksCount - a.unlocksCount)
      .slice(0, 3);
  }, [planEstudios, statusMap, unlockCountById]);

  const difficulty = useMemo(() => {
    let totalScore = 0;
    plannedIds.forEach((id) => {
      const mat = materiaById.get(id);
      const diff = mat?.dificultad || 'Medio';
      totalScore += DIFFICULTY_SCORE_MAP[diff] || 3;
    });

    let label = 'Sin materias';
    if (totalScore > 0) {
      if (totalScore <= 6) label = 'Liviano 🟢';
      else if (totalScore <= 10) label = 'Equilibrado 🟡';
      else if (totalScore <= 14) label = 'Exigente 🟠';
      else label = 'Muy Pesado ☠️';
    }

    return { score: totalScore, label };
  }, [plannedIds, materiaById]);

  const { totalApproved, progressPercentage, promedio, gradedCount } = useMemo(() => {
    let approved = 0;
    let sum = 0;
    let graded = 0;
    for (const p of Object.values(subjectProgress)) {
      if (p.status === 'approved') {
        approved++;
        if (typeof p.finalGrade === 'number' && !Number.isNaN(p.finalGrade)) {
          sum += p.finalGrade;
          graded++;
        }
      }
    }
    const pct = planEstudios.length > 0 ? Math.round((approved / planEstudios.length) * 100) : 0;
    const avg = graded > 0 ? (sum / graded).toFixed(2) : 'Sin notas';
    return {
      totalApproved: approved,
      progressPercentage: pct,
      promedio: avg,
      gradedCount: graded,
    };
  }, [subjectProgress, planEstudios.length]);

  const intermediateTitle = useMemo(() => {
    if (!carrera || !carrera.intermediateTitle) {
      return null;
    }

    const requiredSubjects = planEstudios.filter((m) => m.anio <= 3);
    const totalRequired = requiredSubjects.length;
    if (totalRequired === 0) return null;

    let approvedCount = 0;
    for (const m of requiredSubjects) {
      if (subjectProgress[m.id]?.status === 'approved') {
        approvedCount++;
      }
    }

    return {
      title: carrera.intermediateTitle,
      hasTitle: approvedCount === totalRequired,
      approvedCount,
      totalRequired,
      percentage: Math.round((approvedCount / totalRequired) * 100),
    };
  }, [carrera, planEstudios, subjectProgress]);

  const togglePlanSubject = useCallback(
    (id: string) => {
      if (viewingFriendId) return;
      setPlannedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
          return next;
        }
        const status = statusMap[id];
        if (status === 'available' || status === 'recursada' || status === 'planned') {
          next.add(id);
          return next;
        }
        return prev;
      });
    },
    [viewingFriendId, statusMap]
  );

  const canTakeNextSemester = useCallback(
    (subjectId: string, progressMap: Record<string, SubjectState>): boolean => {
      const prog = progressMap[subjectId];
      if (prog) {
        if (prog.status === 'approved') return false;
        if (prog.status === 'recursada') return true;
        if (prog.status === 'cursada') return prog.attempts >= 3;
      }
      return checkPrereqsForCourse(subjectId, progressMap);
    },
    [checkPrereqsForCourse]
  );

  const syncInfo = useMemo<SyncFriendInfo>(() => {
    const differentCareer = Boolean(
      syncFriendCareerId && syncFriendCareerId !== targetCareerId && !syncFriendHasExplicitProgress
    );
    const friendCareerName = syncFriendCareerId
      ? (getCarreraById(syncFriendCareerId)?.name ?? null)
      : null;

    if (!syncingFriendId || syncLoading || differentCareer || planEstudios.length === 0) {
      return {
        loading: syncLoading,
        friendCareerId: syncFriendCareerId,
        friendCareerName,
        differentCareer,
        sharedSubjects: [],
        sharedIds: new Set<string>(),
        friendPlannedIds: syncFriendPlannedIds,
      };
    }

    const sharedSubjects: SyncFriendSubject[] = [];
    for (const materia of planEstudios) {
      if (
        canTakeNextSemester(materia.id, subjectProgress) &&
        canTakeNextSemester(materia.id, syncFriendProgress)
      ) {
        const myPlanned = plannedIds.has(materia.id);
        const friendPlanned = syncFriendPlannedIds.has(materia.id);
        sharedSubjects.push({
          materia,
          bothPlanned: myPlanned && friendPlanned,
          friendPlanned,
          myPlanned,
        });
      }
    }

    sharedSubjects.sort((a, b) => {
      if (a.bothPlanned !== b.bothPlanned) return a.bothPlanned ? -1 : 1;
      const aAnyPlanned = a.friendPlanned || a.myPlanned;
      const bAnyPlanned = b.friendPlanned || b.myPlanned;
      if (aAnyPlanned !== bAnyPlanned) return aAnyPlanned ? -1 : 1;
      if (a.materia.anio !== b.materia.anio) return a.materia.anio - b.materia.anio;
      if (a.materia.cuatrimestre !== b.materia.cuatrimestre) {
        return a.materia.cuatrimestre - b.materia.cuatrimestre;
      }
      return a.materia.label.localeCompare(b.materia.label, 'es');
    });

    const sharedIds = new Set(sharedSubjects.map((s) => s.materia.id));

    return {
      loading: false,
      friendCareerId: syncFriendCareerId,
      friendCareerName,
      differentCareer,
      sharedSubjects,
      sharedIds,
      friendPlannedIds: syncFriendPlannedIds,
    };
  }, [
    syncingFriendId,
    syncLoading,
    syncFriendCareerId,
    syncFriendHasExplicitProgress,
    syncFriendProgress,
    syncFriendPlannedIds,
    targetCareerId,
    planEstudios,
    subjectProgress,
    plannedIds,
    canTakeNextSemester,
  ]);

  return {
    mode,
    setMode,
    subjectProgress,
    plannedIds,
    statusMap,
    canApproveMap,
    materiaById,
    dependentsMap,
    getStatus,
    handleNodeClick,
    incrementAttempt,
    updateSubjectRecord,
    deleteSubjectRecord,
    progressPercentage,
    recommendations,
    difficulty,
    totalApproved,
    totalSubjects: planEstudios.length,
    promedio,
    gradedCount,
    planEstudios,
    planLoading,
    careerId: targetCareerId,
    carrera,
    syncFriendPlannedIds,
    syncInfo,
    togglePlanSubject,
    canApprove,
    intermediateTitle,
    importApprovedSubjects,
  };
}
