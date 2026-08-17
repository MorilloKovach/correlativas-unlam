import fs from 'fs';
import * as pdfjsLib from 'pdfjs-dist';

function normalizeText(str) {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

async function run() {
  const data = new Uint8Array(fs.readFileSync('47457272_historia_academica.pdf'));
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdf = await loadingTask.promise;
  
  const extractedLines = [];
  
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    
    const items = textContent.items;
    const yGroups = {};
    
    for (const item of items) {
      if ('str' in item && 'transform' in item) {
        const y = Math.round(item.transform[5]);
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
    
    const sortedYs = Object.keys(yGroups).map(Number).sort((a, b) => b - a);
    for (const y of sortedYs) {
      extractedLines.push(yGroups[y].join(' '));
    }
  }

  console.log("=== Extracted Lines ===");
  for (const line of extractedLines) {
    console.log(normalizeText(line));
  }
}

run().catch(console.error);
