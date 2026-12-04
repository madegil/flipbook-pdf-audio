// Interactive 60FPS HTML5 Canvas Flipbook Engine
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
    this._animDuration = Math.max(220, (1 - initialProgress) * 520);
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
    const padY = w < 640 ? 12 : 42;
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
        // Treat as a tap/click to flip cleanly
        this._startFlip(this.flipDir, 0.06, false);
      } else if (moved >= 0.22) {
        this._startFlip(this.flipDir, moved, false);
      } else {
        // Snap back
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

  _easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  _drawPageImage(page, x, y, w, h) {
    if (!page || !page.canvas) return;
    const ctx = this.ctx;
    ctx.fillStyle = '#fcfaf5';
    ctx.fillRect(x, y, w, h);

    // Fit preserving exact PDF page ratio without distortion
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

    // Active speaking glow border
    if (this.speakingPageNumber === page.pageNumber) {
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3.5;
      ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
      ctx.restore();
    }
  }

  _drawBookCoverAndShadows() {
    const ctx = this.ctx;
    const { x, y, totalW, pageH } = this.metrics;

    // Soft studio drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 22;
    ctx.fillStyle = '#1b1815';
    ctx.beginPath();
    ctx.roundRect(x - 7, y - 6, totalW + 14, pageH + 12, 10);
    ctx.fill();
    ctx.restore();

    // Layered paper thickness on outer edges
    ctx.fillStyle = '#e5dfd3';
    ctx.fillRect(x - 3, y + 2, 3, pageH - 4);
    ctx.fillRect(x + totalW, y + 2, 3, pageH - 4);
  }

  _drawSpineShadow() {
    if (!this.twoPageMode) return;
    const ctx = this.ctx;
    const { x, y, pageW, pageH } = this.metrics;
    const spineX = x + pageW;

    const grad = ctx.createLinearGradient(spineX - 28, y, spineX + 28, y);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.45, 'rgba(0,0,0,0.22)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.34)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.18)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.fillStyle = grad;
    ctx.fillRect(spineX - 28, y, 56, pageH);
  }

  _drawCornerHint() {
    if (!this.hoverCorner || this.dragging || this.animating) return;
    const ctx = this.ctx;
    const { x, y, totalW, pageH } = this.metrics;
    const size = 28;
    ctx.save();
    if (this.hoverCorner === 'right') {
      const cx = x + totalW;
      const cy = y + pageH;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - size, cy);
      ctx.lineTo(cx, cy - size);
      ctx.closePath();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
      ctx.fill();
    } else if (this.hoverCorner === 'left') {
      const cx = x;
      const cy = y + pageH;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + size, cy);
      ctx.lineTo(cx, cy - size);
      ctx.closePath();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
      ctx.fill();
    }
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

        // Curled paper highlight strip
        const curlW = Math.sin(p * Math.PI) * 38;
        if (curlW > 1) {
          const g = ctx.createLinearGradient(foldX - curlW, y, foldX + curlW * 0.5, y);
          g.addColorStop(0, 'rgba(0,0,0,0.06)');
          g.addColorStop(0.55, 'rgba(255,255,255,0.85)');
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

    // Two-page realistic book-spine 3D projection on Canvas
    const spineX = x + pageW;
    const angle = p * Math.PI; // 0 -> PI
    const cosA = Math.cos(angle); // 1 -> -1
    const sinA = Math.sin(angle); // 0 -> 1 -> 0

    const oldL = this.pages[this.currentIndex];
    const oldR = this.pages[this.currentIndex + 1];
    const newL = this.pages[this.currentIndex + this.flipDir * step];
    const newR = this.pages[this.currentIndex + this.flipDir * step + 1];

    // Static underlying spread
    if (this.flipDir === 1) {
      this._drawPageImage(oldL, x, y, pageW, pageH);
      this._drawPageImage(newR || newL, spineX, y, pageW, pageH);
    } else {
      this._drawPageImage(newL, x, y, pageW, pageH);
      this._drawPageImage(oldR, spineX, y, pageW, pageH);
    }

    this._drawSpineShadow();

    // Cast dynamic shadow onto underlying page
    const shadowAlpha = sinA * 0.34;
    if (shadowAlpha > 0.01) {
      ctx.save();
      const sGrad = this.flipDir === 1
        ? ctx.createLinearGradient(spineX, y, spineX + pageW * (0.4 + 0.6 * (1 - p)), y)
        : ctx.createLinearGradient(spineX, y, spineX - pageW * (0.4 + 0.6 * (1 - p)), y);
      sGrad.addColorStop(0, `rgba(0,0,0,${shadowAlpha})`);
      sGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sGrad;
      ctx.fillRect(this.flipDir === 1 ? spineX : x, y, pageW, pageH);
      ctx.restore();
    }

    // Project turning leaf width & slight vertical lift for paper arch
    const projW = Math.max(2, Math.abs(cosA) * pageW);
    const liftY = -sinA * 8;
    const isFirstHalf = p < 0.5;

    ctx.save();
    let leafX, leafPage;
    if (this.flipDir === 1) {
      if (isFirstHalf) {
        leafX = spineX;
        leafPage = oldR;
      } else {
        leafX = spineX - projW;
        leafPage = newL;
      }
    } else {
      if (isFirstHalf) {
        leafX = spineX - projW;
        leafPage = oldL;
      } else {
        leafX = spineX;
        leafPage = newR;
      }
    }

    if (leafPage) {
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 22 * sinA;
      ctx.shadowOffsetX = (this.flipDir === 1 ? -1 : 1) * 10 * sinA;
      this._drawPageImage(leafPage, leafX, y + liftY, projW, pageH);

      // Specular paper sheen along the curve
      const sheen = ctx.createLinearGradient(leafX, y, leafX + projW, y);
      sheen.addColorStop(0, `rgba(0,0,0,${0.18 * sinA})`);
      sheen.addColorStop(0.5, `rgba(255,255,255,${0.24 * sinA})`);
      sheen.addColorStop(1, `rgba(0,0,0,${0.14 * sinA})`);
      ctx.fillStyle = sheen;
      ctx.fillRect(leafX, y + liftY, projW, pageH);
    }
    ctx.restore();
  }

  _loop(now) {
    if (this.animating) {
      const elapsed = now - this._animStart;
      const t = Math.min(1, elapsed / this._animDuration);
      const eased = this._easeInOutCubic(t);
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

    // Clear and render frame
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
