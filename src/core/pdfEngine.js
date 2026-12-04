// PDF Engine: High-DPI Render, Text Extraction & White-Label Demo Generator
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

export function hydratePageImages(pages) {
  return Promise.all(
    pages.map((p) => new Promise((resolve) => {
      if (p.canvas) return resolve(p);
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = p.width || img.naturalWidth || 820;
        c.height = p.height || img.naturalHeight || 1120;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve({ ...p, canvas: c });
      };
      img.onerror = () => resolve(p);
      img.src = p.imageDataUrl || p.thumbUrl || '';
    }))
  );
}

export function buildSampleBook() {
  const demoContent = [
    {
      pageNumber: 1,
      kicker: 'DOCUMENTO DE EJEMPLO',
      title: 'Lectura Interactiva con Audio Automático',
      body: 'Este visor permite recorrer documentos PDF con animación fluida de giro de página y narración por voz automática. En la vista de Administrador puedes subir tus propios PDFs, editar el texto detectado y consultar el historial completo de actividad.',
      accent: '#f59e0b'
    },
    {
      pageNumber: 2,
      kicker: 'NAVEGACIÓN NATURAL',
      title: 'Arrastra las Esquinas para Doblar la Hoja',
      body: 'Puedes sujetar cualquier esquina del libro con el ratón o con el dedo para pasar de página de forma táctil, hacer zoom sobre cualquier detalle o usar las flechas del teclado y la barra espaciadora.',
      accent: '#ec4899'
    },
    {
      pageNumber: 3,
      kicker: 'AUDIO SIN INTERRUPCIONES',
      title: 'Narración Inteligente Página por Página',
      body: 'El texto detectado en cada hoja se divide en frases naturales para reproducirse de corrido sin silencios ni cortes, avanzando automáticamente a la siguiente página al finalizar.',
      accent: '#06b6d4'
    },
    {
      pageNumber: 4,
      kicker: 'GESTIÓN Y REGISTRO',
      title: 'Control Total desde la Vista Admin',
      body: 'Cambia a la pestaña Admin en la barra superior para subir nuevos PDFs, publicar o pausar documentos, revisar cada evento de lectura y conectar tu base de datos Supabase para sincronizar entre dispositivos.',
      accent: '#8b5cf6'
    }
  ];

  const pages = demoContent.map((d) => {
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
    ctx.font = '700 46px Georgia, serif';
    wrapText(ctx, d.title, 88, 220, w - 176, 56);

    ctx.fillStyle = d.accent;
    ctx.fillRect(88, 368, 92, 6);

    ctx.fillStyle = '#3f3f46';
    ctx.font = '400 26px Georgia, serif';
    wrapText(ctx, d.body, 88, 444, w - 176, 45);

    ctx.fillStyle = '#71717a';
    ctx.font = '600 17px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText(`Página ${d.pageNumber}`, w - 160, h - 78);

    const text = `${d.title}. ${d.body}`;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    return {
      pageNumber: d.pageNumber,
      width: w,
      height: h,
      canvas,
      imageDataUrl: dataUrl,
      thumbUrl: dataUrl,
      text,
      wordCount: countWords(text)
    };
  });

  return {
    id: 'demo-guide-001',
    title: 'Guía Interactiva de Ejemplo',
    status: 'published',
    pageCount: pages.length,
    totalWords: pages.reduce((s, p) => s + p.wordCount, 0),
    coverThumb: pages[0].thumbUrl,
    pages,
    createdAt: new Date().toISOString()
  };
}

export async function parsePDFFile(file, onProgress) {
  if (!window.pdfjsLib) throw new Error('PDF.js no está disponible.');
  const buffer = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
  const total = pdf.numPages;
  const pages = [];

  for (let i = 1; i <= total; i++) {
    if (onProgress) onProgress(i, total);
    const page = await pdf.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const targetScale = Math.min(2.1, Math.max(1.15, 1050 / baseVp.width));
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
    if (currentLine.length) lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());

    const extracted = lines.filter(Boolean).join('\n');

    const thumbCanvas = document.createElement('canvas');
    const thumbW = 150;
    const thumbH = Math.max(110, Math.round((canvas.height / canvas.width) * thumbW));
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    thumbCanvas.getContext('2d').drawImage(canvas, 0, 0, thumbW, thumbH);

    pages.push({
      pageNumber: i,
      width: canvas.width,
      height: canvas.height,
      canvas,
      imageDataUrl: canvas.toDataURL('image/jpeg', 0.82),
      thumbUrl: thumbCanvas.toDataURL('image/jpeg', 0.68),
      text: extracted,
      wordCount: countWords(extracted)
    });
  }

  return pages;
}
