import { useState, useRef, useEffect } from 'react';
import { Upload, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { parseAcademicRecord, PdfParseError } from '../lib/pdfParser';
import type { ImportedSubject } from '../lib/pdfParser';
import type { Materia } from '../data/types';

interface PdfUploaderProps {
  planEstudios: Materia[];
  onImport: (subjects: ImportedSubject[]) => void;
}

export function PdfUploader({ planEstudios, onImport }: PdfUploaderProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportedSubject[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (result === null && !error) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setResult(null);
        setError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [result, error]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fileType = (file.type || '').toLowerCase();
    const hasPdfMime = fileType === 'application/pdf' || fileType === 'application/x-pdf';
    const hasPdfExt = file.name.toLowerCase().endsWith('.pdf');
    const hasUnknownMime = fileType === '' || fileType === 'application/octet-stream';

    if (!hasPdfMime && !hasPdfExt && !hasUnknownMime) {
      setError('Por favor subí un archivo PDF válido.');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    setIsProcessing(true);
    setError(null);
    setResult(null);

    try {
      const approvedIds = await parseAcademicRecord(file, planEstudios);
      setResult(approvedIds);
    } catch (err) {
      console.error(err);
      if (err instanceof PdfParseError) {
        setError(err.message);
      } else {
        setError(
          'Ocurrió un error al procesar el PDF. Asegurate de que sea un historial académico válido de UNLaM.'
        );
      }
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleConfirm = () => {
    if (result) {
      onImport(result);
      setResult(null);
    }
  };

  return (
    <>
      <label
        className={`flex-1 flex items-center justify-center gap-2 text-xs font-semibold py-2 px-3 rounded-md transition-colors bg-slate-700/50 text-slate-300 hover:bg-slate-700 hover:text-slate-200 border border-slate-600/50 cursor-pointer focus-within:ring-2 focus-within:ring-blue-500 ${
          isProcessing ? 'opacity-60 pointer-events-none' : ''
        }`}
        title="Importar Historial Académico (PDF)"
      >
        {isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
        {isProcessing ? 'Procesando PDF...' : 'Importar PDF'}
        <input
          type="file"
          ref={fileInputRef}
          accept="application/pdf,.pdf"
          disabled={isProcessing}
          className="sr-only"
          onChange={handleFileChange}
        />
      </label>

      {/* Modal de Resultados */}
      {result !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setResult(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Resultado de importación de PDF"
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 flex flex-col items-center text-center gap-4">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center">
                <CheckCircle2 size={32} className="text-emerald-400" />
              </div>

              <h2 className="text-xl font-bold text-slate-100">¡Análisis Completado!</h2>

              {result.length > 0 ? (
                <>
                  <p className="text-slate-300">
                    Encontramos <strong className="text-emerald-400 text-lg">{result.length}</strong>{' '}
                    materias aprobadas en tu historial académico.
                  </p>
                  <div className="text-xs text-slate-400 mt-2 bg-slate-800/50 p-3 rounded-lg border border-slate-700 w-full max-h-48 overflow-y-auto space-y-1">
                    {result.map((subj) => {
                      const mat = planEstudios.find((m) => m.id === subj.id);
                      if (!mat) return null;
                      return (
                        <div key={subj.id} className="truncate flex justify-between gap-2">
                          <span className="truncate">{mat.label}</span>
                          {subj.finalGrade !== undefined && (
                            <span className="text-emerald-400 font-bold shrink-0">
                              {subj.finalGrade}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <AlertTriangle className="text-amber-400" size={24} />
                  <p className="text-slate-300">
                    No se detectaron materias aprobadas que coincidan con tu plan actual.
                  </p>
                </div>
              )}

              <div className="flex gap-3 w-full mt-4">
                <button
                  onClick={() => setResult(null)}
                  className="flex-1 py-2.5 rounded-lg font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors"
                >
                  Cancelar
                </button>
                {result.length > 0 && (
                  <button
                    onClick={handleConfirm}
                    className="flex-1 py-2.5 rounded-lg font-semibold text-slate-900 bg-emerald-400 hover:bg-emerald-500 transition-colors"
                  >
                    Importar Materias
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Error */}
      {error && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setError(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Error al leer PDF"
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-sm p-6 flex flex-col items-center text-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <AlertTriangle className="text-red-400" size={32} />
            <h2 className="text-lg font-bold text-slate-100">Error al leer PDF</h2>
            <p className="text-sm text-slate-300">{error}</p>
            <button
              onClick={() => setError(null)}
              className="w-full py-2.5 rounded-lg font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors mt-2"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
}
