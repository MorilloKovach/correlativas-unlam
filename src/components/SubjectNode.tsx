import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { cn } from '../lib/utils';
import { Check, Lock, BookOpen, CalendarPlus, AlertCircle, Plus, Star } from 'lucide-react';
import type { SubjectStatus } from '../hooks/useCorrelativas';

export interface SubjectNodeData {
  id: string;
  label: string;
  anio: number;
  cuatrimestre: number;
  status: SubjectStatus;
  attempts: number;
  finalGrade?: number;
  syncStatus?: 'match' | 'shared' | 'friend_planned';
  canApprove: boolean;
  onIncrementAttempt: (id: string) => void;
  [key: string]: unknown;
}

interface SubjectNodeProps {
  data: SubjectNodeData;
}

const STATUS_CLASSES: Record<SubjectStatus, string> = {
  approved:
    'bg-emerald-900/90 border-emerald-500/60 shadow-md shadow-emerald-500/15 text-emerald-50 hover:border-emerald-400',
  cursada:
    'bg-gradient-to-br from-emerald-900/90 to-amber-900/90 border-amber-500/60 shadow-md shadow-amber-500/15 text-amber-50 hover:border-amber-400',
  available: 'glass-available text-blue-50',
  planned:
    'bg-amber-900/85 border-amber-500/70 shadow-md shadow-amber-500/20 text-amber-50 hover:border-amber-400',
  locked: 'glass-locked text-slate-300',
  recursada:
    'bg-red-900/85 border-red-500/50 text-red-100 hover:border-red-400',
};

const BASE_CLASSES =
  'subject-card relative w-[240px] rounded-xl p-4 cursor-pointer transition-[transform,border-color,background-color] duration-150 hover:scale-[1.02] flex flex-col gap-2.5 font-sans border-2 border-transparent';

function SubjectNodeComponent({ data }: SubjectNodeProps) {
  const { id, label, anio, cuatrimestre, status, attempts, finalGrade, syncStatus, onIncrementAttempt } = data;

  const Icon =
    status === 'approved' || status === 'cursada'
      ? Check
      : status === 'planned'
      ? CalendarPlus
      : status === 'available' || status === 'recursada'
      ? BookOpen
      : Lock;

  const iconColor =
    status === 'approved'
      ? 'text-emerald-400'
      : status === 'cursada' || status === 'planned'
      ? 'text-amber-400'
      : status === 'available' || status === 'recursada'
      ? 'text-blue-400'
      : 'text-slate-500';

  let syncClasses = '';
  if (syncStatus === 'match') {
    syncClasses = 'ring-4 ring-amber-400 ring-offset-2 ring-offset-slate-950 shadow-xl shadow-amber-400/40 z-10';
  } else if (syncStatus === 'shared') {
    syncClasses = 'ring-2 ring-cyan-400/90 ring-offset-1 ring-offset-slate-950 shadow-lg shadow-cyan-500/25 z-10';
  } else if (syncStatus === 'friend_planned') {
    syncClasses = 'ring-2 ring-amber-500/50 border-amber-500/50 border-dashed';
  }

  return (
    <div className={cn('relative', (syncStatus === 'match' || syncStatus === 'shared') && 'z-10')}>
      <div className={cn(BASE_CLASSES, STATUS_CLASSES[status], syncClasses)}>
        {syncStatus === 'match' && (
          <span className="absolute -top-2.5 right-3 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 shadow-md">
            Coinciden
          </span>
        )}
        {syncStatus === 'shared' && (
          <span className="absolute -top-2.5 right-3 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-cyan-400 text-slate-950 shadow-md">
            Juntos
          </span>
        )}
        <Handle
          type="target"
          position={Position.Left}
          className="!bg-slate-700 !w-3 !h-3 !border-2 !border-slate-800"
        />

        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-semibold px-1.5 py-0.5 bg-black/25 rounded-md text-slate-300">
              #{id}
            </span>
            <span className="text-[10px] font-medium px-1.5 py-0.5 bg-black/15 rounded-md text-slate-400">
              {anio}°A · {cuatrimestre}C
            </span>
            {status === 'approved' && typeof finalGrade === 'number' && (
              <span
                className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-emerald-500/25 text-emerald-400 border border-emerald-500/40 flex items-center gap-0.5"
                title={`Nota final: ${finalGrade}`}
              >
                <Star size={9} className="fill-current" /> {finalGrade}
              </span>
            )}
            {status === 'cursada' && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 bg-amber-500/20 px-1.5 py-0.5 rounded-sm border border-amber-500/30">
                Cursada
              </span>
            )}
            {status === 'recursada' && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-red-400 bg-red-500/20 px-1.5 py-0.5 rounded-sm border border-red-500/30 flex items-center gap-1">
                <AlertCircle size={10} /> Recursar
              </span>
            )}
          </div>
          <div className="flex gap-2 shrink-0">
            <div className={cn('p-1.5 rounded-full bg-black/20', iconColor)}>
              <Icon size={15} strokeWidth={2.5} />
            </div>
          </div>
        </div>

        <div className="text-sm font-medium leading-tight min-h-[38px]">{label}</div>

        {status === 'cursada' && (
          <div
            className="mt-0.5 flex items-center justify-between bg-black/25 rounded-lg p-2 border border-white/5"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-xs text-slate-300 font-medium">Llamados a Final</span>
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  'text-xs font-bold',
                  attempts > 0 ? 'text-amber-400' : 'text-slate-400'
                )}
              >
                {attempts}/3
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onIncrementAttempt(id);
                }}
                className="bg-amber-500/20 hover:bg-amber-500/40 text-amber-300 p-1 rounded-md transition-colors"
                title="Anotar final desaprobado"
                aria-label={`Anotar final desaprobado en ${label}`}
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        )}

        <Handle
          type="source"
          position={Position.Right}
          className="!bg-slate-700 !w-3 !h-3 !border-2 !border-slate-800"
        />
      </div>
    </div>
  );
}

export const SubjectNode = memo(SubjectNodeComponent, (prev, next) => {
  const a = prev.data;
  const b = next.data;
  return (
    a.id === b.id &&
    a.label === b.label &&
    a.status === b.status &&
    a.attempts === b.attempts &&
    a.finalGrade === b.finalGrade &&
    a.syncStatus === b.syncStatus &&
    a.canApprove === b.canApprove &&
    a.anio === b.anio &&
    a.cuatrimestre === b.cuatrimestre &&
    a.onIncrementAttempt === b.onIncrementAttempt
  );
});
