import { useEffect, useRef, useState, useCallback, useMemo, lazy, Suspense } from 'react';
import {
  ReactFlow,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  MarkerType,
  BackgroundVariant,
  Position,
  type Node,
  type Edge,
  type ReactFlowInstance,
  type OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  LayoutList,
  CheckSquare,
  Gauge,
  ChevronUp,
  ChevronDown,
  GraduationCap,
  Award,
  Download,
  Search,
  X,
  RotateCcw,
  Loader2,
  Users,
  CalendarPlus,
  Check,
} from 'lucide-react';

import { SubjectNode, type SubjectNodeData } from './SubjectNode';
import { PdfUploader } from './PdfUploader';
import { useCorrelativas, type SubjectStatus } from '../hooks/useCorrelativas';
import type { Materia } from '../data/types';
import { cn } from '../lib/utils';

const GradeModal = lazy(() =>
  import('./GradeModal').then((m) => ({ default: m.GradeModal }))
);

const nodeTypes = {
  subject: SubjectNode,
};

const COLUMN_WIDTH = 320;
const ROW_HEIGHT = 128;

function normalizeSearch(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function computeAutoLayout(planEstudios: Materia[]): Record<string, { x: number; y: number }> {
  const columns: Record<number, Materia[]> = {};
  for (const materia of planEstudios) {
    const col = (materia.anio - 1) * 2 + (materia.cuatrimestre - 1);
    if (!columns[col]) columns[col] = [];
    columns[col].push(materia);
  }

  const maxCol = Math.max(...Object.keys(columns).map(Number), -1);
  const yPositions: Record<string, number> = {};
  const positions: Record<string, { x: number; y: number }> = {};
  const occupiedSlots: Record<number, Set<number>> = {};

  for (let col = 0; col <= maxCol; col++) {
    const materiasInCol = [...(columns[col] || [])];
    occupiedSlots[col] = new Set();

    materiasInCol.sort((a, b) => {
      const getAvgY = (mat: Materia) => {
        const depsY = mat.correlativas
          .map((corrId) => yPositions[corrId])
          .filter((y): y is number => y !== undefined);
        if (depsY.length === 0) return -1;
        return depsY.reduce((sum, val) => sum + val, 0) / depsY.length;
      };
      return getAvgY(a) - getAvgY(b);
    });

    for (const materia of materiasInCol) {
      let desiredSlot = 0;
      const depsY = materia.correlativas
        .map((corrId) => yPositions[corrId])
        .filter((y): y is number => y !== undefined);

      if (depsY.length > 0) {
        desiredSlot = Math.round(depsY.reduce((sum, val) => sum + val, 0) / depsY.length);
      }

      let slot = desiredSlot;
      let offset = 0;
      while (true) {
        if (!occupiedSlots[col].has(desiredSlot + offset) && desiredSlot + offset >= 0) {
          slot = desiredSlot + offset;
          break;
        }
        if (offset > 0 && !occupiedSlots[col].has(desiredSlot - offset) && desiredSlot - offset >= 0) {
          slot = desiredSlot - offset;
          break;
        }
        offset++;
      }

      occupiedSlots[col].add(slot);
      yPositions[materia.id] = slot;
      positions[materia.id] = {
        x: col * COLUMN_WIDTH,
        y: slot * ROW_HEIGHT,
      };
    }
  }

  return positions;
}

const STATUS_DOT_COLOR: Record<SubjectStatus, string> = {
  approved: 'bg-emerald-400',
  cursada: 'bg-amber-400',
  available: 'bg-blue-400',
  planned: 'bg-amber-300',
  recursada: 'bg-red-400',
  locked: 'bg-slate-500',
};

interface FlowGraphProps {
  viewingFriendId?: string | null;
  syncingFriendId?: string | null;
  syncingFriendName?: string | null;
  guestCareerId?: string | null;
}

export function FlowGraph({
  viewingFriendId,
  syncingFriendId,
  syncingFriendName,
  guestCareerId,
}: FlowGraphProps) {
  const {
    mode,
    setMode,
    subjectProgress,
    statusMap,
    canApproveMap,
    materiaById,
    dependentsMap,
    handleNodeClick,
    incrementAttempt,
    updateSubjectRecord,
    deleteSubjectRecord,
    progressPercentage,
    totalApproved,
    totalSubjects,
    promedio,
    gradedCount,
    recommendations,
    difficulty,
    intermediateTitle,
    planEstudios,
    planLoading,
    careerId,
    carrera,
    syncInfo,
    plannedIds,
    togglePlanSubject,
    canApprove,
    importApprovedSubjects,
  } = useCorrelativas(viewingFriendId, guestCareerId, syncingFriendId);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<SubjectNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [selectedGradeNode, setSelectedGradeNode] = useState<string | null>(null);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [filterSyncOnly, setFilterSyncOnly] = useState(false);

  // Abrir panel automáticamente al sincronizar con un amigo y limpiar filtro al salir
  useEffect(() => {
    if (syncingFriendId) {
      setIsSidebarOpen(true);
    } else {
      setFilterSyncOnly(false);
    }
  }, [syncingFriendId]);

  const rfInstanceRef = useRef<ReactFlowInstance<Node<SubjectNodeData>, Edge> | null>(null);
  const lastCareerIdRef = useRef<string | null>(null);
  const focusTimerRef = useRef<number | null>(null);

  // Limpiar timeout de foco al desmontar
  useEffect(() => {
    return () => {
      if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current);
    };
  }, []);

  // Índice de búsqueda precomputado por carrera
  const searchIndex = useMemo(
    () =>
      planEstudios.map((m) => ({
        materia: m,
        haystack: `${normalizeSearch(m.label)} ${m.id}`,
      })),
    [planEstudios]
  );

  const searchResults = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    if (!q) return [];
    const matches: Materia[] = [];
    for (const entry of searchIndex) {
      if (entry.haystack.includes(q)) {
        matches.push(entry.materia);
        if (matches.length >= 6) break;
      }
    }
    return matches;
  }, [searchQuery, searchIndex]);

  const handleFocusSubject = useCallback((id: string) => {
    setSearchQuery('');
    setFocusedNodeId(id);
    if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current);
    focusTimerRef.current = window.setTimeout(() => setFocusedNodeId(null), 1700);

    rfInstanceRef.current?.fitView({
      nodes: [{ id }],
      duration: 450,
      maxZoom: 1.1,
      padding: 0.5,
    });
  }, []);

  // Click nativo de React Flow (sin recrear callbacks por nodo)
  const onFlowNodeClick = useCallback(
    (_event: React.MouseEvent, node: Node<SubjectNodeData>) => {
      if (viewingFriendId) return;
      const status = statusMap[node.id];
      if (
        mode === 'approve' &&
        (status === 'cursada' || status === 'approved' || status === 'recursada')
      ) {
        setSelectedGradeNode(node.id);
      } else {
        handleNodeClick(node.id);
      }
    },
    [mode, statusMap, handleNodeClick, viewingFriendId]
  );

  const onNodeMouseEnter = useCallback((_event: React.MouseEvent, node: Node<SubjectNodeData>) => {
    setHoveredNode(node.id);
  }, []);

  const onNodeMouseLeave = useCallback(() => {
    setHoveredNode(null);
  }, []);

  // Guardar posiciones en localStorage SOLO cuando el usuario termina de arrastrar un nodo
  const onNodeDragStop: OnNodeDrag<Node<SubjectNodeData>> = useCallback(
    (_event, draggedNode) => {
      try {
        const storageKey = `correlativas-node-positions-v3-${careerId}`;
        const saved = localStorage.getItem(storageKey);
        const positions: Record<string, { x: number; y: number }> = saved ? JSON.parse(saved) : {};
        positions[draggedNode.id] = {
          x: Math.round(draggedNode.position.x),
          y: Math.round(draggedNode.position.y),
        };
        localStorage.setItem(storageKey, JSON.stringify(positions));
      } catch {
        // Ignorar errores de cuota de almacenamiento
      }
    },
    [careerId]
  );

  const handleResetLayout = useCallback(() => {
    const storageKey = `correlativas-node-positions-v3-${careerId}`;
    localStorage.removeItem(storageKey);
    const defaultPositions = computeAutoLayout(planEstudios);
    setNodes((current) =>
      current.map((node) => ({
        ...node,
        position: defaultPositions[node.id] ?? node.position,
      }))
    );
    window.requestAnimationFrame(() => {
      rfInstanceRef.current?.fitView({ padding: 0.1, duration: 350 });
    });
  }, [careerId, planEstudios, setNodes]);

  // Actualizar nodos y aristas cuando cambia el plan, progreso, planificadas o amigo sincronizado
  useEffect(() => {
    if (planEstudios.length === 0) return;

    const careerChanged = lastCareerIdRef.current !== careerId;
    if (careerChanged) {
      lastCareerIdRef.current = careerId;
    }

    let savedPositions: Record<string, { x: number; y: number }> = {};
    if (careerChanged) {
      try {
        const saved = localStorage.getItem(`correlativas-node-positions-v3-${careerId}`);
        savedPositions = saved ? JSON.parse(saved) : {};
      } catch {
        savedPositions = {};
      }
    }

    const resolveSyncStatus = (id: string): 'match' | 'shared' | 'friend_planned' | undefined => {
      if (!syncingFriendId || syncInfo.loading || syncInfo.differentCareer) return undefined;
      if (syncInfo.sharedIds.has(id)) {
        return plannedIds.has(id) && syncInfo.friendPlannedIds.has(id) ? 'match' : 'shared';
      }
      if (syncInfo.friendPlannedIds.has(id)) {
        return 'friend_planned';
      }
      return undefined;
    };

    setNodes((currentNodes) => {
      if (currentNodes.length === 0 || careerChanged) {
        const defaultPositions = computeAutoLayout(planEstudios);
        return planEstudios.map((materia) => {
          const position = savedPositions[materia.id] || defaultPositions[materia.id] || { x: 0, y: 0 };
          const syncStatus = resolveSyncStatus(materia.id);

          return {
            id: materia.id,
            type: 'subject',
            position,
            targetPosition: Position.Left,
            sourcePosition: Position.Right,
            data: {
              id: materia.id,
              label: materia.label,
              anio: materia.anio,
              cuatrimestre: materia.cuatrimestre,
              status: statusMap[materia.id] ?? 'locked',
              attempts: subjectProgress[materia.id]?.attempts || 0,
              finalGrade: subjectProgress[materia.id]?.finalGrade,
              syncStatus,
              canApprove: canApproveMap[materia.id] ?? false,
              onIncrementAttempt: incrementAttempt,
            },
          };
        });
      }

      // Actualizar SOLO los nodos cuya data cambió realmente (permite que React.memo salte el resto)
      let anyChanged = false;
      const updated = currentNodes.map((node) => {
        const materia = materiaById.get(node.id);
        if (!materia) return node;

        const nextStatus = statusMap[materia.id] ?? 'locked';
        const nextAttempts = subjectProgress[materia.id]?.attempts || 0;
        const nextFinalGrade = subjectProgress[materia.id]?.finalGrade;
        const nextCanApprove = canApproveMap[materia.id] ?? false;
        const nextSyncStatus = resolveSyncStatus(materia.id);

        const prev = node.data;
        if (
          prev.status === nextStatus &&
          prev.attempts === nextAttempts &&
          prev.finalGrade === nextFinalGrade &&
          prev.syncStatus === nextSyncStatus &&
          prev.canApprove === nextCanApprove &&
          prev.onIncrementAttempt === incrementAttempt
        ) {
          return node;
        }

        anyChanged = true;
        return {
          ...node,
          data: {
            ...prev,
            status: nextStatus,
            attempts: nextAttempts,
            finalGrade: nextFinalGrade,
            syncStatus: nextSyncStatus,
            canApprove: nextCanApprove,
            onIncrementAttempt: incrementAttempt,
          },
        };
      });

      return anyChanged ? updated : currentNodes;
    });

    const newEdges: Edge[] = planEstudios.flatMap((materia) =>
      materia.correlativas.map((corrId) => {
        const sourceStatus = statusMap[corrId] ?? 'locked';
        const targetStatus = statusMap[materia.id] ?? 'locked';

        let strokeColor = '#334155';
        let animated = false;

        if (sourceStatus === 'approved') {
          if (targetStatus === 'approved') {
            strokeColor = '#22c55e';
          } else if (targetStatus === 'cursada') {
            strokeColor = '#10b981';
          } else if (targetStatus === 'available' || targetStatus === 'recursada') {
            strokeColor = '#3b82f6';
            animated = true;
          } else if (targetStatus === 'planned') {
            strokeColor = '#f59e0b';
            animated = true;
          } else {
            strokeColor = '#64748b';
          }
        } else if (sourceStatus === 'cursada') {
          if (targetStatus === 'cursada') {
            strokeColor = '#f59e0b';
          } else if (targetStatus === 'available' || targetStatus === 'recursada') {
            strokeColor = '#8b5cf6';
            animated = true;
          } else if (targetStatus === 'planned') {
            strokeColor = '#f59e0b';
            animated = true;
          } else {
            strokeColor = '#64748b';
          }
        } else if (sourceStatus === 'planned' && targetStatus === 'planned') {
          strokeColor = '#f59e0b';
        }

        return {
          id: `e-${corrId}-${materia.id}`,
          source: corrId,
          target: materia.id,
          animated,
          style: {
            stroke: strokeColor,
            strokeWidth:
              sourceStatus === 'approved' || sourceStatus === 'cursada' || sourceStatus === 'planned'
                ? 2
                : 1.5,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: strokeColor,
          },
        };
      })
    );

    setEdges(newEdges);
  }, [
    statusMap,
    canApproveMap,
    materiaById,
    subjectProgress,
    plannedIds,
    syncingFriendId,
    syncInfo,
    incrementAttempt,
    planEstudios,
    careerId,
    setNodes,
    setEdges,
  ]);

  // Efecto de hover, foco y filtro de sincronización en O(N) usando className (sin clonar data ni style -> SubjectNode memoizado no re-renderiza)
  useEffect(() => {
    const useSyncFilter = Boolean(
      syncingFriendId && filterSyncOnly && !syncInfo.loading && !hoveredNode
    );

    let highlightedSet: Set<string> | null = null;
    if (hoveredNode) {
      highlightedSet = new Set<string>([hoveredNode]);
      const hoveredMat = materiaById.get(hoveredNode);
      if (hoveredMat) {
        for (const cId of hoveredMat.correlativas) highlightedSet.add(cId);
      }
      const dependents = dependentsMap.get(hoveredNode);
      if (dependents) {
        for (const depId of dependents) highlightedSet.add(depId);
      }
    } else if (useSyncFilter) {
      highlightedSet = syncInfo.sharedIds;
    }

    setNodes((nds) => {
      let changed = false;
      const next = nds.map((node) => {
        const isDimmed = highlightedSet !== null && !highlightedSet.has(node.id);
        const isFocused = focusedNodeId === node.id;
        const nextClass = [
          isDimmed ? 'rf-node-dimmed' : '',
          isFocused ? 'rf-node-focused' : '',
        ]
          .filter(Boolean)
          .join(' ');

        if ((node.className || '') === nextClass) return node;
        changed = true;
        return { ...node, className: nextClass };
      });
      return changed ? next : nds;
    });

    setEdges((eds) => {
      let changed = false;
      const next = eds.map((edge) => {
        const isDimmed = hoveredNode
          ? edge.source !== hoveredNode && edge.target !== hoveredNode
          : useSyncFilter &&
            !syncInfo.sharedIds.has(edge.source) &&
            !syncInfo.sharedIds.has(edge.target);
        const nextClass = isDimmed ? 'rf-edge-dimmed' : '';
        if ((edge.className || '') === nextClass) return edge;
        changed = true;
        return { ...edge, className: nextClass };
      });
      return changed ? next : eds;
    });
  }, [
    hoveredNode,
    focusedNodeId,
    syncingFriendId,
    filterSyncOnly,
    syncInfo.loading,
    syncInfo.sharedIds,
    materiaById,
    dependentsMap,
    setNodes,
    setEdges,
  ]);

  // Import dinámico de html-to-image (solo al hacer click)
  const handleDownloadImage = useCallback(async () => {
    const element = document.querySelector('.react-flow') as HTMLElement | null;
    if (!element || isExporting) return;

    setIsExporting(true);
    try {
      const { toBlob } = await import('html-to-image');
      const isLight = document.documentElement.classList.contains('light');
      const isIOS =
        /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const options = {
        backgroundColor: isLight ? '#f1f5f9' : '#020617',
        pixelRatio: isIOS ? 1.5 : Math.min(window.devicePixelRatio || 1, 2),
      };

      // En WebKit/Safari la primera captura suele salir en blanco: hacer warm-up
      if (isIOS) {
        await toBlob(element, options).catch(() => null);
      }

      const blob = await toBlob(element, options);
      if (!blob) {
        throw new Error('No se pudo generar la imagen.');
      }

      const filename = `correlativas-${careerId}.png`;

      if (
        isIOS &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function'
      ) {
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: 'Correlativas UNLaM' });
            return;
          } catch (shareErr) {
            if ((shareErr as { name?: string })?.name === 'AbortError') {
              return;
            }
          }
        }
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      console.error('Error descargando imagen:', err);
    } finally {
      setIsExporting(false);
    }
  }, [careerId, isExporting]);

  const selectedGradeMateria = selectedGradeNode ? materiaById.get(selectedGradeNode) : undefined;

  return (
    <div className="w-full h-full flex flex-col bg-slate-950">
      <header className="absolute bottom-2 left-2 right-2 sm:bottom-auto sm:right-auto sm:top-4 sm:left-4 z-20 glass rounded-2xl p-3 sm:p-4 flex flex-col gap-3 sm:gap-3.5 sm:min-w-[320px] sm:max-w-[350px] max-h-[80dvh] sm:max-h-[calc(100dvh-2rem)] shadow-2xl border border-slate-700/50">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg sm:text-xl font-bold bg-gradient-to-r from-blue-400 to-emerald-400 bg-clip-text text-transparent truncate">
            {carrera?.name || 'Cargando...'}
          </h1>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={handleResetLayout}
              title="Ordenar grafo automáticamente"
              aria-label="Ordenar grafo automáticamente"
              className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-slate-100 hover:bg-slate-700 transition-colors"
            >
              <RotateCcw size={16} />
            </button>
            <button
              onClick={handleDownloadImage}
              disabled={isExporting}
              title="Descargar grafo como imagen"
              aria-label="Descargar grafo como imagen"
              className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-slate-100 hover:bg-slate-700 transition-colors disabled:opacity-50"
            >
              {isExporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            </button>
            <button
              onClick={() => setIsSidebarOpen((prev) => !prev)}
              aria-label={isSidebarOpen ? 'Minimizar panel' : 'Expandir panel'}
              className="sm:hidden p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors"
            >
              {isSidebarOpen ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
            </button>
          </div>
        </div>

        <div
          className={cn(
            'flex-col gap-3 overflow-y-auto sm:flex',
            isSidebarOpen ? 'flex' : 'hidden'
          )}
        >
          {/* Buscador rápido de materias */}
          <div className="relative">
            <Search
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar materia o código..."
              aria-label="Buscar materia o código"
              className="w-full bg-slate-800/80 border border-slate-700/70 rounded-lg pl-8 pr-7 py-1.5 text-base sm:text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              >
                <X size={13} />
              </button>
            )}
            {searchResults.length > 0 && (
              <div className="mt-1.5 bg-slate-900 border border-slate-700 rounded-lg shadow-xl overflow-hidden flex flex-col divide-y divide-slate-800">
                {searchResults.map((mat) => {
                  const st = statusMap[mat.id] ?? 'locked';
                  return (
                    <button
                      key={mat.id}
                      onClick={() => handleFocusSubject(mat.id)}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 text-left text-xs hover:bg-slate-800 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={cn('w-2 h-2 rounded-full shrink-0', STATUS_DOT_COLOR[st])} />
                        <span className="text-slate-200 truncate">{mat.label}</span>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {mat.anio}°A·{mat.cuatrimestre}C
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {syncingFriendId && (
            <div className="flex flex-col gap-2.5 p-3 bg-cyan-950/35 rounded-xl border border-cyan-500/40 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Users size={15} className="text-cyan-400 shrink-0" />
                  <span className="text-xs font-bold text-cyan-200 truncate">
                    Cursar juntos con {syncingFriendName || 'tu amigo'}
                  </span>
                </div>
                {!syncInfo.loading && !syncInfo.differentCareer && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 shrink-0">
                    {syncInfo.sharedSubjects.length}
                  </span>
                )}
              </div>

              {syncInfo.loading ? (
                <div className="flex items-center gap-2 text-xs text-slate-300 py-1">
                  <Loader2 size={14} className="animate-spin text-cyan-400" />
                  <span>Calculando materias en común...</span>
                </div>
              ) : syncInfo.differentCareer ? (
                <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 leading-snug">
                  <p className="font-semibold">No pueden cursar materias juntos</p>
                  <p className="text-[11px] text-amber-200/80 mt-0.5">
                    {syncingFriendName || 'Tu amigo'} cursa{' '}
                    <strong>{syncInfo.friendCareerName || 'otra carrera'}</strong> y vos{' '}
                    <strong>{carrera?.name || 'esta carrera'}</strong>.
                  </p>
                </div>
              ) : syncInfo.sharedSubjects.length === 0 ? (
                <div className="text-xs text-slate-300 bg-slate-800/60 border border-slate-700/60 rounded-lg p-2.5 leading-snug">
                  <p className="font-semibold text-slate-200">
                    Ninguna materia para cursar juntos
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Por las correlativas y materias ya cursadas, hoy no tienen materias habilitadas
                    en común para el próximo cuatrimestre.
                  </p>
                </div>
              ) : (
                <>
                  <button
                    onClick={() => setFilterSyncOnly((prev) => !prev)}
                    className={cn(
                      'w-full text-[11px] font-semibold py-1.5 px-2.5 rounded-lg border transition-colors',
                      filterSyncOnly
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60'
                        : 'bg-slate-800/60 text-slate-300 border-slate-700/60 hover:bg-slate-800'
                    )}
                  >
                    {filterSyncOnly ? 'Mostrar todas las materias' : 'Solo ver en común en el mapa'}
                  </button>

                  <div className="max-h-52 overflow-y-auto flex flex-col gap-1.5 pr-0.5">
                    {syncInfo.sharedSubjects.map(({ materia, bothPlanned, friendPlanned, myPlanned }) => (
                      <div
                        key={materia.id}
                        className={cn(
                          'flex items-center gap-2 rounded-lg p-2 border transition-colors',
                          bothPlanned
                            ? 'bg-amber-500/15 border-amber-400/50'
                            : 'bg-slate-900/60 border-slate-700/60 hover:border-cyan-500/40'
                        )}
                      >
                        <button
                          onClick={() => {
                            handleFocusSubject(materia.id);
                            if (window.innerWidth < 640) {
                              setIsSidebarOpen(false);
                            }
                          }}
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="text-xs font-medium text-slate-100 truncate">
                            {materia.label}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className="text-[10px] text-slate-400">
                              {materia.anio}°A · {materia.cuatrimestre}C
                            </span>
                            {bothPlanned ? (
                              <span className="text-[10px] font-semibold text-amber-300">
                                Ambos la planificaron
                              </span>
                            ) : friendPlanned ? (
                              <span className="text-[10px] font-semibold text-cyan-300">
                                La planificó
                              </span>
                            ) : null}
                          </div>
                        </button>
                        <button
                          onClick={() => togglePlanSubject(materia.id)}
                          title={myPlanned ? 'Quitar de mi plan' : 'Sumar a mi plan'}
                          aria-label={
                            myPlanned
                              ? `Quitar ${materia.label} de mi plan`
                              : `Sumar ${materia.label} a mi plan`
                          }
                          className={cn(
                            'p-1.5 rounded-md border transition-colors shrink-0',
                            myPlanned
                              ? 'bg-amber-500/25 border-amber-400/50 text-amber-300'
                              : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-cyan-300 hover:border-cyan-500/50'
                          )}
                        >
                          {myPlanned ? <Check size={13} /> : <CalendarPlus size={13} />}
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex bg-slate-800/80 p-1 rounded-lg shrink-0">
            <button
              onClick={() => setMode('approve')}
              className={cn(
                'flex-1 flex items-center justify-center gap-2 text-xs font-semibold py-2 px-3 rounded-md transition-colors',
                mode === 'approve'
                  ? 'bg-slate-700 text-green-400 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              )}
            >
              <CheckSquare size={14} /> Aprobar
            </button>
            <button
              onClick={() => setMode('plan')}
              className={cn(
                'flex-1 flex items-center justify-center gap-2 text-xs font-semibold py-2 px-3 rounded-md transition-colors',
                mode === 'plan'
                  ? 'bg-slate-700 text-amber-400 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              )}
            >
              <LayoutList size={14} /> Planificar
            </button>
          </div>

          {mode === 'approve' && (
            <div className="flex flex-col gap-3">
              {!viewingFriendId && (
                <div className="flex items-center justify-between">
                  <PdfUploader planEstudios={planEstudios} onImport={importApprovedSubjects} />
                </div>
              )}

              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs text-slate-300 font-medium">
                  <span>Progreso de la carrera</span>
                  <span>
                    {totalApproved} / {totalSubjects} ({progressPercentage}%)
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-700/50 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 transition-[width] duration-300 ease-out"
                    style={{ width: `${progressPercentage}%` }}
                  />
                </div>
              </div>

              {intermediateTitle && (
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between text-[10px] text-slate-400 font-medium uppercase tracking-wider">
                    <span>Título Intermedio</span>
                    <span className={intermediateTitle.hasTitle ? 'text-emerald-400 font-bold' : ''}>
                      {intermediateTitle.approvedCount} / {intermediateTitle.totalRequired}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-700/50 rounded-full overflow-hidden mb-1">
                    <div
                      className={cn(
                        'h-full transition-[width] duration-300 ease-out',
                        intermediateTitle.hasTitle
                          ? 'bg-emerald-400'
                          : 'bg-gradient-to-r from-indigo-500 to-purple-500'
                      )}
                      style={{ width: `${intermediateTitle.percentage}%` }}
                    />
                  </div>
                  <div className="flex items-start gap-2">
                    <Award
                      size={14}
                      className={
                        intermediateTitle.hasTitle
                          ? 'text-emerald-400 shrink-0 mt-0.5'
                          : 'text-slate-500 shrink-0 mt-0.5'
                      }
                    />
                    <span
                      className={cn(
                        'text-xs leading-tight font-medium',
                        intermediateTitle.hasTitle ? 'text-emerald-300' : 'text-slate-300'
                      )}
                    >
                      {intermediateTitle.title}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3 p-2.5 bg-slate-800/50 rounded-xl border border-slate-700/50">
                <div className="p-2 bg-blue-500/20 text-blue-400 rounded-lg">
                  <GraduationCap size={18} />
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
                    Promedio General
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-lg font-bold text-slate-200">{promedio}</span>
                    {gradedCount > 0 && (
                      <span className="text-[10px] text-slate-400">
                        ({gradedCount} {gradedCount === 1 ? 'nota' : 'notas'})
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {mode === 'plan' && (
            <div className="flex flex-col gap-3 p-3 bg-slate-800/50 rounded-xl border border-slate-700/50">
              <div className="flex items-center gap-2">
                <Gauge size={16} className="text-amber-400" />
                <span className="text-sm font-semibold text-slate-200">
                  Dificultad del Cuatrimestre
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-slate-400">
                  {plannedIds.size} {plannedIds.size === 1 ? 'materia' : 'materias'} · Total puntos:{' '}
                  {difficulty.score}
                </span>
                <span className="text-sm font-bold text-amber-300 bg-amber-500/10 px-3 py-1.5 rounded-md inline-block w-fit">
                  {difficulty.label}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 leading-tight">
                Hacé clic en materias habilitadas para sumarlas a tu plan y ver cómo cambia la
                dificultad estimada.
              </p>
            </div>
          )}

          {recommendations.length > 0 && mode === 'approve' && (
            <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-700/50">
              <span className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                Materias Recomendadas
              </span>
              <div className="flex flex-col gap-1.5">
                {recommendations.map((rec) => (
                  <button
                    key={rec.id}
                    onClick={() => handleFocusSubject(rec.id)}
                    className="flex items-center justify-between bg-slate-800/50 hover:bg-slate-800 rounded-lg p-2 text-xs border border-slate-700/50 transition-colors text-left"
                  >
                    <span className="text-slate-200 truncate pr-2" title={rec.label}>
                      {rec.label}
                    </span>
                    <span
                      className="text-[10px] font-bold bg-blue-500/20 text-blue-300 px-1.5 py-0.5 rounded-md whitespace-nowrap"
                      title="Materias que desbloquea en el futuro"
                    >
                      +{rec.unlocksCount} desbl.
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Leyenda compacta de estados */}
          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-2 border-t border-slate-700/50 text-[10px] text-slate-400">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400" /> Aprobada
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400" /> Cursada
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-blue-400" /> Disponible
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-slate-500" /> Bloqueada
            </span>
          </div>
        </div>
      </header>

      <div className="flex-1 relative">
        {planLoading && planEstudios.length === 0 && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-950/90 text-slate-400">
            <Loader2 className="animate-spin text-blue-400" size={28} />
            <span className="text-sm font-medium">Cargando plan de estudios...</span>
          </div>
        )}
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onInit={(instance) => {
            rfInstanceRef.current = instance;
          }}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={onFlowNodeClick}
          onNodeMouseEnter={onNodeMouseEnter}
          onNodeMouseLeave={onNodeMouseLeave}
          onNodeDragStop={onNodeDragStop}
          nodeTypes={nodeTypes}
          onlyRenderVisibleElements={true}
          fitView
          fitViewOptions={{ padding: 0.1 }}
          minZoom={0.35}
          maxZoom={1.5}
          panOnScroll={true}
          zoomOnPinch={true}
          proOptions={{ hideAttribution: true }}
        >
          <Background color="#334155" variant={BackgroundVariant.Dots} gap={24} size={2} />
          <Controls
            position="bottom-right"
            className="!bg-slate-900 !border-slate-600 !fill-white shadow-2xl [&>button]:!bg-slate-800 [&>button]:!border-slate-700 hover:[&>button]:!bg-indigo-600 transition-colors sm:mb-4 sm:mr-4 mb-2 mr-2"
          />
        </ReactFlow>
      </div>

      {selectedGradeNode && (
        <Suspense fallback={null}>
          <GradeModal
            subjectName={selectedGradeMateria?.label || ''}
            subjectState={subjectProgress[selectedGradeNode] || { status: 'cursada', attempts: 0 }}
            canApprove={canApprove(selectedGradeNode)}
            onSave={(updates) => updateSubjectRecord(selectedGradeNode, updates)}
            onReset={() => deleteSubjectRecord(selectedGradeNode)}
            onClose={() => setSelectedGradeNode(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
