import * as pdfjsLib from 'pdfjs-dist';

// Configurar el worker desde CDN para evitar problemas de empaquetado en Vite
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

function normalizeText(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export async function parseAcademicRecord(file: File, planEstudios: any[]): Promise<string[]> {
  const arrayBuffer = await file.arrayBuffer();
  
  // getDocument de pdfjs-dist
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  
  const extractedLines: string[] = [];
  
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    
    // Agrupar items por coordenada Y para formar líneas
    const items = textContent.items;
    const yGroups: Record<number, string[]> = {};
    
    for (const item of items) {
      if ('str' in item && 'transform' in item) {
        // La coordenada Y es el índice 5 de la matriz de transformación
        const y = Math.round(item.transform[5]);
        
        // Agrupar con una tolerancia de 3px
        let foundY = y;
        for (const existingY of Object.keys(yGroups).map(Number)) {
          if (Math.abs(existingY - y) <= 3) {
            foundY = existingY;
            break;
          }
        }
        
        if (!yGroups[foundY]) yGroups[foundY] = [];
        yGroups[foundY].push(item.str);
      }
    }
    
    // Ordenar líneas por Y descendente (origen Y=0 suele estar abajo en PDFs)
    const sortedYs = Object.keys(yGroups).map(Number).sort((a, b) => b - a);
    for (const y of sortedYs) {
      extractedLines.push(yGroups[y].join(' '));
    }
  }

  const approvedSubjectIds: string[] = [];
  
  // Ordenar el plan por longitud descendente para que "PROGRAMACION INICIAL" matchee antes que "PROGRAMACION"
  const sortedPlan = [...planEstudios].sort((a, b) => b.label.length - a.label.length);

  for (const line of extractedLines) {
    const normalizedLine = normalizeText(line);
    
    // Si la línea contiene explícitamente palabras de fracaso, la ignoramos.
    // El historial académico de UNLaM por defecto solo trae aprobadas, 
    // pero por las dudas filtramos aplazos o ausentes.
    const isFailed = /(reprobado|aplazado|ausente|\b[123]\b)/.test(normalizedLine);
    
    if (!isFailed) {
      for (const materia of sortedPlan) {
        if (!approvedSubjectIds.includes(materia.id)) {
          const normalizedLabel = normalizeText(materia.label);
          
          if (normalizedLine.includes(normalizedLabel)) {
            // También verificamos si el ID (código de materia, si aplica) está,
            // pero el nombre es suficiente.
            approvedSubjectIds.push(materia.id);
            break; // Pasamos a la siguiente línea del PDF
          }
        }
      }
    }
  }

  return approvedSubjectIds;
}
