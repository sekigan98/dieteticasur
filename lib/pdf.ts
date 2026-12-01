import { pdfItemsToLines } from './pdf-lines.mjs';
export async function pdfText(file: File) {
  if (file.size > 25 * 1024 * 1024) throw new Error('El PDF debe pesar menos de 25 MB.');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
  const task = pdfjs.getDocument({data: new Uint8Array(await file.arrayBuffer()), useSystemFonts: true});
  const pdf = await task.promise;
  try {
    if(pdf.numPages > 60) throw new Error('El PDF admite hasta 60 páginas.');
    const pages: string[]=[];
    for(let n=1;n<=pdf.numPages;n++) {
      const page=await pdf.getPage(n),content=await page.getTextContent();
      pages.push(pdfItemsToLines(content.items));
    }
    const text=pages.join('\n\f\n');
    if(text.trim().length<40)throw new Error('El PDF no tiene texto seleccionable. Necesita reconocimiento de texto (OCR) o carga manual.');
    return text;
  } finally {await task.destroy();}
}
