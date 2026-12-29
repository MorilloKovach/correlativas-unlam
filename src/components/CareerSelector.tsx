import { useState, useEffect, useMemo } from 'react';
import { departamentos } from '../data/carreras';
import { useAuth } from '../contexts/AuthContext';
import { LogOut, BookOpen, GraduationCap, ArrowLeft, Search, X } from 'lucide-react';
import { cn } from '../lib/utils';

interface CareerSelectorProps {
  onComplete: () => void;
  isChangeMode?: boolean;
  onCancel?: () => void;
  isGuest?: boolean;
  onGuestComplete?: (careerId: string) => void;
}

function normalize(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function CareerSelector({
  onComplete,
  isChangeMode = false,
  onCancel,
  isGuest = false,
  onGuestComplete,
}: CareerSelectorProps) {
  const { userProfile, updateCareerId, logout } = useAuth();
  const [selectedDept, setSelectedDept] = useState<string | null>(null);
  const [selectedCareer, setSelectedCareer] = useState<string | null>(
    userProfile?.careerId || null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const canDismiss = Boolean(onCancel && (isChangeMode || isGuest));

  useEffect(() => {
    if (!canDismiss) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canDismiss, onCancel]);

  const filteredCareers = useMemo(() => {
    const q = normalize(searchQuery);
    if (!q) return null;
    return departamentos.flatMap((dept) =>
      dept.carreras
        .filter(
          (c) => normalize(c.name).includes(q) || normalize(dept.name).includes(q)
        )
        .map((c) => ({ ...c, deptName: dept.name }))
    );
  }, [searchQuery]);

  const handleSave = async () => {
    if (!selectedCareer) return;

    if (isGuest && onGuestComplete) {
      onGuestComplete(selectedCareer);
      return;
    }

    setLoading(true);
    await updateCareerId(selectedCareer);
    setLoading(false);
    onComplete();
  };

  const selectedDeptObj = departamentos.find((d) => d.id === selectedDept);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm"
      onClick={() => canDismiss && onCancel?.()}
      role="dialog"
      aria-modal="true"
      aria-label="Selector de carrera"
    >
      <div
        className="w-full max-w-2xl bg-slate-900 border border-slate-700 shadow-2xl rounded-2xl overflow-hidden flex flex-col max-h-[85dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-6 border-b border-slate-800 bg-slate-900/50 flex flex-col gap-3 shrink-0">
          <div>
            <h2 className="text-2xl font-bold bg-gradient-to-r from-blue-400 to-emerald-400 bg-clip-text text-transparent">
              {isChangeMode ? 'Cambiar de Carrera' : '¡Bienvenido!'}
            </h2>
            <p className="text-slate-400 mt-1 text-sm">
              {isChangeMode
                ? 'Seleccioná tu nueva carrera. Tu progreso actual se guardará aparte.'
                : 'Seleccioná tu departamento y carrera para comenzar a organizar tus correlativas.'}
            </p>
          </div>

          <div className="relative">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar carrera rápido (ej. Informática, Medicina, Contador)..."
              aria-label="Buscar carrera"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-8 py-2 text-base sm:text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 flex flex-col gap-4 sm:gap-6">
          {filteredCareers ? (
            <div>
              <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                <GraduationCap size={16} className="text-emerald-400" />
                Resultados ({filteredCareers.length})
              </h3>
              {filteredCareers.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">
                  No se encontraron carreras que coincidan con "{searchQuery}".
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {filteredCareers.map((carrera) => (
                    <button
                      key={carrera.id}
                      onClick={() => setSelectedCareer(carrera.id)}
                      className={cn(
                        'virtual-list-item text-left px-4 py-3 rounded-xl border transition-colors',
                        selectedCareer === carrera.id
                          ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-400'
                          : 'bg-slate-800/50 border-slate-700/50 text-slate-300 hover:bg-slate-800 hover:border-slate-600'
                      )}
                    >
                      <div className="font-medium">{carrera.name}</div>
                      <div className="text-xs opacity-70 mt-1">
                        {carrera.subjectCount} materias · {carrera.deptName}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Paso 1: Departamento */}
              <div>
                <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <BookOpen size={16} className="text-blue-400" />
                  1. Seleccioná tu Departamento
                </h3>
                <div className="grid grid-cols-1 gap-2">
                  {departamentos.map((dept) => (
                    <button
                      key={dept.id}
                      onClick={() => {
                        setSelectedDept(dept.id);
                        setSelectedCareer(null);
                      }}
                      className={cn(
                        'virtual-list-item text-left px-4 py-3 rounded-xl border transition-colors',
                        selectedDept === dept.id
                          ? 'bg-blue-500/10 border-blue-500/50 text-blue-400'
                          : 'bg-slate-800/50 border-slate-700/50 text-slate-300 hover:bg-slate-800 hover:border-slate-600'
                      )}
                    >
                      <div className="font-medium">{dept.name}</div>
                      <div className="text-xs opacity-70 mt-1">
                        {dept.carreras.length} carreras disponibles
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Paso 2: Carrera */}
              {selectedDeptObj && (
                <div className="animate-in fade-in slide-in-from-top-4 duration-200">
                  <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <GraduationCap size={16} className="text-emerald-400" />
                    2. Seleccioná tu Carrera
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedDeptObj.carreras.map((carrera) => (
                      <button
                        key={carrera.id}
                        onClick={() => setSelectedCareer(carrera.id)}
                        className={cn(
                          'virtual-list-item text-left px-4 py-3 rounded-xl border transition-colors',
                          selectedCareer === carrera.id
                            ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-400'
                            : 'bg-slate-800/50 border-slate-700/50 text-slate-300 hover:bg-slate-800 hover:border-slate-600'
                        )}
                      >
                        <div className="font-medium">{carrera.name}</div>
                        <div className="text-xs opacity-70 mt-1">
                          {carrera.subjectCount} materias en el plan
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-6 border-t border-slate-800 bg-slate-900/50 flex justify-between items-center shrink-0">
          {isGuest ? (
            <button
              onClick={onCancel}
              className="text-slate-400 hover:text-slate-200 text-sm flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <ArrowLeft size={16} /> Volver
            </button>
          ) : !isChangeMode ? (
            <button
              onClick={() => logout()}
              className="text-slate-400 hover:text-slate-200 text-sm flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <LogOut size={16} /> Cerrar Sesión
            </button>
          ) : (
            <button
              onClick={onCancel}
              className="text-slate-400 hover:text-slate-200 text-sm font-medium px-4 py-2 rounded-lg hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
          )}

          <button
            onClick={handleSave}
            disabled={!selectedCareer || loading}
            className={cn(
              'px-6 py-2.5 rounded-lg font-bold text-sm transition-colors flex items-center gap-2',
              selectedCareer && !loading
                ? 'bg-gradient-to-r from-blue-600 to-emerald-600 text-white shadow-lg hover:shadow-xl cursor-pointer'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            )}
          >
            {loading ? 'Guardando...' : 'Comenzar'}
          </button>
        </div>
      </div>
    </div>
  );
}
