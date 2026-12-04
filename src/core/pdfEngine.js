// PDF Engine: High-DPI Render, Reading-Order Text + Word Bounding Boxes & White-Label Demo
export function countWords(text) {
  const clean = (text || '').trim();
  return clean ? clean.split(/\s+/).length : 0;
}

function wrapTextWithBoxes(ctx, text, x, y, maxW, lineH, fontSize, pageW, pageH, wordBoxes, baseOffset) {
  const regex = /\S+/g;
  const tokens = [];
  let m;
  while ((m = regex.exec(text)) !== null) {
    tokens.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  }

  let cy = y;
  let lineTokens = [];
  let lineStr = '';

  const flushLine = () => {
    if (!lineTokens.length) return;
    let cx = x;
    const spaceW = ctx.measureText(' ').width;
    lineTokens.forEach((tk, idx) => {
      if (idx > 0) cx += spaceW;
      const ww = ctx.measureText(tk.word).width;
      ctx.fillText(tk.word, cx, cy);
      wordBoxes.push({
        word: tk.word,
        startChar: baseOffset + tk.start,
        endChar: baseOffset + tk.end,
        x: Math.max(0, (cx - 4) / pageW),
        y: Math.max(0, (cy - fontSize * 0.88) / pageH),
        w: Math.min(1, (ww + 8) / pageW),
        h: Math.min(1, (fontSize * 1.18) / pageH)
      });
      cx += ww;
    });
    lineTokens = [];
    lineStr = '';
  };

  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    const test = lineStr ? `${lineStr} ${tk.word}` : tk.word;
    if (ctx.measureText(test).width > maxW && lineTokens.length > 0) {
      flushLine();
      cy += lineH;
      lineTokens = [tk];
      lineStr = tk.word;
    } else {
      lineTokens.push(tk);
      lineStr = test;
    }
  }
  flushLine();
  return cy;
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
      body: 'Este visor permite recorrer documentos PDF con animación fluida de giro de página y narración por voz automática. Cada palabra se resalta en tiempo real mientras avanza la locución.',
      accent: '#f59e0b'
    },
    {
      pageNumber: 2,
      kicker: 'NAVEGACIÓN NATURAL',
      title: 'Arrastra las Esquinas para Doblar la Hoja',
      body: 'Puedes sujetar cualquier esquina del libro con el ratón o con el dedo para doblar la página en perspectiva curva, hacer zoom sobre cualquier detalle o usar las flechas del teclado.',
      accent: '#ec4899'
    },
    {
      pageNumber: 3,
      kicker: 'VOCES NEURONALES',
      title: 'Compatible con Clipchamp y ElevenLabs',
      body: 'El motor de narración soporta voces neuronales de Microsoft Clipchamp y ElevenLabs con sincronización palabra por palabra, avanzando automáticamente a la siguiente página al terminar.',
      accent: '#06b6d4'
    },
    {
      pageNumber: 4,
      kicker: 'GESTIÓN Y REGISTRO',
      title: 'Control Total desde la Vista Admin',
      body: 'Cambia a la pestaña Admin en la barra superior para subir nuevos PDFs, configurar tus voces de ElevenLabs o Clipchamp, editar el texto detectado y conectar Supabase.',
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

    const wordBoxes = [];
    const titlePrefix = `${d.title}. `;
    const text = `${titlePrefix}${d.body}`;

    ctx.fillStyle = '#18181b';
    ctx.font = '700 46px Georgia, serif';
    wrapTextWithBoxes(ctx, d.title, 88, 220, w - 176, 56, 46, w, h, wordBoxes, 0);

    ctx.fillStyle = d.accent;
    ctx.fillRect(88, 368, 92, 6);

    ctx.fillStyle = '#3f3f46';
    ctx.font = '400 26px Georgia, serif';
    wrapTextWithBoxes(ctx, d.body, 88, 444, w - 176, 45, 26, w, h, wordBoxes, titlePrefix.length);

    ctx.fillStyle = '#71717a';
    ctx.font = '600 17px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText(`Página ${d.pageNumber}`, w - 160, h - 78);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    return {
      pageNumber: d.pageNumber,
      width: w,
      height: h,
      canvas,
      imageDataUrl: dataUrl,
      thumbUrl: dataUrl,
      text,
      wordBoxes,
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
    let extracted = '';
    const wordBoxes = [];

    textContent.items.forEach((item) => {
      const str = item.str || '';
      if (!str.trim()) return;

      const pdfY = item.transform ? Math.round(item.transform[5]) : null;
      if (extracted.length > 0) {
        if (lastY !== null && pdfY !== null && Math.abs(pdfY - lastY) > 6) {
          extracted += '\n';
        } else {
          extracted += ' ';
        }
      }
      if (pdfY !== null) lastY = pdfY;

      // Project PDF item bounding box into viewport canvas pixels
      let tx = 0, ty = 0, fontH = 16, itemW = 40;
      if (item.transform && window.pdfjsLib.Util?.transform) {
        const m = window.pdfjsLib.Util.transform(vp.transform, item.transform);
        tx = m[4];
        ty = m[5];
        fontH = Math.max(10, Math.hypot(m[2], m[3]) || ((item.height || 12) * targetScale));
        itemW = Math.max(6, (item.width || 0) * targetScale);
      }

      const rawLen = Math.max(1, str.length);
      const regex = /\S+/g;
      let match;
      let firstWordInItem = true;
      while ((match = regex.exec(str)) !== null) {
        if (!firstWordInItem) extracted += ' ';
        firstWordInItem = false;

        const wText = match[0];
        const startChar = extracted.length;
        extracted += wText;
        const endChar = extracted.length;

        const fracStart = match.index / rawLen;
        const fracLen = wText.length / rawLen;
        const wx = tx + itemW * fracStart;
        const ww = Math.max(8, itemW * fracLen);

        wordBoxes.push({
          word: wText,
          startChar,
          endChar,
          x: Math.max(0, (wx - 3) / canvas.width),
          y: Math.max(0, (ty - fontH * 0.9) / canvas.height),
          w: Math.min(1, (ww + 6) / canvas.width),
          h: Math.min(1, (fontH * 1.18) / canvas.height)
        });
      }
    });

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
      wordBoxes,
      wordCount: countWords(extracted)
    });
  }

  return pages;
}
