// VoxFolio v3 — PDF Engine (High-DPI Render + Reading-Order Text Extraction)
export function countWords(text) {
  const clean = (text || '').trim();
  return clean ? clean.split(/\s+/).length : 0;
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (let i = 0; i < words.length; i++) {
    const test = line + words[i] + ' ';
    if (ctx.measureText(test).width > maxW && i > 0) {
      ctx.fillText(line.trim(), x, cy);
      line = words[i] + ' ';
      cy += lineH;
    } else {
      line = test;
    }
  }
  if (line.trim()) ctx.fillText(line.trim(), x, cy);
}

export function buildDemoPages() {
  const demoContent = [
    {
      pageNumber: 1,
      kicker: 'EDICIÓN STUDIO · MOTOR CANVAS',
      title: 'El Futuro de tus Documentos en PDF',
      body: 'Arrastra o monta cualquier archivo PDF desde el botón superior. VoxFolio renderiza cada página en un lienzo interactivo de 60 FPS con física de doblez real y lectura automática por voz.',
      accent: '#f59e0b'
    },
    {
      pageNumber: 2,
      kicker: 'FÍSICA DE PÁGINA INTERACTIVA',
      title: 'Arrastra las Esquinas para Girar',
      body: 'Puedes sujetar con el ratón o el dedo cualquier esquina derecha o izquierda de la hoja y arrastrarla suavemente para doblar el papel con iluminación dinámica, o usar las flechas del teclado.',
      accent: '#ec4899'
    },
    {
      pageNumber: 3,
      kicker: 'AUDIO INTELIGENTE SIN CORTES',
      title: 'Narración Automática Página a Página',
      body: 'Al cargar un PDF detectamos el texto en orden de lectura y lo dividimos en frases naturales para que el narrador lea de corrido sin silencios ni bloqueos, pasando de página al terminar.',
      accent: '#06b6d4'
    },
    {
      pageNumber: 4,
      kicker: 'ADAPTACIÓN TOTAL A CUALQUIER PANTALLA',
      title: 'Listo para Manuales, Cuentos y Presentaciones',
      body: 'No importa si tu PDF es vertical, horizontal o panorámico: el motor Canvas calcula la proporción exacta de cada hoja, ofrece zoom fluido, miniaturas laterales y exportación completa a texto.',
      accent: '#8b5cf6'
    }
  ];

  return demoContent.map((d) => {
    const w = 820;
    const h = 1120;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#fffdf9');
    grad.addColorStop(1, '#f5efe4');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalAlpha = 0.11;
    ctx.fillStyle = d.accent;
    ctx.beginPath();
    ctx.arc(w - 110, 120, 170, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(24, 24, 27, 0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(46, 46, w - 92, h - 92);

    ctx.fillStyle = d.accent;
    ctx.font = '700 17px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText(d.kicker, 88, 138);

    ctx.fillStyle = '#18181b';
    ctx.font = '700 48px Georgia, serif';
    wrapText(ctx, d.title, 88, 220, w - 176, 58);

    ctx.fillStyle = d.accent;
    ctx.fillRect(88, 368, 92, 6);

    ctx.fillStyle = '#3f3f46';
    ctx.font = '400 27px Georgia, serif';
    wrapText(ctx, d.body, 88, 444, w - 176, 46);

    ctx.fillStyle = '#71717a';
    ctx.font = '600 17px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText(`VoxFolio Interactive Edition`, 88, h - 80);
    ctx.fillText(`0${d.pageNumber}`, w - 120, h - 80);

    const text = `${d.title}. ${d.body}`;
    return {
      pageNumber: d.pageNumber,
      width: w,
      height: h,
      canvas,
      thumbUrl: canvas.toDataURL('image/jpeg', 0.65),
      text,
      wordCount: countWords(text)
    };
  });
}

export async function parsePDFFile(file, onProgress) {
  if (!window.pdfjsLib) {
    throw new Error('PDF.js no está disponible.');
  }
  const buffer = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
  const total = pdf.numPages;
  const pages = [];

  for (let i = 1; i <= total; i++) {
    if (onProgress) onProgress(i, total);
    const page = await pdf.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const targetScale = Math.min(2.4, Math.max(1.25, 1150 / baseVp.width));
    const vp = page.getViewport({ scale: targetScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: vp }).promise;

    const textContent = await page.getTextContent();
    let lastY = null;
    const lines = [];
    let currentLine = [];
    textContent.items.forEach((item) => {
      const str = item.str || '';
      const y = item.transform ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
        if (currentLine.length) lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
        currentLine = [];
      }
      if (str.trim()) currentLine.push(str);
      if (y !== null) lastY = y;
    });
    if (currentLine.length) {
      lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
    }

    const extracted = lines.filter(Boolean).join('\n');

    const thumbCanvas = document.createElement('canvas');
    const thumbW = 160;
    const thumbH = Math.max(120, Math.round((canvas.height / canvas.width) * thumbW));
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    thumbCanvas.getContext('2d').drawImage(canvas, 0, 0, thumbW, thumbH);

    pages.push({
      pageNumber: i,
      width: canvas.width,
      height: canvas.height,
      canvas,
      thumbUrl: thumbCanvas.toDataURL('image/jpeg', 0.72),
      text: extracted,
      wordCount: countWords(extracted)
    });
  }

  return pages;
}
