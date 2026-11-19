import type { Materia } from '../data/types';

function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ImportedSubject {
  id: string;
  finalGrade?: number;
}

let workerInitialized = false;

export async function parseAcademicRecord(
  file: File,
  planEstudios: Materia[]
): Promise<ImportedSubject[]> {
  // Importación dinámica: pdfjs-dist (~450KB) solo se descarga cuando el usuario sube un PDF
  const [pdfjsLib, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  if (!workerInitialized) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
    workerInitialized = true;
  }

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;

  const extractedLines: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Agrupar items por coordenada Y para reconstruir filas respetando orden X (izq -> der)
    const yGroups = new Map<number, Array<{ x: number; str: string }>>();

    for (const item of textContent.items) {
      if ('str' in item && 'transform' in item && item.str.trim().length > 0) {
        const x = item.transform[4];
        const y = Math.round(item.transform[5]);

        let foundY = y;
        for (const existingY of yGroups.keys()) {
          if (Math.abs(existingY - y) <= 3) {
            foundY = existingY;
            break;
          }
        }

        const group = yGroups.get(foundY);
        if (group) {
          group.push({ x, str: item.str });
        } else {
          yGroups.set(foundY, [{ x, str: item.str }]);
        }
      }
    }

    const sortedYs = Array.from(yGroups.keys()).sort((a, b) => b - a);
    for (const y of sortedYs) {
      const rowItems = yGroups.get(y)!;
      rowItems.sort((a, b) => a.x - b.x);
      extractedLines.push(rowItems.map((i) => i.str).join(' '));
    }
  }

  const approvedSubjects: ImportedSubject[] = [];
  const seenIds = new Set<string>();

  // Mapa por código sin ceros a la izquierda (ej: "03621" -> "3621")
  const byNormalizedCode = new Map<string, Materia>();
  for (const materia of planEstudios) {
    const cleanCode = materia.id.replace(/^0+/, '');
    if (cleanCode) {
      byNormalizedCode.set(cleanCode, materia);
    }
  }

  // Ordenar por longitud descendente para priorizar nombres más específicos
  const sortedPlan = [...planEstudios]
    .map((m) => ({ materia: m, normalizedLabel: normalizeText(m.label) }))
    .sort((a, b) => b.normalizedLabel.length - a.normalizedLabel.length);

  for (const line of extractedLines) {
    const normalizedLine = normalizeText(line);

    // Filtrar explícitamente aplazos o ausentes
    if (/(reprobado|aplazado|ausente)/.test(normalizedLine)) {
      continue;
    }

    const parts = normalizedLine.split(/\s+/);
    let matchedMateria: Materia | undefined;

    // 1. Intentar coincidencia exacta por código de materia (3 a 5 dígitos, ignorando fechas/actas)
    for (const token of parts) {
      if (/^0*\d{3,5}$/.test(token)) {
        const cleanToken = token.replace(/^0+/, '');
        const candidate = byNormalizedCode.get(cleanToken);
        if (candidate) {
          matchedMateria = candidate;
          break;
        }
      }
    }

    // 2. Fallback por nombre normalizado sin tildes
    if (!matchedMateria) {
      for (const { materia, normalizedLabel } of sortedPlan) {
        if (normalizedLine.includes(normalizedLabel)) {
          matchedMateria = materia;
          break;
        }
      }
    }

    if (matchedMateria && !seenIds.has(matchedMateria.id)) {
      // Extraer la nota final (último entero entre 4 y 10, nunca el primer token que es el N° de fila)
      let finalGrade: number | undefined;
      for (let i = parts.length - 1; i >= 1; i--) {
        if (/^\d{1,2}$/.test(parts[i])) {
          const num = parseInt(parts[i], 10);
          if (num >= 4 && num <= 10) {
            finalGrade = num;
            break;
          }
        }
      }

      seenIds.add(matchedMateria.id);
      approvedSubjects.push(
        finalGrade !== undefined
          ? { id: matchedMateria.id, finalGrade }
          : { id: matchedMateria.id }
      );
    }
  }

  return approvedSubjects;
}
