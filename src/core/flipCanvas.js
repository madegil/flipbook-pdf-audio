// Interactive 60FPS HTML5 Canvas Flipbook Engine (3D Curved 2-Page Curl + Word Highlighting)
export class FlipCanvasEngine {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;

    this.pages = [];
    this.currentIndex = 0;
    this.twoPageMode = true;
    this.zoom = 1.0;
    this.speakingPageNumber = null;
    this.activeWord = null; // { pageNumber, charIndex, charLength }

    // Flip animation state
    this.animating = false;
    this.dragging = false;
    this.flipDir = 0; // 1 = next, -1 = prev
    this.flipProgress = 0; // 0 -> 1
    this.hoverCorner = null; // 'right' | 'left' | null
    this.dragStartX = 0;

    // Computed layout metrics
    this.metrics = { x: 0, y: 0, pageW: 300, pageH: 400, totalW: 600, cols: 2 };

    this._bindEvents();
    this._loop = this._loop.bind(this);
    this._rafId = requestAnimationFrame(this._loop);
  }

  setPages(pages) {
    this.pages = pages || [];
    this.currentIndex = 0;
    this.animating = false;
    this.dragging = false;
    this.flipProgress = 0;
    this.activeWord = null;
    this.resize();
  }

  setTwoPageMode(enabled) {
    this.twoPageMode = Boolean(enabled);
    if (this.twoPageMode && this.currentIndex % 2 !== 0) {
      this.currentIndex = Math.max(0, this.currentIndex - 1);
    }
    this.resize();
  }

  setZoom(z) {
    this.zoom = Math.max(0.75, Math.min(1.85, z));
    this.resize();
  }

  setSpeakingPage(pageNum) {
    this.speakingPageNumber = pageNum;
    if (!pageNum) this.activeWord = null;
  }

  setActiveWord(wordInfo) {
    this.activeWord = wordInfo || null;
  }

  getStep() {
    return this.twoPageMode ? 2 : 1;
  }

  getVisibleIndices() {
    if (!this.pages.length) return [];
    if (!this.twoPageMode) return [this.currentIndex];
    const list = [this.currentIndex];
    if (this.currentIndex + 1 < this.pages.length) list.push(this.currentIndex + 1);
    return list;
  }

  canNext() {
    return this.currentIndex + this.getStep() < this.pages.length;
  }

  canPrev() {
    return this.currentIndex > 0;
  }

  jumpToIndex(idx) {
    if (!this.pages.length) return;
    let target = Math.max(0, Math.min(this.pages.length - 1, idx));
    if (this.twoPageMode && target % 2 !== 0) target = Math.max(0, target - 1);
    this.currentIndex = target;
    this.animating = false;
    this.flipProgress = 0;
    this.resize();
    if (this.callbacks.onPageChange) this.callbacks.onPageChange(this.currentIndex, false);
  }

  flipNext(fromAuto = false) {
    if (this.animating || !this.canNext()) return;
    this._startFlip(1, 0, fromAuto);
  }

  flipPrev() {
    if (this.animating || !this.canPrev()) return;
    this._startFlip(-1, 0, false);
  }

  _startFlip(dir, initialProgress = 0, fromAuto = false) {
    this.animating = true;
    this.flipDir = dir;
    this.flipProgress = initialProgress;
    this._fromAuto = fromAuto;
    this._animStart = performance.now();
    this._animFrom = initialProgress;
    this._animDuration = Math.max(260, (1 - initialProgress) * 640);
    if (this.callbacks.onFlipStart) this.callbacks.onFlipStart(dir);
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(200, Math.floor(rect.height));

    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.viewW = w;
    this.viewH = h;

    const refPage = this.pages[this.currentIndex] || { width: 820, height: 1120 };
    const aspect = (refPage.width || 820) / (refPage.height || 1120);
    const cols = this.twoPageMode ? 2 : 1;

    const padX = w < 640 ? 16 : 112;
    const padY = w < 640 ? 12 : 48;
    const availW = Math.max(160, w - padX);
    const availH = Math.max(180, h - padY);

    let pageH = availH;
    let pageW = pageH * aspect;
    if (pageW * cols > availW) {
      pageW = availW / cols;
      pageH = pageW / aspect;
    }

    pageW *= this.zoom;
    pageH *= this.zoom;

    const totalW = pageW * cols;
    const x = Math.round((w - totalW) / 2);
    const y = Math.round((h - pageH) / 2);

    this.metrics = { x, y, pageW, pageH, totalW, cols };
  }

  _bindEvents() {
    const getPos = (e) => {
      const r = this.canvas.getBoundingClientRect();
      const pt = e.touches ? e.touches[0] : e;
      return { x: pt.clientX - r.left, y: pt.clientY - r.top };
    };

    const onDown = (e) => {
      if (this.animating || !this.pages.length) return;
      const p = getPos(e);
      const { x, y, totalW, pageH } = this.metrics;
      if (p.x < x - 20 || p.x > x + totalW + 20 || p.y < y - 10 || p.y > y + pageH + 10) return;

      const midX = x + totalW / 2;
      if (p.x >= midX && this.canNext()) {
        this.dragging = true;
        this.flipDir = 1;
        this.dragStartX = p.x;
        this.flipProgress = 0.02;
      } else if (p.x < midX && this.canPrev()) {
        this.dragging = true;
        this.flipDir = -1;
        this.dragStartX = p.x;
        this.flipProgress = 0.02;
      }
    };

    const onMove = (e) => {
      const p = getPos(e);
      const { x, y, totalW, pageW, pageH } = this.metrics;

      if (!this.dragging) {
        const nearRight = p.x > x + totalW - 65 && p.x <= x + totalW + 10 && p.y >= y && p.y <= y + pageH;
        const nearLeft = p.x >= x - 10 && p.x < x + 65 && p.y >= y && p.y <= y + pageH;
        this.hoverCorner = nearRight && this.canNext() ? 'right' : (nearLeft && this.canPrev() ? 'left' : null);
        return;
      }

      const span = Math.max(120, this.twoPageMode ? totalW * 0.85 : pageW * 0.9);
      const delta = this.flipDir === 1 ? (this.dragStartX - p.x) : (p.x - this.dragStartX);
      this.flipProgress = Math.max(0.01, Math.min(0.98, delta / span));
    };

    const onUp = () => {
      if (!this.dragging) return;
      this.dragging = false;
      const moved = this.flipProgress;
      if (moved < 0.06) {
        this._startFlip(this.flipDir, 0.06, false);
      } else if (moved >= 0.22) {
        this._startFlip(this.flipDir, moved, false);
      } else {
        this.flipProgress = 0;
        this.flipDir = 0;
      }
    };

    this.canvas.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);

    this.canvas.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) onDown(e);
    }, { passive: true });
    this.canvas.addEventListener('touchmove', (e) => {
      if (this.dragging && e.touches.length === 1) {
        e.preventDefault();
        onMove(e);
      }
    }, { passive: false });
    window.addEventListener('touchend', onUp);
  }

  _easeInOutQuint(t) {
    return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
  }

  _findActiveWordBox(page) {
    if (!this.activeWord || this.activeWord.pageNumber !== page.pageNumber) return null;
    const boxes = page.wordBoxes;
    if (!Array.isArray(boxes) || !boxes.length) return null;

    const ci = this.activeWord.charIndex;
    // Exact char range match
    let found = boxes.find((b) => ci >= b.startChar && ci < b.endChar);
    if (found) return found;

    // Nearest preceding word box (handles spaces/punctuation between words)
    let best = null;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].startChar <= ci) best = boxes[i];
      else break;
    }
    return best || boxes[0];
  }

  _drawWordHighlight(page, dx, dy, dw, dh) {
    const wb = this._findActiveWordBox(page);
    if (!wb) return;
    const ctx = this.ctx;
    const hx = dx + wb.x * dw;
    const hy = dy + wb.y * dh;
    const hw = Math.max(8, wb.w * dw);
    const hh = Math.max(8, wb.h * dh);

    ctx.save();
    // Soft glowing highlighter fill (no orange page border!)
    ctx.fillStyle = 'rgba(250, 204, 21, 0.36)';
    ctx.beginPath();
    ctx.roundRect(hx, hy, hw, hh, Math.min(6, hh * 0.28));
    ctx.fill();

    // Crisp bottom tracking bar for clear word-by-word reading
    ctx.fillStyle = 'rgba(245, 158, 11, 0.95)';
    ctx.beginPath();
    ctx.roundRect(hx, hy + hh - 2.5, hw, 2.5, 1.5);
    ctx.fill();
    ctx.restore();
  }

  _drawPageImage(page, x, y, w, h) {
    if (!page || !page.canvas) return;
    const ctx = this.ctx;
    ctx.fillStyle = '#fcfaf5';
    ctx.fillRect(x, y, w, h);

    const imgRatio = page.width / page.height;
    const boxRatio = w / h;
    let dw = w, dh = h, dx = x, dy = y;
    if (imgRatio > boxRatio) {
      dh = w / imgRatio;
      dy = y + (h - dh) / 2;
    } else {
      dw = h * imgRatio;
      dx = x + (w - dw) / 2;
    }
    ctx.drawImage(page.canvas, dx, dy, dw, dh);

    // Highlight exact spoken word on the PDF page
    this._drawWordHighlight(page, dx, dy, dw, dh);
  }

  _drawBookCoverAndShadows() {
    const ctx = this.ctx;
    const { x, y, totalW, pageH } = this.metrics;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 22;
    ctx.fillStyle = '#1b1815';
    ctx.beginPath();
    ctx.roundRect(x - 7, y - 6, totalW + 14, pageH + 12, 10);
    ctx.fill();
    ctx.restore();

    // Layered paper stack thickness on outer edges
    ctx.fillStyle = '#e5dfd3';
    ctx.fillRect(x - 4, y + 2, 4, pageH - 4);
    ctx.fillRect(x + totalW, y + 2, 4, pageH - 4);
    ctx.fillStyle = '#d3cbbd';
    ctx.fillRect(x - 2, y + 3, 1, pageH - 6);
    ctx.fillRect(x + totalW + 1, y + 3, 1, pageH - 6);
  }

  _drawSpineShadow() {
    if (!this.twoPageMode) return;
    const ctx = this.ctx;
    const { x, y, pageW, pageH } = this.metrics;
    const spineX = x + pageW;

    const grad = ctx.createLinearGradient(spineX - 30, y, spineX + 30, y);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.42, 'rgba(0,0,0,0.18)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.38)');
    grad.addColorStop(0.58, 'rgba(0,0,0,0.16)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.fillStyle = grad;
    ctx.fillRect(spineX - 30, y, 60, pageH);
  }

  _drawCornerHint() {
    if (!this.hoverCorner || this.dragging || this.animating) return;
    const ctx = this.ctx;
    const { x, y, totalW, pageH } = this.metrics;
    const size = 34;
    ctx.save();
    if (this.hoverCorner === 'right') {
      const cx = x + totalW;
      const cy = y + pageH;
      const g = ctx.createLinearGradient(cx - size, cy - size, cx, cy);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(1, 'rgba(220,210,195,0.85)');
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - size, cy);
      ctx.lineTo(cx, cy - size);
      ctx.closePath();
      ctx.fillStyle = 'rgba(24, 24, 27, 0.25)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx - size, cy);
      ctx.lineTo(cx, cy - size);
      ctx.lineTo(cx - size * 0.85, cy - size * 0.85);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
    } else if (this.hoverCorner === 'left') {
      const cx = x;
      const cy = y + pageH;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + size, cy);
      ctx.lineTo(cx, cy - size);
      ctx.closePath();
      ctx.fillStyle = 'rgba(24, 24, 27, 0.25)';
      ctx.fill();
    }
    ctx.restore();
  }

  _drawCurvedLeafStrips(leafPage, isFrontSide, dir, p) {
    if (!leafPage || !leafPage.canvas) return;
    const ctx = this.ctx;
    const { x, y, pageW, pageH } = this.metrics;
    const spineX = x + pageW;
    const srcCanvas = leafPage.canvas;
    const srcW = srcCanvas.width;
    const srcH = srcCanvas.height;

    const SLICES = 28;
    const sinP = Math.sin(p * Math.PI);

    // Compute curved 3D strip coordinates from spine (u=0) to outer edge (u=1)
    const pts = [];
    for (let i = 0; i <= SLICES; i++) {
      const u = i / SLICES; // 0 = spine, 1 = outer edge
      // Flexible paper lag: outer edge lags slightly behind spine rotation for natural S-curl
      const lag = 0.22 * sinP * Math.pow(u, 1.35);
      const localP = Math.max(0, Math.min(1, p * (1 + 0.14 * sinP) - lag));
      const theta = localP * Math.PI; // 0 (right) -> PI (left) for dir=1

      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Horizontal X along curved arc
      const px = dir === 1
        ? spineX + cosT * (u * pageW)
        : spineX - cosT * (u * pageW);

      // 3D perspective arch lift (outer edge rises & expands slightly toward camera)
      const lift = sinT * (10 + 26 * Math.pow(u, 1.15));
      const perspTop = y - lift * 0.55;
      const perspBot = y + pageH + lift * 0.42;

      pts.push({ u, px, top: perspTop, bot: perspBot, sinT, cosT });
    }

    // Draw a single unified drop shadow under the curved page silhouette (zero per-slice banding)
    ctx.save();
    ctx.shadowColor = `rgba(0, 0, 0, ${(0.34 * sinP).toFixed(3)})`;
    ctx.shadowBlur = 26 * sinP;
    ctx.shadowOffsetX = (dir === 1 ? -1 : 1) * 14 * sinP;
    ctx.shadowOffsetY = 10 * sinP;
    ctx.fillStyle = '#f8f5ee';
    ctx.beginPath();
    ctx.moveTo(pts[0].px, pts[0].top);
    for (let i = 1; i <= SLICES; i++) ctx.lineTo(pts[i].px, pts[i].top);
    for (let i = SLICES; i >= 0; i--) ctx.lineTo(pts[i].px, pts[i].bot);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Draw each vertical slice smoothly with no per-slice shadow
    for (let i = 0; i < SLICES; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const leftX = Math.min(a.px, b.px);
      const sliceW = Math.max(1.4, Math.abs(b.px - a.px) + 1.15);
      const topY = (a.top + b.top) * 0.5;
      const sliceH = Math.max(10, ((a.bot + b.bot) * 0.5) - topY);

      // Determine source slice X on the page canvas
      // When showing the front (right page turning left): u=0 is left edge (spine) -> u=1 is right edge
      // When showing the back (new left page landing): u=0 is right edge (spine) -> u=1 is left edge
      const uMid = (a.u + b.u) * 0.5;
      let srcUStart;
      if (dir === 1) {
        srcUStart = isFrontSide ? a.u : (1 - b.u);
      } else {
        srcUStart = isFrontSide ? (1 - b.u) : a.u;
      }
      const sx = Math.max(0, Math.min(srcW - 1, srcUStart * srcW));
      const sw = Math.max(1, srcW / SLICES);

      ctx.drawImage(srcCanvas, sx, 0, sw, srcH, leftX, topY, sliceW, sliceH);

      // Dynamic cylindrical lighting per strip
      const midSin = (a.sinT + b.sinT) * 0.5;
      // Spine crease shadow
      const spineDark = Math.max(0, (0.22 - uMid) / 0.22) * 0.28;
      // Specular paper highlight along the curved crest
      const crestHighlight = Math.pow(midSin, 1.6) * Math.sin(uMid * Math.PI) * 0.24;
      // Gentle shading near outer curve
      const edgeShade = midSin * (isFrontSide ? 0.14 : 0.18) * (1 - Math.sin(uMid * Math.PI));

      if (spineDark + edgeShade > 0.01) {
        ctx.fillStyle = `rgba(12, 10, 8, ${(spineDark + edgeShade).toFixed(3)})`;
        ctx.fillRect(leftX, topY, sliceW, sliceH);
      }
      if (crestHighlight > 0.01) {
        ctx.fillStyle = `rgba(255, 252, 245, ${crestHighlight.toFixed(3)})`;
        ctx.fillRect(leftX, topY, sliceW, sliceH);
      }
    }

    // Crisp outer paper edge highlight
    const tip = pts[SLICES];
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tip.px, tip.top);
    ctx.lineTo(tip.px, tip.bot);
    ctx.stroke();
    ctx.restore();
  }

  _drawTurningLeaf() {
    const ctx = this.ctx;
    const { x, y, pageW, pageH } = this.metrics;
    const p = this.flipProgress;
    const step = this.getStep();

    if (!this.twoPageMode) {
      // Single-page smooth curl sweep
      const current = this.pages[this.currentIndex];
      const targetIdx = this.flipDir === 1 ? this.currentIndex + 1 : this.currentIndex - 1;
      const target = this.pages[targetIdx];

      if (this.flipDir === 1) {
        this._drawPageImage(target, x, y, pageW, pageH);
        const foldX = x + pageW * (1 - p);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, Math.max(0, foldX - x), pageH);
        ctx.clip();
        this._drawPageImage(current, x, y, pageW, pageH);
        ctx.restore();

        const curlW = Math.sin(p * Math.PI) * 42;
        if (curlW > 1) {
          const g = ctx.createLinearGradient(foldX - curlW, y, foldX + curlW * 0.5, y);
          g.addColorStop(0, 'rgba(0,0,0,0.06)');
          g.addColorStop(0.55, 'rgba(255,255,255,0.88)');
          g.addColorStop(0.75, 'rgba(0,0,0,0.22)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(foldX - curlW, y, curlW * 1.5, pageH);
        }
      } else {
        this._drawPageImage(current, x, y, pageW, pageH);
        const foldX = x + pageW * p;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, Math.max(0, foldX - x), pageH);
        ctx.clip();
        this._drawPageImage(target, x, y, pageW, pageH);
        ctx.restore();
      }
      return;
    }

    // Two-page realistic 3D curved page-turn physics
    const spineX = x + pageW;
    const sinA = Math.sin(p * Math.PI);

    const oldL = this.pages[this.currentIndex];
    const oldR = this.pages[this.currentIndex + 1];
    const newL = this.pages[this.currentIndex + this.flipDir * step];
    const newR = this.pages[this.currentIndex + this.flipDir * step + 1];

    // 1. Draw static underlying spread
    if (this.flipDir === 1) {
      this._drawPageImage(oldL, x, y, pageW, pageH);
      this._drawPageImage(newR || newL, spineX, y, pageW, pageH);
    } else {
      this._drawPageImage(newL, x, y, pageW, pageH);
      this._drawPageImage(oldR, spineX, y, pageW, pageH);
    }

    this._drawSpineShadow();

    // 2. Cast dynamic soft drop shadow onto the underlying pages
    const shadowAlpha = sinA * 0.36;
    if (shadowAlpha > 0.01) {
      ctx.save();
      const spreadW = pageW * (0.25 + 0.75 * sinA);
      if (p < 0.5) {
        const sGrad = this.flipDir === 1
          ? ctx.createLinearGradient(spineX, y, spineX + spreadW, y)
          : ctx.createLinearGradient(spineX, y, spineX - spreadW, y);
        sGrad.addColorStop(0, `rgba(0,0,0,${shadowAlpha})`);
        sGrad.addColorStop(0.65, `rgba(0,0,0,${shadowAlpha * 0.35})`);
        sGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sGrad;
        ctx.fillRect(this.flipDir === 1 ? spineX : x, y, pageW, pageH);
      } else {
        const sGrad = this.flipDir === 1
          ? ctx.createLinearGradient(spineX, y, spineX - spreadW, y)
          : ctx.createLinearGradient(spineX, y, spineX + spreadW, y);
        sGrad.addColorStop(0, `rgba(0,0,0,${shadowAlpha})`);
        sGrad.addColorStop(0.65, `rgba(0,0,0,${shadowAlpha * 0.35})`);
        sGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sGrad;
        ctx.fillRect(this.flipDir === 1 ? x : spineX, y, pageW, pageH);
      }
      ctx.restore();
    }

    // 3. Draw 28-strip 3D curved leaf
    const isFirstHalf = p < 0.5;
    let leafPage;
    if (this.flipDir === 1) {
      leafPage = isFirstHalf ? oldR : newL;
    } else {
      leafPage = isFirstHalf ? oldL : newR;
    }

    this._drawCurvedLeafStrips(leafPage, isFirstHalf, this.flipDir, p);
  }

  _loop(now) {
    if (this.animating) {
      const elapsed = now - this._animStart;
      const t = Math.min(1, elapsed / this._animDuration);
      const eased = this._easeInOutQuint(t);
      this.flipProgress = this._animFrom + (1 - this._animFrom) * eased;

      if (t >= 1) {
        this.animating = false;
        this.currentIndex = Math.max(
          0,
          Math.min(this.pages.length - 1, this.currentIndex + this.flipDir * this.getStep())
        );
        this.flipProgress = 0;
        this.flipDir = 0;
        this.resize();
        if (this.callbacks.onPageChange) {
          this.callbacks.onPageChange(this.currentIndex, this._fromAuto);
        }
      }
    }

    this.ctx.clearRect(0, 0, this.viewW || this.canvas.width, this.viewH || this.canvas.height);

    if (this.pages.length) {
      this._drawBookCoverAndShadows();
      if (this.animating || this.dragging) {
        this._drawTurningLeaf();
      } else {
        const { x, y, pageW, pageH } = this.metrics;
        const visible = this.getVisibleIndices();
        visible.forEach((idx, pos) => {
          this._drawPageImage(this.pages[idx], x + pos * pageW, y, pageW, pageH);
        });
        this._drawSpineShadow();
        this._drawCornerHint();
      }
    }

    this._rafId = requestAnimationFrame(this._loop);
  }
}
