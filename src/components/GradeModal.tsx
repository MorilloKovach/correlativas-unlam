import { useState, useEffect } from 'react';
import { X, Save, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { SubjectState } from '../hooks/useCorrelativas';
import { cn } from '../lib/utils';

interface GradeModalProps {
  subjectName: string;
  subjectState: SubjectState;
  canApprove: boolean;
  onSave: (updates: Partial<SubjectState>) => void;
  onReset: () => void;
  onClose: () => void;
}

export function GradeModal({
  subjectName,
  subjectState,
  canApprove,
  onSave,
  onReset,
  onClose,
}: GradeModalProps) {
  const [p1, setP1] = useState<string>(subjectState.p1 ? subjectState.p1.toString() : '');
  const [p2, setP2] = useState<string>(subjectState.p2 ? subjectState.p2.toString() : '');
  const [isPromediable, setIsPromediable] = useState<boolean>(Boolean(subjectState.isPromediable));
  const [finalGrade, setFinalGrade] = useState<string>(
    typeof subjectState.finalGrade === 'number' ? subjectState.finalGrade.toString() : ''
  );

  // Cerrar con tecla Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const n1 = parseFloat(p1);
  const n2 = parseFloat(p2);
  const nf = parseFloat(finalGrade);

  const initialManualGrade = (() => {
    if (subjectState.finalGrade && subjectState.finalGrade >= 7) {
      return subjectState.finalGrade;
    }
    if (
      subjectState.isPromediable &&
      subjectState.status === 'cursada' &&
      subjectState.p1 &&
      subjectState.p2 &&
      (subjectState.p1 + subjectState.p2) / 2 === 6.5
    ) {
      return 6;
    }
    return null;
  })();

  const [manualPromoGrade, setManualPromoGrade] = useState<number | null>(initialManualGrade);

  const avg = (n1 + n2) / 2;
  const hasDecimal = !Number.isNaN(avg) && (n1 + n2) % 2 !== 0;

  let currentPromoGrade = avg;
  if (hasDecimal) {
    if (manualPromoGrade === Math.floor(avg) || manualPromoGrade === Math.ceil(avg)) {
      currentPromoGrade = manualPromoGrade;
    } else {
      currentPromoGrade = Math.ceil(avg);
    }
  }

  const isP1Valid = !Number.isNaN(n1) && n1 >= 1 && n1 <= 10;
  const isP2Valid = !Number.isNaN(n2) && n2 >= 1 && n2 <= 10;
  const isNfValid = !Number.isNaN(nf) && nf >= 1 && nf <= 10;
  const isAlreadyApprovedDirect = subjectState.status === 'approved' && !isP1Valid && !isP2Valid;

  const isBorderlinePromediable =
    isPromediable && isP1Valid && isP2Valid && n1 >= 4 && n2 >= 4 && avg === 6.5;

  let condicion = isAlreadyApprovedDirect ? 'Aprobada' : 'Cursando';
  let requiereFinal = false;
  let esRecursante = false;
  let esPromocion = false;

  if (isP1Valid && isP2Valid) {
    if (n1 < 4 || n2 < 4) {
      condicion = 'Recursante (Aplazo en parcial)';
      esRecursante = true;
    } else if (n1 >= 7 && n2 >= 7) {
      if (canApprove) {
        condicion = 'Promocionada';
        esPromocion = true;
      } else {
        condicion = 'A Final (Debe finales previos)';
        requiereFinal = true;
      }
    } else if (isPromediable && avg >= 7) {
      if (canApprove) {
        condicion = 'Promocionada (Promediable)';
        esPromocion = true;
      } else {
        condicion = 'A Final (Debe finales previos)';
        requiereFinal = true;
      }
    } else if (isBorderlinePromediable) {
      if (currentPromoGrade === 7) {
        if (canApprove) {
          condicion = 'Promocionada (Promediable)';
          esPromocion = true;
        } else {
          condicion = 'A Final (Debe finales previos)';
          requiereFinal = true;
        }
      } else {
        condicion = !canApprove ? 'A Final (Debe finales previos)' : 'A Final (Queda en 6)';
        requiereFinal = true;
      }
    } else {
      condicion = !canApprove ? 'A Final (Debe finales previos)' : 'A Final';
      requiereFinal = true;
    }
  } else if ((isP1Valid && n1 < 4) || (isP2Valid && n2 < 4)) {
    condicion = 'Recursante (Aplazo en parcial)';
    esRecursante = true;
  }

  const handleSave = () => {
    const updates: Partial<SubjectState> = {
      isPromediable: isPromediable ? true : undefined,
    };

    if (isP1Valid) updates.p1 = n1;
    else updates.p1 = undefined;

    if (isP2Valid) updates.p2 = n2;
    else updates.p2 = undefined;

    if (esRecursante) {
      updates.status = 'recursada';
      updates.finalGrade = undefined;
    } else if (esPromocion) {
      updates.status = 'approved';
      updates.finalGrade = currentPromoGrade;
    } else if (requiereFinal) {
      if (!canApprove) {
        updates.status = 'cursada';
        updates.finalGrade = undefined;
      } else if (isNfValid) {
        updates.finalGrade = nf;
        if (nf >= 4) {
          updates.status = 'approved';
        } else {
          updates.status = 'cursada';
          updates.attempts = (subjectState.attempts || 0) + 1;
          if (updates.attempts >= 3) {
            updates.status = 'recursada';
          }
        }
      } else {
        updates.status = 'cursada';
        updates.finalGrade = undefined;
      }
    } else if (isAlreadyApprovedDirect) {
      updates.status = 'approved';
      updates.finalGrade = isNfValid && nf >= 4 ? nf : undefined;
    } else if (isNfValid && nf >= 4 && canApprove) {
      updates.status = 'approved';
      updates.finalGrade = nf;
    } else {
      updates.status = 'cursada';
      updates.finalGrade = undefined;
    }

    onSave(updates);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Notas de ${subjectName}`}
    >
      <div
        className="w-full max-w-sm bg-slate-900 border border-slate-700 shadow-2xl rounded-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-slate-800 bg-slate-900/50 flex justify-between items-center">
          <h2 className="text-lg font-bold text-slate-100 truncate pr-4">{subjectName}</h2>
          <button
            onClick={onClose}
            aria-label="Cerrar modal"
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-400 uppercase">Parcial 1</label>
              <input
                type="number"
                inputMode="decimal"
                min="1"
                max="10"
                value={p1}
                onChange={(e) => setP1(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500 transition-colors"
                placeholder="Ej: 4"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-400 uppercase">Parcial 2</label>
              <input
                type="number"
                inputMode="decimal"
                min="1"
                max="10"
                value={p2}
                onChange={(e) => setP2(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500 transition-colors"
                placeholder="Ej: 9"
              />
            </div>
          </div>

          {/* Switch de materia promediable */}
          <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-slate-800/40 border border-slate-700/60">
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-slate-200">Materia promediable</span>
              <span className="text-[10px] text-slate-400 leading-tight">
                Con promedio 6.5 (ej. 4 y 9) elegís 6 a final o 7 promoción
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isPromediable}
              aria-label="Materia promediable"
              onClick={() => setIsPromediable((prev) => !prev)}
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                isPromediable ? 'bg-emerald-500' : 'bg-slate-700'
              )}
            >
              <span
                className={cn(
                  'pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200',
                  isPromediable ? 'translate-x-5' : 'translate-x-0'
                )}
              />
            </button>
          </div>

          <div
            className={cn(
              'p-3 rounded-xl border flex items-center justify-between gap-3 transition-colors',
              esPromocion || isAlreadyApprovedDirect
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : esRecursante
                ? 'bg-red-500/10 border-red-500/30 text-red-400'
                : requiereFinal
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                : 'bg-slate-800/50 border-slate-700 text-slate-300'
            )}
          >
            <div className="flex-1 font-medium text-sm flex items-center gap-2">
              {isAlreadyApprovedDirect && <CheckCircle2 size={16} />}
              {condicion}
            </div>
            {(esPromocion || isBorderlinePromediable) && (
              <div className="flex items-center gap-1.5 shrink-0">
                {hasDecimal ? (
                  <>
                    <span className="text-[10px] opacity-80 mr-0.5 uppercase font-bold">
                      Queda:
                    </span>
                    <button
                      type="button"
                      onClick={() => setManualPromoGrade(Math.floor(avg))}
                      title={isBorderlinePromediable ? 'Llevar a final con 6' : undefined}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-sm font-bold transition-colors',
                        currentPromoGrade === Math.floor(avg)
                          ? isBorderlinePromediable
                            ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30'
                            : 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30'
                          : 'bg-black/20 text-slate-300 hover:bg-black/35'
                      )}
                    >
                      {Math.floor(avg)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setManualPromoGrade(Math.ceil(avg))}
                      title={isBorderlinePromediable ? 'Promocionar con 7' : undefined}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-sm font-bold transition-colors',
                        currentPromoGrade === Math.ceil(avg)
                          ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30'
                          : 'bg-black/20 text-slate-300 hover:bg-black/35'
                      )}
                    >
                      {Math.ceil(avg)}
                    </button>
                  </>
                ) : (
                  <div className="text-base font-bold bg-emerald-500/20 px-3 py-1 rounded-lg">
                    Nota: {avg}
                  </div>
                )}
              </div>
            )}
          </div>

          {(requiereFinal || isAlreadyApprovedDirect || (!isP1Valid && !isP2Valid && canApprove)) && (
            <div className="flex flex-col gap-1.5">
              <label
                className={cn(
                  'text-xs font-semibold uppercase flex items-center gap-1',
                  requiereFinal ? 'text-amber-400' : 'text-emerald-400'
                )}
              >
                {requiereFinal ? (
                  <>
                    <AlertTriangle size={12} /> Nota de Final (Intento{' '}
                    {Math.min((subjectState.attempts || 0) + 1, 3)}/3)
                  </>
                ) : (
                  'Nota Final directa (opcional)'
                )}
              </label>
              {requiereFinal && !canApprove ? (
                <div className="w-full bg-slate-950/50 border border-slate-700/50 rounded-lg px-3 py-2 text-slate-400 text-sm">
                  Adeudás el final de una materia correlativa anterior. No podés rendir este final
                  hasta aprobarla.
                </div>
              ) : (
                <>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    max="10"
                    value={finalGrade}
                    onChange={(e) => setFinalGrade(e.target.value)}
                    className={cn(
                      'w-full bg-slate-950 border rounded-lg px-3 py-2 text-slate-200 focus:outline-none transition-colors',
                      requiereFinal
                        ? 'border-amber-500/50 focus:border-amber-400'
                        : 'border-emerald-500/40 focus:border-emerald-400'
                    )}
                    placeholder={
                      requiereFinal ? 'Si ya lo rendiste...' : 'Ej: 8 (para promedio)'
                    }
                  />
                  {requiereFinal && (subjectState.attempts || 0) > 0 && (
                    <span className="text-[10px] text-slate-500">
                      Ya has desaprobado {subjectState.attempts} vez/veces este final.
                    </span>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-800 bg-slate-900/50 flex justify-between items-center gap-2">
          <button
            onClick={() => {
              onReset();
              onClose();
            }}
            className="px-3 py-2 rounded-lg text-sm font-medium text-red-400 hover:text-red-300 hover:bg-red-950/30 transition-colors"
          >
            Borrar Progreso
          </button>
          <div className="flex gap-2">
            {subjectState.status === 'cursada' &&
              canApprove &&
              !esRecursante &&
              !esPromocion &&
              !requiereFinal &&
              !isNfValid && (
                <button
                  onClick={() => {
                    onSave({ status: 'approved' });
                    onClose();
                  }}
                  className="px-3 py-2 rounded-lg text-sm font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
                >
                  Aprobar sin nota
                </button>
              )}
            <button
              onClick={handleSave}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-5 py-2 rounded-lg font-medium transition-colors"
            >
              <Save size={16} /> Guardar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
