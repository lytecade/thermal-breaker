/**
 * Thermal Breaker - A Cyberpunk Brick Breaker Game
 * Built with vanilla HTML5 Canvas, no external libraries.
 * Arne16 colorscheme used throughout.
 */

(function () {
    'use strict';

    // ============================================================
    // ARNE16 COLORSCHEME
    // ============================================================
    const C = {
        BLACK:       '#000000',
        GRAY:        '#9D9D9D',
        WHITE:       '#FFFFFF',
        DARK_RED:    '#BE2633',
        PINK:        '#E06F8B',
        BROWN:       '#493C2B',
        DARK_ORANGE: '#A46422',
        ORANGE:      '#EB8931',
        YELLOW:      '#F7E26B',
        DARK_CYAN:   '#2F484E',
        DARK_GREEN:  '#44891A',
        LIGHT_GREEN: '#A3CE27',
        DARK_BLUE:   '#1B2632',
        BLUE:        '#005784',
        LIGHT_BLUE:  '#31A2F2',
        LIGHT_CYAN:  '#B2DCE6',
    };

    // Brick color rows palette
    const BRICK_COLORS = [
        C.LIGHT_CYAN, C.LIGHT_BLUE, C.BLUE, C.DARK_BLUE,
        C.LIGHT_GREEN, C.DARK_GREEN, C.DARK_CYAN, C.YELLOW,
        C.ORANGE, C.DARK_ORANGE, C.BROWN, C.PINK, C.DARK_RED, C.GRAY,
    ];

    // ============================================================
    // GAMEPLAY RULE CONSTANTS
    // ============================================================
    const TOTAL_LIVES = 5;
    const SCORE_PER_BRICK = 10;
    const SCORE_PER_WAVE = 100;

    const POWERUP_CHANCE = 0.05;  // 5% chance per block break
    const POWERUP_DURATION = 30;  // seconds

    // ============================================================
    // CANVAS & LAYOUT STATE
    // ============================================================
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');

    let dpr = 1;                  // device pixel ratio (capped at 2.0)
    let scanlinePattern = null;
    let layout = null;
    let brickMetrics = null;

    // ============================================================
    // GAME STATE (declared before initial resizeCanvas call)
    // ============================================================
    const STATE = { TITLE: 0, PLAYING: 1, GAME_OVER: 2 };
    let gameState = STATE.TITLE;

    let score = 0;
    let lives = TOTAL_LIVES;
    let wave = 1;
    let highScore = parseInt(localStorage.getItem('thermalBreakerHighScore'), 10) || 0;

    // Paddle
    let paddle = { x: 0 };

    // Ball
    let ball = { x: 0, y: 0, vx: 0, vy: 0, launched: false, speed: 5, baseSpeed: 5 };

    // Bricks
    let bricks = [];
    let brickGrid = { rows: 5, cols: 8 };
    let bricksAlive = 0;

    // Particles (for cyberpunk explosion effects)
    let particles = [];

    // Scanline offset & title glitch timer
    let scanlineOffset = 0;
    let glitchTimer = 0;

    // Powerup state
    let powerupActive = false;
    let powerupTimer = 0;          // remaining time in seconds
    let powerupMessage = '';       // UI message to display
    let powerupMessageTimer = 0;   // how long to show the message (frames)

    // Input state
    const keys = {};
    let mouseX = 0;
    let mouseActive = false;
    let touchActive = false;
    let touchX = 0;

    // ============================================================
    // CACHED RESOURCES — pre-rendered HiDPI off-screen canvases
    // ============================================================
    let gridCanvas = null;
    let vignetteCanvas = null;
    let brickTopHLCanvas = null;
    let brickTopHLSize = { w: 1, h: 1 };
    let brickLeftHLCanvas = null;
    let brickLeftHLSize = { w: 1, h: 1 };
    let paddleBodyCanvas = null;
    let paddleHLCanvas = null;
    let paddleSideLightCanvas = null;
    let paddleSideLightSize = { w: 4, h: 8 };
    let ballCanvasNormal = null;
    let ballCanvasPowerup = null;
    let ballHLCanvas = null;
    let ballDotCanvas = null;
    let ballGlowNormalCanvas = null;
    let ballGlowPowerupCanvas = null;

    // ============================================================
    // HELPERS
    // ============================================================
    function clamp(v, min, max) {
        return Math.max(min, Math.min(max, v));
    }

    function fitFontSize(text, preferredSize, maxWidth, minSize, bold) {
        let size = Math.round(preferredSize);
        const weight = bold ? 'bold ' : '';
        ctx.font = weight + size + 'px monospace';
        const measured = ctx.measureText(text).width;
        if (measured > maxWidth && measured > 0) {
            size = Math.max(minSize, Math.floor(size * (maxWidth / measured)));
        }
        return size;
    }

    // Draw rounded rectangle path on any canvas context
    function roundRectPathOn(targetCtx, x, y, w, h, r) {
        r = Math.max(0, Math.min(r, w / 2, h / 2));
        targetCtx.beginPath();
        targetCtx.moveTo(x + r, y);
        targetCtx.lineTo(x + w - r, y);
        targetCtx.quadraticCurveTo(x + w, y, x + w, y + r);
        targetCtx.lineTo(x + w, y + h - r);
        targetCtx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        targetCtx.lineTo(x + r, y + h);
        targetCtx.quadraticCurveTo(x, y + h, x, y + h - r);
        targetCtx.lineTo(x, y + r);
        targetCtx.quadraticCurveTo(x, y, x + r, y);
        targetCtx.closePath();
    }

    function roundRectPath(x, y, w, h, r) {
        roundRectPathOn(ctx, x, y, w, h, r);
    }

    function createHiDPICanvas(logicalW, logicalH) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(logicalW * dpr));
        c.height = Math.max(1, Math.ceil(logicalH * dpr));
        const subCtx = c.getContext('2d');
        subCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { canvas: c, ctx: subCtx };
    }

    // ============================================================
    // RESPONSIVE LAYOUT ENGINE
    // ============================================================
    function computeLayout(vw, vh) {
        const w = Math.max(240, Math.round(vw));
        const h = Math.max(240, Math.round(vh));
        const minDim = Math.min(w, h);
        const aspect = w / h;
        const isPortrait = h > w;
        const isCompactHeight = h < 480;
        const isCompactWidth = w < 480;

        // Background grid cell size
        const gridSize = clamp(Math.round(minDim * 0.0625), 28, 56);

        // HUD sizing & positioning
        const hudPadX = clamp(Math.round(w * 0.025), 10, 28);
        const hudFontMain = clamp(Math.round(Math.min(minDim * 0.036, (w - 2 * hudPadX) / 22)), 13, 24);
        const hudFontSub = clamp(Math.round(hudFontMain * 0.72), 11, 17);
        const hudFontBanner = clamp(Math.round(Math.min(minDim * 0.034, (w - 2 * hudPadX) / 18)), 14, 28);
        const hudTopY = clamp(Math.round(h * 0.018), 8, 18);
        const hudSubY = hudTopY + Math.round(hudFontMain * 1.25);
        const hudHeight = hudSubY + hudFontSub + clamp(Math.round(h * 0.015), 6, 16);

        // Paddle sizing & positioning
        const paddleWidthFrac = clamp(0.165 - (aspect - 1) * 0.055, 0.125, 0.22);
        const paddleW = Math.round(clamp(w * paddleWidthFrac, 76, Math.min(260, w * 0.30)));
        const paddleH = clamp(Math.round(minDim * 0.024), 11, 20);
        const bottomOffset = clamp(Math.round(h * (isPortrait ? 0.095 : 0.075)), 24, 84);
        const paddleY = h - bottomOffset - paddleH;
        const paddleSpeed = clamp(w * 0.012, 5, 22);

        // Ball sizing & physics speeds
        const ballR = clamp(Math.round(minDim * 0.012), 6, 12);
        const ballPad = 2;
        const glowPad = Math.ceil(ballR * 1.6) + 4;
        const travelRef = h * 0.65 + Math.sqrt(w * h) * 0.35;
        const ballSpeedInit = travelRef * 0.0078;
        const ballMaxSpeed = ballSpeedInit * 2.0;

        // Brick field zone & grid density
        const brickMarginX = clamp(Math.round(w * 0.035), 10, 48);
        const brickTop = hudHeight;
        const playZoneH = Math.max(100, paddleY - brickTop);
        const brickZoneMaxH = Math.round(playZoneH * (isPortrait ? 0.44 : isCompactHeight ? 0.44 : 0.46));

        let defaultBrickCols;
        if (w < 460) defaultBrickCols = 6;
        else if (w < 720) defaultBrickCols = 8;
        else if (w < 1100) defaultBrickCols = 10;
        else if (w < 1650) defaultBrickCols = 12;
        else if (w < 2100) defaultBrickCols = 14;
        else defaultBrickCols = 16;

        const baseBrickRows = isCompactHeight ? 4 : isPortrait ? 6 : 5;
        const maxBrickRows = clamp(Math.floor(brickZoneMaxH / 22), baseBrickRows, isCompactHeight ? 6 : 10);

        const particleScale = ballR / 7;

        return {
            w,
            h,
            minDim,
            aspect,
            isPortrait,
            isCompactHeight,
            isCompactWidth,
            gridSize,
            hudPadX,
            hudFontMain,
            hudFontSub,
            hudFontBanner,
            hudTopY,
            hudSubY,
            hudHeight,
            paddleW,
            paddleH,
            bottomOffset,
            paddleY,
            paddleSpeed,
            ballR,
            ballPad,
            glowPad,
            ballSpeedInit,
            ballMaxSpeed,
            brickMarginX,
            brickTop,
            playZoneH,
            brickZoneMaxH,
            defaultBrickCols,
            baseBrickRows,
            maxBrickRows,
            particleScale,
        };
    }

    function computeBrickMetrics(curLayout, gridRows, gridCols) {
        const availW = curLayout.w - curLayout.brickMarginX * 2;
        const padX = clamp(Math.round((availW / Math.max(gridCols, 1)) * 0.085), 3, 10);
        const brickW = (availW - padX * (gridCols - 1)) / gridCols;
        const padY = clamp(Math.round(padX * 0.9), 3, 10);
        const idealBrickH = clamp(Math.round(Math.min(brickW * 0.36, curLayout.h * 0.045)), 12, 34);
        const maxAllowedH = (curLayout.brickZoneMaxH - padY * (gridRows - 1)) / Math.max(gridRows, 1);
        const brickH = Math.max(10, Math.min(idealBrickH, maxAllowedH));
        const totalW = gridCols * brickW + (gridCols - 1) * padX;
        const totalH = gridRows * brickH + (gridRows - 1) * padY;
        const startX = (curLayout.w - totalW) / 2;
        const startY = curLayout.brickTop;

        return {
            brickW,
            brickH,
            padX,
            padY,
            startX,
            startY,
            totalW,
            totalH,
        };
    }

    // ============================================================
    // RESOURCE INITIALIZATION
    // ============================================================
    function initBrickHighlightResources(bw, bh) {
        const topH = Math.max(1, Math.ceil(bh * 0.5));
        brickTopHLSize = { w: bw, h: topH };
        const topRes = createHiDPICanvas(bw, topH);
        brickTopHLCanvas = topRes.canvas;
        const bctx1 = topRes.ctx;
        const topHL = bctx1.createLinearGradient(0, 0, 0, bh * 0.5);
        topHL.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
        topHL.addColorStop(1, 'rgba(255, 255, 255, 0)');
        bctx1.fillStyle = topHL;
        const r1 = Math.min(3, bw / 2, (bh * 0.5) / 2);
        bctx1.beginPath();
        bctx1.moveTo(r1, 0);
        bctx1.lineTo(bw - r1, 0);
        bctx1.quadraticCurveTo(bw, 0, bw, r1);
        bctx1.lineTo(bw, bh * 0.5);
        bctx1.lineTo(0, bh * 0.5);
        bctx1.lineTo(0, r1);
        bctx1.quadraticCurveTo(0, 0, r1, 0);
        bctx1.closePath();
        bctx1.fill();

        const leftW = Math.max(1, Math.ceil(bw * 0.3));
        brickLeftHLSize = { w: leftW, h: bh };
        const leftRes = createHiDPICanvas(leftW, bh);
        brickLeftHLCanvas = leftRes.canvas;
        const bctx2 = leftRes.ctx;
        const leftHL = bctx2.createLinearGradient(0, 0, bw * 0.3, 0);
        leftHL.addColorStop(0, 'rgba(255, 255, 255, 0.15)');
        leftHL.addColorStop(1, 'rgba(255, 255, 255, 0)');
        bctx2.fillStyle = leftHL;
        bctx2.fillRect(0, 0, bw * 0.3, bh);
    }

    function initViewportResources() {
        const w = layout.w;
        const h = layout.h;
        const pw = layout.paddleW;
        const ph = layout.paddleH;
        const br = layout.ballR;
        const bpad = layout.ballPad;
        const gpad = layout.glowPad;

        // --- Off-screen grid canvas ---
        const gridRes = createHiDPICanvas(w, h);
        gridCanvas = gridRes.canvas;
        const gctx = gridRes.ctx;
        gctx.strokeStyle = C.DARK_BLUE;
        gctx.lineWidth = 0.5;
        gctx.globalAlpha = 0.12;
        const gridSize = layout.gridSize;
        for (let x = 0; x <= w; x += gridSize) {
            gctx.beginPath();
            gctx.moveTo(x, 0);
            gctx.lineTo(x, h);
            gctx.stroke();
        }
        for (let y = 0; y <= h; y += gridSize) {
            gctx.beginPath();
            gctx.moveTo(0, y);
            gctx.lineTo(w, y);
            gctx.stroke();
        }

        // --- Elliptical vignette canvas (scales seamlessly to any aspect ratio) ---
        const vigRes = createHiDPICanvas(w, h);
        vignetteCanvas = vigRes.canvas;
        const vctx = vigRes.ctx;
        vctx.save();
        vctx.translate(w / 2, h / 2);
        vctx.scale(w / 2, h / 2);
        const vignette = vctx.createRadialGradient(0, 0, 0.45, 0, 0, 1.38);
        vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vignette.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
        vctx.fillStyle = vignette;
        vctx.fillRect(-1, -1, 2, 2);
        vctx.restore();

        // --- Paddle body gradient canvas ---
        const pbRes = createHiDPICanvas(pw, ph);
        paddleBodyCanvas = pbRes.canvas;
        const pctx1 = pbRes.ctx;
        const pGrad = pctx1.createLinearGradient(0, 0, 0, ph);
        pGrad.addColorStop(0, C.LIGHT_CYAN);
        pGrad.addColorStop(0.4, C.LIGHT_BLUE);
        pGrad.addColorStop(1, C.BLUE);
        const cornerR = ph / 2;
        pctx1.fillStyle = pGrad;
        roundRectPathOn(pctx1, 0, 0, pw, ph, cornerR);
        pctx1.fill();

        // --- Paddle highlight canvas ---
        const phlRes = createHiDPICanvas(pw, ph);
        paddleHLCanvas = phlRes.canvas;
        const pctx2 = phlRes.ctx;
        const hlGrad = pctx2.createLinearGradient(0, 0, 0, ph * 0.6);
        hlGrad.addColorStop(0, 'rgba(255, 255, 255, 0.7)');
        hlGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        const hlW = Math.max(2, pw - 8);
        const hlH = ph * 0.5;
        const cornerR2 = Math.min(Math.max(1, cornerR - 1), hlW / 2, hlH / 2);
        pctx2.fillStyle = hlGrad;
        pctx2.beginPath();
        pctx2.moveTo(4 + cornerR2, 1);
        pctx2.lineTo(4 + hlW - cornerR2, 1);
        pctx2.quadraticCurveTo(4 + hlW, 1, 4 + hlW, 1 + cornerR2);
        pctx2.lineTo(4 + hlW, 1 + hlH);
        pctx2.lineTo(4, 1 + hlH);
        pctx2.lineTo(4, 1 + cornerR2);
        pctx2.quadraticCurveTo(4, 1, 4 + cornerR2, 1);
        pctx2.closePath();
        pctx2.fill();

        // --- Paddle side light canvas (single, drawn at both sides) ---
        const slW = clamp(Math.round(ph * 0.28), 3, 6);
        const slH = Math.max(4, ph - 6);
        paddleSideLightSize = { w: slW, h: slH };
        const pslRes = createHiDPICanvas(slW, slH);
        paddleSideLightCanvas = pslRes.canvas;
        const pctx3 = pslRes.ctx;
        pctx3.fillStyle = C.WHITE;
        roundRectPathOn(pctx3, 0, 0, slW, slH, Math.min(2, slW / 2, slH / 2));
        pctx3.fill();

        // --- Ball canvases ---
        const ballSize = (br + bpad) * 2;
        const bc = br + bpad;

        const bnRes = createHiDPICanvas(ballSize, ballSize);
        ballCanvasNormal = bnRes.canvas;
        const nctx = bnRes.ctx;
        const nGrad = nctx.createRadialGradient(
            bc - br * 0.3, bc - br * 0.3, br * 0.1,
            bc, bc, br
        );
        nGrad.addColorStop(0, C.WHITE);
        nGrad.addColorStop(1, C.LIGHT_BLUE);
        nctx.fillStyle = nGrad;
        nctx.beginPath();
        nctx.arc(bc, bc, br, 0, Math.PI * 2);
        nctx.fill();

        const bpwRes = createHiDPICanvas(ballSize, ballSize);
        ballCanvasPowerup = bpwRes.canvas;
        const pwctx = bpwRes.ctx;
        const pwGrad = pwctx.createRadialGradient(
            bc - br * 0.3, bc - br * 0.3, br * 0.1,
            bc, bc, br
        );
        pwGrad.addColorStop(0, '#39FF14');
        pwGrad.addColorStop(1, '#1a8a0a');
        pwctx.fillStyle = pwGrad;
        pwctx.beginPath();
        pwctx.arc(bc, bc, br, 0, Math.PI * 2);
        pwctx.fill();

        const bhlRes = createHiDPICanvas(ballSize, ballSize);
        ballHLCanvas = bhlRes.canvas;
        const hlctx = bhlRes.ctx;
        const hlG = hlctx.createRadialGradient(
            bc - br * 0.3, bc - br * 0.3, 0,
            bc - br * 0.3, bc - br * 0.3, br * 0.55
        );
        hlG.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
        hlG.addColorStop(1, 'rgba(255, 255, 255, 0)');
        hlctx.fillStyle = hlG;
        hlctx.beginPath();
        hlctx.arc(bc, bc, br, 0, Math.PI * 2);
        hlctx.fill();

        const bdotRes = createHiDPICanvas(ballSize, ballSize);
        ballDotCanvas = bdotRes.canvas;
        const dotctx = bdotRes.ctx;
        dotctx.fillStyle = C.WHITE;
        dotctx.globalAlpha = 0.8;
        dotctx.beginPath();
        dotctx.arc(bc - br * 0.25, bc - br * 0.25, Math.max(1, br * 0.2), 0, Math.PI * 2);
        dotctx.fill();

        // --- Ball glow sprites (normal & powerup) ---
        const glowSize = (br + gpad) * 2;
        const gc = br + gpad;
        const glowBaseR = br + Math.max(2, br * 0.45);
        const glowStep = Math.max(1.5, br * 0.25);

        const bgnRes = createHiDPICanvas(glowSize, glowSize);
        ballGlowNormalCanvas = bgnRes.canvas;
        const gnctx = bgnRes.ctx;
        for (let i = 3; i >= 1; i--) {
            gnctx.globalAlpha = 0.12 / i;
            gnctx.fillStyle = C.LIGHT_CYAN;
            gnctx.beginPath();
            gnctx.arc(gc, gc, glowBaseR + i * glowStep, 0, Math.PI * 2);
            gnctx.fill();
        }
        gnctx.globalAlpha = 0.15;
        gnctx.fillStyle = C.LIGHT_CYAN;
        gnctx.beginPath();
        gnctx.arc(gc, gc, glowBaseR, 0, Math.PI * 2);
        gnctx.fill();

        const bgpRes = createHiDPICanvas(glowSize, glowSize);
        ballGlowPowerupCanvas = bgpRes.canvas;
        const gpctx = bgpRes.ctx;
        for (let i = 4; i >= 1; i--) {
            gpctx.globalAlpha = 0.12 / i;
            gpctx.fillStyle = '#39FF14';
            gpctx.beginPath();
            gpctx.arc(gc, gc, glowBaseR + i * glowStep, 0, Math.PI * 2);
            gpctx.fill();
        }
        gpctx.globalAlpha = 0.2;
        gpctx.fillStyle = '#39FF14';
        gpctx.beginPath();
        gpctx.arc(gc, gc, glowBaseR, 0, Math.PI * 2);
        gpctx.fill();
    }

    function layoutBricks() {
        brickMetrics = computeBrickMetrics(layout, brickGrid.rows, brickGrid.cols);
        initBrickHighlightResources(brickMetrics.brickW, brickMetrics.brickH);

        for (let i = 0; i < bricks.length; i++) {
            const b = bricks[i];
            b.x = brickMetrics.startX + b.col * (brickMetrics.brickW + brickMetrics.padX);
            b.y = brickMetrics.startY + b.row * (brickMetrics.brickH + brickMetrics.padY);
            b.w = brickMetrics.brickW;
            b.h = brickMetrics.brickH;
        }
    }

    function resizeCanvas() {
        const vv = window.visualViewport;
        const vw = Math.round((vv && vv.width) || window.innerWidth);
        const vh = Math.round((vv && vv.height) || window.innerHeight);
        if (vw <= 0 || vh <= 0) return;

        // Cap DPR at 2.0 to preserve sharp rendering without GPU bottlenecks
        dpr = Math.min(window.devicePixelRatio || 1, 2.0);

        const prevLayout = layout;
        layout = computeLayout(vw, vh);

        // Set canvas internal resolution to HD (viewport size × capped DPR)
        canvas.width = Math.round(vw * dpr);
        canvas.height = Math.round(vh * dpr);

        // Set CSS display size to fill viewport
        canvas.style.width = vw + 'px';
        canvas.style.height = vh + 'px';

        // Scale context so all drawing uses CSS-pixel logical coordinates
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Rebuild viewport-sized cached textures & reset scanline pattern
        initViewportResources();
        scanlinePattern = null;

        if (!prevLayout) {
            paddle.x = layout.w / 2 - layout.paddleW / 2;
            mouseX = layout.w / 2;
            touchX = layout.w / 2;
            brickGrid = { rows: layout.baseBrickRows, cols: layout.defaultBrickCols };
            brickMetrics = computeBrickMetrics(layout, brickGrid.rows, brickGrid.cols);
            initBrickHighlightResources(brickMetrics.brickW, brickMetrics.brickH);
            return;
        }

        // Remap paddle proportionally by center ratio
        const paddleRatio = (paddle.x + prevLayout.paddleW / 2) / prevLayout.w;
        paddle.x = clamp(paddleRatio * layout.w - layout.paddleW / 2, 0, layout.w - layout.paddleW);
        mouseX = clamp((mouseX / prevLayout.w) * layout.w, 0, layout.w);
        touchX = clamp((touchX / prevLayout.w) * layout.w, 0, layout.w);

        // Re-layout existing bricks in the new viewport
        layoutBricks();

        // Remap ball position & speed
        ball.baseSpeed = Math.min(
            layout.ballSpeedInit * (1 + (wave - 1) * 0.1),
            layout.ballMaxSpeed
        );
        ball.speed = ball.baseSpeed;

        if (!ball.launched) {
            ball.x = paddle.x + layout.paddleW / 2;
            ball.y = layout.paddleY - layout.ballR - 1;
        } else {
            const wasAbovePaddle = ball.y < prevLayout.paddleY;
            ball.x = clamp((ball.x / prevLayout.w) * layout.w, layout.ballR, layout.w - layout.ballR);
            ball.y = (ball.y / prevLayout.h) * layout.h;
            ball.y = wasAbovePaddle
                ? clamp(ball.y, layout.ballR, layout.paddleY - layout.ballR - 2)
                : clamp(ball.y, layout.ballR, layout.h - layout.ballR - 1);

            const curSpd = Math.hypot(ball.vx, ball.vy);
            if (curSpd > 0) {
                const target = ball.speed * (powerupActive ? 2 : 1);
                ball.vx = (ball.vx / curSpd) * target;
                ball.vy = (ball.vy / curSpd) * target;
            }

            // Ensure ball isn't trapped inside an alive brick after relayout
            for (let i = 0; i < bricks.length; i++) {
                const b = bricks[i];
                if (!b.alive) continue;
                if (
                    ball.x + layout.ballR > b.x &&
                    ball.x - layout.ballR < b.x + b.w &&
                    ball.y + layout.ballR > b.y &&
                    ball.y - layout.ballR < b.y + b.h
                ) {
                    ball.y = clamp(
                        b.y + b.h + layout.ballR + 1,
                        layout.ballR,
                        layout.paddleY - layout.ballR - 1
                    );
                }
            }
        }

        // Remap active particles proportionally
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            p.x = (p.x / prevLayout.w) * layout.w;
            p.y = (p.y / prevLayout.h) * layout.h;
        }
    }

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', () => {
        resizeCanvas();
        setTimeout(resizeCanvas, 150);
    });
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', resizeCanvas);
    }

    // ============================================================
    // BRICK GENERATION
    // ============================================================
    function generateBricks(waveNum) {
        const b = [];
        const cols = layout.defaultBrickCols;
        const rows = Math.min(layout.baseBrickRows + Math.floor((waveNum - 1) / 2), layout.maxBrickRows);

        brickGrid = { rows, cols };
        brickMetrics = computeBrickMetrics(layout, rows, cols);
        initBrickHighlightResources(brickMetrics.brickW, brickMetrics.brickH);

        let aliveCount = 0;

        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                // Some random gaps for variety in later waves
                if (waveNum > 2 && Math.random() < 0.08) continue;

                const hp = waveNum >= 5 && Math.random() < 0.2 ? 2 : 1;
                b.push({
                    row: r,
                    col: c,
                    x: brickMetrics.startX + c * (brickMetrics.brickW + brickMetrics.padX),
                    y: brickMetrics.startY + r * (brickMetrics.brickH + brickMetrics.padY),
                    w: brickMetrics.brickW,
                    h: brickMetrics.brickH,
                    hp: hp,
                    maxHp: hp,
                    color: BRICK_COLORS[(r + Math.floor(waveNum / 3)) % BRICK_COLORS.length],
                    alive: true,
                });
                aliveCount++;
            }
        }

        // Guarantee at least one brick if random gaps skipped all
        if (aliveCount === 0 && rows > 0 && cols > 0) {
            b.push({
                row: 0,
                col: 0,
                x: brickMetrics.startX,
                y: brickMetrics.startY,
                w: brickMetrics.brickW,
                h: brickMetrics.brickH,
                hp: 1,
                maxHp: 1,
                color: BRICK_COLORS[0],
                alive: true,
            });
            aliveCount = 1;
        }

        bricksAlive = aliveCount;
        return b;
    }

    // ============================================================
    // PARTICLE SYSTEM
    // ============================================================
    function spawnParticles(x, y, color, count) {
        const scale = layout ? layout.particleScale : 1;
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = (1 + Math.random() * 4) * scale;
            particles.push({
                x: x,
                y: y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 1.0,
                decay: 0.015 + Math.random() * 0.03,
                size: (2 + Math.random() * 3) * scale,
                color: color,
            });
        }
    }

    function updateParticles(dtScale) {
        const damp = Math.pow(0.98, dtScale);
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx * dtScale;
            p.y += p.vy * dtScale;
            p.life -= p.decay * dtScale;
            p.vx *= damp;
            p.vy *= damp;
            if (p.life <= 0) {
                particles.splice(i, 1);
            }
        }
    }

    // ============================================================
    // GAME INIT / RESET
    // ============================================================
    function resetBall() {
        ball.x = paddle.x + layout.paddleW / 2;
        ball.y = layout.paddleY - layout.ballR - 1;
        ball.vx = 0;
        ball.vy = 0;
        ball.launched = false;
        // 10% permanent speed increase per wave
        ball.baseSpeed = Math.min(
            layout.ballSpeedInit * (1 + (wave - 1) * 0.1),
            layout.ballMaxSpeed
        );
        ball.speed = ball.baseSpeed;
    }

    function startGame() {
        score = 0;
        lives = TOTAL_LIVES;
        wave = 1;
        powerupActive = false;
        powerupTimer = 0;
        powerupMessage = '';
        powerupMessageTimer = 0;
        paddle.x = layout.w / 2 - layout.paddleW / 2;
        bricks = generateBricks(wave);
        resetBall();
        particles = [];
        gameState = STATE.PLAYING;
    }

    function launchBall() {
        if (ball.launched) return;
        ball.launched = true;
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.8;
        const spd = ball.speed * (powerupActive ? 2 : 1);
        ball.vx = Math.cos(angle) * spd;
        ball.vy = Math.sin(angle) * spd;
    }

    // ============================================================
    // POWERUP
    // ============================================================
    function activatePowerup() {
        powerupActive = true;
        powerupTimer = POWERUP_DURATION;
        powerupMessage = '⚡ POWERUP FOUND! ⚡';
        powerupMessageTimer = 180; // show for ~3 seconds at 60fps
        spawnParticles(ball.x, ball.y, '#39FF14', 25);
    }

    // ============================================================
    // INPUT HANDLING
    // ============================================================
    function clientToGameX(clientX) {
        const rect = canvas.getBoundingClientRect();
        return rect.width > 0 ? ((clientX - rect.left) / rect.width) * layout.w : layout.w / 2;
    }

    // Keyboard
    document.addEventListener('keydown', (e) => {
        keys[e.code] = true;

        if (gameState === STATE.TITLE) {
            startGame();
            return;
        }

        if (gameState === STATE.GAME_OVER) {
            startGame();
            return;
        }

        if (gameState === STATE.PLAYING) {
            if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'Space' || e.code === 'Enter') {
                e.preventDefault();
            }
            if (e.code === 'Enter' || e.code === 'Space') {
                launchBall();
            }
        }
    });

    document.addEventListener('keyup', (e) => {
        keys[e.code] = false;
    });

    // Mouse
    canvas.addEventListener('mousedown', (e) => {
        mouseX = clientToGameX(e.clientX);
        mouseActive = true;

        if (gameState === STATE.TITLE) {
            startGame();
        } else if (gameState === STATE.GAME_OVER) {
            startGame();
        } else if (gameState === STATE.PLAYING && !ball.launched) {
            launchBall();
        }
    });

    canvas.addEventListener('mousemove', (e) => {
        mouseX = clientToGameX(e.clientX);
    });

    window.addEventListener('mouseup', () => {
        mouseActive = false;
    });

    // Touch
    canvas.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (e.touches.length > 0) {
            touchX = clientToGameX(e.touches[0].clientX);
        }
        touchActive = true;

        if (gameState === STATE.TITLE) {
            startGame();
        } else if (gameState === STATE.GAME_OVER) {
            startGame();
        } else if (gameState === STATE.PLAYING && !ball.launched) {
            launchBall();
        }
    }, { passive: false });

    canvas.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (e.touches.length > 0) {
            touchX = clientToGameX(e.touches[0].clientX);
        }
    }, { passive: false });

    function handleTouchEnd(e) {
        e.preventDefault();
        if (!e.touches || e.touches.length === 0) {
            touchActive = false;
        }
    }

    canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', handleTouchEnd, { passive: false });

    // Prevent scrolling
    document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

    // ============================================================
    // UPDATE LOGIC
    // ============================================================
    function update(dtScale) {
        if (gameState !== STATE.PLAYING) return;

        // --- Paddle movement ---
        if (touchActive) {
            paddle.x = touchX - layout.paddleW / 2;
        } else if (mouseActive) {
            paddle.x = mouseX - layout.paddleW / 2;
        } else {
            if (keys['ArrowLeft'] || keys['KeyA']) paddle.x -= layout.paddleSpeed * dtScale;
            if (keys['ArrowRight'] || keys['KeyD']) paddle.x += layout.paddleSpeed * dtScale;
        }
        // Clamp paddle
        paddle.x = clamp(paddle.x, 0, layout.w - layout.paddleW);

        // --- Ball follows paddle if not launched ---
        if (!ball.launched) {
            ball.x = paddle.x + layout.paddleW / 2;
            ball.y = layout.paddleY - layout.ballR - 1;
        } else {
            // Speed boost from brick destruction + optional powerup multiplier
            const totalBricks = bricks.length;
            const destroyedRatio = totalBricks > 0 ? 1 - (bricksAlive / totalBricks) : 0;
            const speedBoost = 1 + destroyedRatio * 0.3;
            const baseActiveSpeed = Math.min(ball.baseSpeed * speedBoost, layout.ballMaxSpeed);
            const newSpeed = baseActiveSpeed * (powerupActive ? 2 : 1);

            // Normalize velocity to active speed
            const currentSpeed = Math.hypot(ball.vx, ball.vy);
            if (currentSpeed > 0) {
                ball.vx = (ball.vx / currentSpeed) * newSpeed;
                ball.vy = (ball.vy / currentSpeed) * newSpeed;
            }

            // Sub-step movement to prevent tunneling on large screens or high speeds
            const stepDist = newSpeed * dtScale;
            const maxStep = Math.max(layout.ballR * 0.75, 4);
            const subSteps = Math.max(1, Math.ceil(stepDist / maxStep));
            const subDt = dtScale / subSteps;

            for (let s = 0; s < subSteps; s++) {
                ball.x += ball.vx * subDt;
                ball.y += ball.vy * subDt;

                // Wall collisions
                if (ball.x - layout.ballR <= 0) {
                    ball.x = layout.ballR;
                    ball.vx = Math.abs(ball.vx);
                }
                if (ball.x + layout.ballR >= layout.w) {
                    ball.x = layout.w - layout.ballR;
                    ball.vx = -Math.abs(ball.vx);
                }
                if (ball.y - layout.ballR <= 0) {
                    ball.y = layout.ballR;
                    ball.vy = Math.abs(ball.vy);
                }

                // Bottom — lose a life (unless powerup is active)
                if (ball.y + layout.ballR >= layout.h) {
                    if (powerupActive) {
                        powerupMessage = 'POWERUP SAVED YOUR LIFE!';
                        powerupMessageTimer = 120;
                        spawnParticles(ball.x, ball.y, '#39FF14', 20);
                    } else {
                        lives--;
                        spawnParticles(ball.x, ball.y, C.DARK_RED, 20);
                        if (lives <= 0) {
                            if (score > highScore) {
                                highScore = score;
                                localStorage.setItem('thermalBreakerHighScore', highScore);
                            }
                            gameState = STATE.GAME_OVER;
                            return;
                        }
                    }
                    resetBall();
                    return;
                }

                // Paddle collision
                if (
                    ball.vy > 0 &&
                    ball.y + layout.ballR >= layout.paddleY &&
                    ball.y + layout.ballR <= layout.paddleY + layout.paddleH + 5 &&
                    ball.x >= paddle.x - layout.ballR &&
                    ball.x <= paddle.x + layout.paddleW + layout.ballR
                ) {
                    ball.y = layout.paddleY - layout.ballR - 1;
                    const hit = clamp((ball.x - paddle.x) / layout.paddleW, 0, 1);
                    const launchAngle = -Math.PI / 2 + (hit - 0.5) * Math.PI * 0.75;
                    ball.vx = Math.cos(launchAngle) * newSpeed;
                    ball.vy = Math.sin(launchAngle) * newSpeed;
                    spawnParticles(ball.x, ball.y, C.LIGHT_CYAN, 6);
                }

                // Brick collision
                for (let i = 0; i < bricks.length; i++) {
                    const b = bricks[i];
                    if (!b.alive) continue;

                    if (
                        ball.x + layout.ballR > b.x &&
                        ball.x - layout.ballR < b.x + b.w &&
                        ball.y + layout.ballR > b.y &&
                        ball.y - layout.ballR < b.y + b.h
                    ) {
                        const overlapLeft = (ball.x + layout.ballR) - b.x;
                        const overlapRight = (b.x + b.w) - (ball.x - layout.ballR);
                        const overlapTop = (ball.y + layout.ballR) - b.y;
                        const overlapBottom = (b.y + b.h) - (ball.y - layout.ballR);

                        const minOverlapX = Math.min(overlapLeft, overlapRight);
                        const minOverlapY = Math.min(overlapTop, overlapBottom);

                        if (minOverlapX < minOverlapY) {
                            ball.vx = -ball.vx;
                        } else {
                            ball.vy = -ball.vy;
                        }

                        b.hp--;
                        if (b.hp <= 0) {
                            b.alive = false;
                            bricksAlive--;
                            const points = powerupActive ? SCORE_PER_BRICK * 2 : SCORE_PER_BRICK;
                            score += points;
                            spawnParticles(b.x + b.w / 2, b.y + b.h / 2, b.color, 12);

                            if (!powerupActive && Math.random() < POWERUP_CHANCE) {
                                activatePowerup();
                            }
                        } else {
                            spawnParticles(b.x + b.w / 2, b.y + b.h / 2, C.WHITE, 4);
                        }
                        break; // One collision per sub-step
                    }
                }
            }
        }

        // --- Check wave complete ---
        if (bricksAlive <= 0) {
            score += SCORE_PER_WAVE;
            wave++;
            bricks = generateBricks(wave);
            resetBall();
            powerupActive = false;
            powerupTimer = 0;
            spawnParticles(layout.w / 2, layout.h / 2, C.YELLOW, 40);
        }

        // --- Powerup timer ---
        if (powerupActive) {
            powerupTimer -= dtScale / 60;
            if (powerupTimer <= 0) {
                powerupActive = false;
                powerupTimer = 0;
            }
        }

        // --- Powerup message timer ---
        if (powerupMessageTimer > 0) {
            powerupMessageTimer -= dtScale;
            if (powerupMessageTimer <= 0) {
                powerupMessage = '';
                powerupMessageTimer = 0;
            }
        }

        // --- Update particles ---
        updateParticles(dtScale);
    }

    // ============================================================
    // RENDER HELPERS — HD quality, no shadowBlur
    // ============================================================
    function createScanlinePattern() {
        const patternCanvas = document.createElement('canvas');
        patternCanvas.width = 1;
        patternCanvas.height = 4;
        const pctx = patternCanvas.getContext('2d');
        pctx.fillStyle = 'rgba(0, 0, 0, 0.04)';
        pctx.fillRect(0, 0, 1, 1);
        return ctx.createPattern(patternCanvas, 'repeat');
    }

    function drawScanlines(dtScale) {
        if (!scanlinePattern) {
            scanlinePattern = createScanlinePattern();
        }

        scanlineOffset = (scanlineOffset + 0.5 * dtScale) % 4;

        ctx.save();
        ctx.translate(0, scanlineOffset);
        ctx.fillStyle = scanlinePattern;
        ctx.fillRect(0, -scanlineOffset, layout.w, layout.h + 4);
        ctx.restore();
    }

    function drawGrid() {
        if (gridCanvas) {
            ctx.drawImage(gridCanvas, 0, 0, layout.w, layout.h);
        }
    }

    function drawGlowText(text, x, y, color, glowColor, passes) {
        for (let i = passes; i >= 1; i--) {
            ctx.globalAlpha = 0.1 / i;
            ctx.fillStyle = glowColor;
            ctx.fillText(text, x - i, y - i);
            ctx.fillText(text, x + i, y - i);
            ctx.fillText(text, x - i, y + i);
            ctx.fillText(text, x + i, y + i);
        }
        ctx.globalAlpha = 1.0;
        ctx.fillStyle = color;
        ctx.fillText(text, x, y);
    }

    // ============================================================
    // DRAW FUNCTIONS — HD quality, cached resources
    // ============================================================
    function drawHUD() {
        ctx.textBaseline = 'top';
        ctx.font = 'bold ' + layout.hudFontMain + 'px monospace';

        // Score — left aligned
        ctx.textAlign = 'left';
        drawGlowText('SCORE: ' + score, layout.hudPadX, layout.hudTopY, C.YELLOW, C.YELLOW, 3);

        // Wave — center aligned
        ctx.textAlign = 'center';
        drawGlowText('WAVE ' + wave, layout.w / 2, layout.hudTopY, C.LIGHT_BLUE, C.LIGHT_BLUE, 3);

        // Lives — right aligned
        ctx.textAlign = 'right';
        const livesStr = Array(Math.max(0, lives)).fill('♦').join(' ');
        if (livesStr) {
            drawGlowText(livesStr, layout.w - layout.hudPadX, layout.hudTopY, C.DARK_RED, C.DARK_RED, 2);
        }

        // High score
        ctx.textAlign = 'right';
        ctx.fillStyle = C.GRAY;
        ctx.font = layout.hudFontSub + 'px monospace';
        ctx.fillText('HI: ' + highScore, layout.w - layout.hudPadX, layout.hudSubY);

        // Powerup active indicator
        if (powerupActive) {
            ctx.textAlign = 'center';
            const remaining = Math.ceil(powerupTimer);
            const activeText = '[ POWERUP ACTIVE: ' + remaining + 's ]';
            const activeSize = fitFontSize(activeText, layout.hudFontSub, layout.w * 0.56, 10, true);
            ctx.font = 'bold ' + activeSize + 'px monospace';
            const pulse = 0.7 + Math.sin(Date.now() * 0.01) * 0.3;
            ctx.globalAlpha = pulse;
            drawGlowText(activeText, layout.w / 2, layout.hudSubY, '#39FF14', '#39FF14', 3);
            ctx.globalAlpha = 1.0;
        }

        // Powerup found / saved message
        if (powerupMessage) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const msgSize = fitFontSize(
                powerupMessage,
                layout.hudFontBanner,
                layout.w - layout.hudPadX * 2,
                12,
                true
            );
            ctx.font = 'bold ' + msgSize + 'px monospace';
            const msgAlpha = Math.min(1, powerupMessageTimer / 30);
            ctx.globalAlpha = msgAlpha;
            const openY = (layout.brickTop + layout.brickZoneMaxH + layout.paddleY) / 2;
            drawGlowText(powerupMessage, layout.w / 2, openY, '#39FF14', '#39FF14', 4);
            ctx.globalAlpha = 1.0;
            ctx.textBaseline = 'top';
        }
    }

    function drawPaddle() {
        const px = paddle.x;
        const py = layout.paddleY;
        const pw = layout.paddleW;
        const ph = layout.paddleH;
        const cornerR = ph / 2;

        // Outer glow layer — multi-pass instead of shadowBlur
        for (let i = 3; i >= 1; i--) {
            ctx.globalAlpha = 0.06 / i;
            ctx.fillStyle = C.LIGHT_CYAN;
            roundRectPath(px - 2 - i, py - 2 - i, pw + 4 + i * 2, ph + 4 + i * 2, cornerR + i);
            ctx.fill();
        }
        ctx.globalAlpha = 0.15;
        ctx.fillStyle = C.LIGHT_CYAN;
        roundRectPath(px - 2, py - 2, pw + 4, ph + 4, cornerR);
        ctx.fill();

        // Main paddle body & inner top highlight — cached HiDPI canvases
        ctx.globalAlpha = 1.0;
        ctx.drawImage(paddleBodyCanvas, px, py, pw, ph);
        ctx.drawImage(paddleHLCanvas, px, py, pw, ph);

        // Neon edge outline — multi-pass instead of shadowBlur
        ctx.strokeStyle = C.LIGHT_CYAN;
        for (let i = 2; i >= 1; i--) {
            ctx.globalAlpha = 0.1 / i;
            ctx.lineWidth = 1.5 + i;
            roundRectPath(px, py, pw, ph, cornerR);
            ctx.stroke();
        }
        ctx.globalAlpha = 1.0;
        ctx.lineWidth = 1.5;
        roundRectPath(px, py, pw, ph, cornerR);
        ctx.stroke();

        // Side accent lights — cached sprite
        ctx.globalAlpha = 0.8;
        const slW = paddleSideLightSize.w;
        const slH = paddleSideLightSize.h;
        ctx.drawImage(paddleSideLightCanvas, px + 2, py + 3, slW, slH);
        ctx.drawImage(paddleSideLightCanvas, px + pw - 2 - slW, py + 3, slW, slH);
        ctx.globalAlpha = 1.0;
    }

    function drawBall() {
        const isPowerup = powerupActive;
        const br = layout.ballR;
        const ballSize = (br + layout.ballPad) * 2;
        const bc = br + layout.ballPad;
        const glowSize = (br + layout.glowPad) * 2;
        const gc = br + layout.glowPad;

        // Glow sprite — pre-rendered canvas instead of shadowBlur
        ctx.drawImage(
            isPowerup ? ballGlowPowerupCanvas : ballGlowNormalCanvas,
            ball.x - gc,
            ball.y - gc,
            glowSize,
            glowSize
        );

        // Core gradient — cached canvas
        ctx.drawImage(
            isPowerup ? ballCanvasPowerup : ballCanvasNormal,
            ball.x - bc,
            ball.y - bc,
            ballSize,
            ballSize
        );

        // Specular highlight & bright dot — cached
        ctx.drawImage(ballHLCanvas, ball.x - bc, ball.y - bc, ballSize, ballSize);
        ctx.drawImage(ballDotCanvas, ball.x - bc, ball.y - bc, ballSize, ballSize);
    }

    function drawBricks() {
        const brickCornerR = Math.min(3, brickMetrics.brickW / 4, brickMetrics.brickH / 4);

        for (let i = 0; i < bricks.length; i++) {
            const b = bricks[i];
            if (!b.alive) continue;

            const hpRatio = b.hp / b.maxHp;

            // Soft outer glow — multi-pass instead of shadowBlur
            for (let g = 2; g >= 1; g--) {
                ctx.globalAlpha = 0.08 / g;
                ctx.fillStyle = b.color;
                roundRectPath(b.x - g, b.y - g, b.w + g * 2, b.h + g * 2, brickCornerR + g);
                ctx.fill();
            }

            // Brick body
            ctx.globalAlpha = 1.0;
            ctx.fillStyle = b.color;
            roundRectPath(b.x, b.y, b.w, b.h, brickCornerR);
            ctx.fill();

            // If damaged, overlay darker layer
            if (hpRatio < 1) {
                ctx.fillStyle = C.BLACK;
                ctx.globalAlpha = (1 - hpRatio) * 0.6;
                roundRectPath(b.x, b.y, b.w, b.h, brickCornerR);
                ctx.fill();
                ctx.globalAlpha = 1.0;
            }

            // Top & left bevel highlights — cached HiDPI canvases
            ctx.drawImage(brickTopHLCanvas, b.x, b.y, brickTopHLSize.w, brickTopHLSize.h);
            ctx.drawImage(brickLeftHLCanvas, b.x, b.y, brickLeftHLSize.w, brickLeftHLSize.h);

            // Neon edge
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
            ctx.lineWidth = 0.5;
            roundRectPath(b.x, b.y, b.w, b.h, brickCornerR);
            ctx.stroke();

            // Damage crack effect
            if (hpRatio < 1 && hpRatio > 0) {
                ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
                ctx.lineWidth = 1.2;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(b.x + b.w * 0.35, b.y);
                ctx.lineTo(b.x + b.w * 0.5, b.y + b.h * 0.5);
                ctx.lineTo(b.x + b.w * 0.4, b.y + b.h * 0.7);
                ctx.lineTo(b.x + b.w * 0.65, b.y + b.h);
                ctx.stroke();
                ctx.lineCap = 'butt';
            }
        }
    }

    function drawParticles() {
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            ctx.globalAlpha = p.life * 0.15;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        }
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            ctx.globalAlpha = p.life;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1.0;
    }

    // ============================================================
    // SCREEN RENDERERS — HD quality, responsive layout
    // ============================================================
    function drawTitleScreen(dtScale) {
        const w = layout.w;
        const h = layout.h;
        const minDim = layout.minDim;
        const maxTextW = w * 0.90;

        // Background
        ctx.fillStyle = C.BLACK;
        ctx.fillRect(0, 0, w, h);
        drawGrid();

        // Responsive typography sizes
        const titlePref = clamp(Math.round(minDim * 0.115), 28, 84);
        const titleSize = Math.min(
            fitFontSize('THERMAL', titlePref, maxTextW, 20, true),
            fitFontSize('BREAKER', titlePref, maxTextW, 20, true)
        );
        const subText = '[ BREAK THE GRID ]';
        const subSize = fitFontSize(subText, clamp(Math.round(minDim * 0.036), 12, 24), maxTextW, 11, false);
        const promptText = '>> PRESS ANY KEY OR TAP <<';
        const promptSize = fitFontSize(promptText, clamp(Math.round(minDim * 0.042), 13, 28), maxTextW, 11, true);
        const ctrl1Text = '← → or DRAG to move paddle';
        const ctrl2Text = 'ENTER or TAP to launch ball';
        const ctrlPref = clamp(Math.round(minDim * 0.028), 11, 18);
        const ctrlSize = Math.min(
            fitFontSize(ctrl1Text, ctrlPref, maxTextW, 10, false),
            fitFontSize(ctrl2Text, ctrlPref, maxTextW, 10, false)
        );
        const hiText = 'HIGH SCORE: ' + highScore;
        const hiSize = fitFontSize(hiText, clamp(Math.round(minDim * 0.034), 12, 22), maxTextW, 10, false);

        // Proportional vertical layout (fits comfortably in portrait & short landscape)
        const cyberY = h * (layout.isCompactHeight ? 0.19 : 0.25);
        const breakerY = cyberY + titleSize * 1.08;
        const lineY = breakerY + titleSize * 0.62;
        const subY = lineY + clamp(Math.round(h * 0.065), 18, 48);
        const promptY = Math.max(subY + subSize + clamp(Math.round(h * 0.07), 22, 64), h * 0.63);
        const ctrl1Y = promptY + promptSize + clamp(Math.round(h * 0.055), 18, 44);
        const ctrl2Y = ctrl1Y + ctrlSize * 1.55;
        const hiY = Math.min(h - hiSize * 1.1, Math.max(ctrl2Y + ctrlSize * 1.9, h * 0.89));

        // Ambient background glow centered on title block
        const glowY = (cyberY + breakerY) / 2;
        const glowR = minDim * 0.42;
        const bgGlow = ctx.createRadialGradient(w / 2, glowY, glowR * 0.12, w / 2, glowY, glowR);
        bgGlow.addColorStop(0, 'rgba(49, 162, 242, 0.08)');
        bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = bgGlow;
        ctx.fillRect(0, 0, w, h);

        // Cyberpunk title with glitch effect
        glitchTimer += dtScale;
        const glitch = Math.sin(glitchTimer * 0.05) > 0.95;
        const glitchOffsetX = glitch ? (Math.random() - 0.5) * 10 : 0;
        const glitchOffsetY = glitch ? (Math.random() - 0.5) * 4 : 0;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Title "THERMAL" with layered glow
        ctx.font = 'bold ' + titleSize + 'px monospace';
        for (let i = 4; i >= 1; i--) {
            ctx.globalAlpha = 0.06 / i;
            ctx.fillStyle = C.LIGHT_BLUE;
            ctx.fillText('THERMAL', w / 2 + glitchOffsetX + (Math.random() - 0.5) * i * 2, cyberY + glitchOffsetY + (Math.random() - 0.5) * i);
        }
        ctx.globalAlpha = 1.0;
        ctx.fillStyle = C.LIGHT_CYAN;
        ctx.fillText('THERMAL', w / 2 + glitchOffsetX, cyberY + glitchOffsetY);

        // Title "BREAKER" with layered glow
        ctx.font = 'bold ' + titleSize + 'px monospace';
        for (let i = 3; i >= 1; i--) {
            ctx.globalAlpha = 0.06 / i;
            ctx.fillStyle = C.LIGHT_BLUE;
            ctx.fillText('BREAKER', w / 2 - glitchOffsetX + (Math.random() - 0.5) * i * 2, breakerY + glitchOffsetY + (Math.random() - 0.5) * i);
        }
        ctx.globalAlpha = 1.0;
        ctx.fillStyle = C.LIGHT_BLUE;
        ctx.fillText('BREAKER', w / 2 - glitchOffsetX, breakerY + glitchOffsetY);

        // Decorative line
        const lineHalf = clamp(w * 0.35, 100, 420);
        const lineLeft = w / 2 - lineHalf;
        const lineRight = w / 2 + lineHalf;
        const lineGrad = ctx.createLinearGradient(lineLeft, 0, lineRight, 0);
        lineGrad.addColorStop(0, 'transparent');
        lineGrad.addColorStop(0.3, C.LIGHT_CYAN);
        lineGrad.addColorStop(0.5, C.WHITE);
        lineGrad.addColorStop(0.7, C.LIGHT_CYAN);
        lineGrad.addColorStop(1, 'transparent');
        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.7 + Math.sin(glitchTimer * 0.08) * 0.3;
        ctx.beginPath();
        ctx.moveTo(lineLeft, lineY);
        ctx.lineTo(lineRight, lineY);
        ctx.stroke();
        ctx.globalAlpha = 1.0;

        // Subtitle
        ctx.font = subSize + 'px monospace';
        ctx.fillStyle = C.GRAY;
        ctx.globalAlpha = 0.7 + Math.sin(glitchTimer * 0.06) * 0.3;
        ctx.fillText(subText, w / 2, subY);
        ctx.globalAlpha = 1.0;

        // Instructions
        const pulse = 0.6 + Math.sin(glitchTimer * 0.08) * 0.4;
        ctx.globalAlpha = pulse;
        ctx.font = 'bold ' + promptSize + 'px monospace';
        drawGlowText(promptText, w / 2, promptY, C.YELLOW, C.YELLOW, 2);
        ctx.globalAlpha = 1.0;

        ctx.font = ctrlSize + 'px monospace';
        ctx.fillStyle = C.GRAY;
        ctx.fillText(ctrl1Text, w / 2, ctrl1Y);
        ctx.fillText(ctrl2Text, w / 2, ctrl2Y);

        // High score
        if (highScore > 0) {
            ctx.font = hiSize + 'px monospace';
            drawGlowText(hiText, w / 2, hiY, C.ORANGE, C.ORANGE, 2);
        }

        ctx.textBaseline = 'top';
        drawScanlines(dtScale);
    }

    function drawGameOverScreen(dtScale) {
        const w = layout.w;
        const h = layout.h;
        const minDim = layout.minDim;
        const maxTextW = w * 0.90;

        // Background
        ctx.fillStyle = C.BLACK;
        ctx.fillRect(0, 0, w, h);
        drawGrid();

        const titleText = 'GAME OVER';
        const titleSize = fitFontSize(titleText, clamp(Math.round(minDim * 0.105), 26, 76), maxTextW, 18, true);
        const titleY = h * 0.22;
        const lineY = titleY + titleSize * 0.68;

        const scoreText = 'SCORE: ' + score;
        const scoreSize = fitFontSize(scoreText, clamp(Math.round(minDim * 0.056), 18, 42), maxTextW, 14, true);

        const waveText = 'WAVE: ' + wave;
        const waveSize = fitFontSize(waveText, clamp(Math.round(minDim * 0.042), 14, 30), maxTextW, 12, false);

        const isNew = score >= highScore && score > 0;
        const hiText = isNew ? '★ NEW HIGH SCORE: ' + score + ' ★' : 'HIGH SCORE: ' + highScore;
        const hiPref = clamp(Math.round(minDim * (isNew ? 0.048 : 0.042)), 14, isNew ? 34 : 30);
        const hiSize = fitFontSize(hiText, hiPref, maxTextW, 12, isNew);

        const promptText = '>> PRESS ANY KEY OR TAP TO PLAY AGAIN <<';
        const promptSize = fitFontSize(promptText, clamp(Math.round(minDim * 0.040), 12, 26), maxTextW, 10, true);

        const scoreY = Math.max(lineY + scoreSize * 1.2, h * 0.42);
        const waveY = Math.max(scoreY + scoreSize * 1.15, h * 0.51);
        const hiY = Math.max(waveY + waveSize * 1.4, h * 0.62);
        const promptY = Math.min(h - promptSize * 1.2, Math.max(hiY + hiSize * 1.8, h * 0.78));

        // Ambient red glow
        const glowR = minDim * 0.35;
        const bgGlow = ctx.createRadialGradient(w / 2, titleY, glowR * 0.1, w / 2, titleY, glowR);
        bgGlow.addColorStop(0, 'rgba(190, 38, 51, 0.1)');
        bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = bgGlow;
        ctx.fillRect(0, 0, w, h);

        // Game Over title
        const glitch = Math.sin(Date.now() * 0.003) > 0.92;
        const gx = glitch ? (Math.random() - 0.5) * 8 : 0;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // "GAME OVER" with layered glow
        ctx.font = 'bold ' + titleSize + 'px monospace';
        for (let i = 4; i >= 1; i--) {
            ctx.globalAlpha = 0.06 / i;
            ctx.fillStyle = C.DARK_RED;
            ctx.fillText(titleText, w / 2 + gx + (Math.random() - 0.5) * i * 2, titleY + (Math.random() - 0.5) * i);
        }
        ctx.globalAlpha = 1.0;
        ctx.fillStyle = C.DARK_RED;
        ctx.fillText(titleText, w / 2 + gx, titleY);

        // Decorative line
        const lineHalf = clamp(w * 0.30, 90, 380);
        const lineLeft = w / 2 - lineHalf;
        const lineRight = w / 2 + lineHalf;
        const lineGrad = ctx.createLinearGradient(lineLeft, 0, lineRight, 0);
        lineGrad.addColorStop(0, 'transparent');
        lineGrad.addColorStop(0.5, C.DARK_RED);
        lineGrad.addColorStop(1, 'transparent');
        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(lineLeft, lineY);
        ctx.lineTo(lineRight, lineY);
        ctx.stroke();

        // Final score
        ctx.font = 'bold ' + scoreSize + 'px monospace';
        drawGlowText(scoreText, w / 2, scoreY, C.YELLOW, C.YELLOW, 2);

        // Wave reached
        ctx.font = waveSize + 'px monospace';
        ctx.fillStyle = C.LIGHT_BLUE;
        ctx.fillText(waveText, w / 2, waveY);

        // High score
        ctx.font = (isNew ? 'bold ' : '') + hiSize + 'px monospace';
        drawGlowText(
            hiText,
            w / 2,
            hiY,
            isNew ? C.LIGHT_GREEN : C.ORANGE,
            isNew ? C.LIGHT_GREEN : C.ORANGE,
            isNew ? 3 : 2
        );

        // Play again
        const pulse = 0.6 + Math.sin(Date.now() * 0.006) * 0.4;
        ctx.globalAlpha = pulse;
        ctx.font = 'bold ' + promptSize + 'px monospace';
        drawGlowText(promptText, w / 2, promptY, C.YELLOW, C.YELLOW, 2);
        ctx.globalAlpha = 1.0;

        ctx.textBaseline = 'top';
        drawScanlines(dtScale);
    }

    // ============================================================
    // MAIN RENDER — HD quality, cached resources
    // ============================================================
    function render(dtScale) {
        if (gameState === STATE.TITLE) {
            drawTitleScreen(dtScale);
            return;
        }

        if (gameState === STATE.GAME_OVER) {
            drawGameOverScreen(dtScale);
            updateParticles(dtScale);
            drawParticles();
            return;
        }

        // --- Playing state ---
        ctx.fillStyle = C.BLACK;
        ctx.fillRect(0, 0, layout.w, layout.h);
        drawGrid();

        drawBricks();
        drawPaddle();
        drawBall();
        drawParticles();
        drawHUD();

        drawScanlines(dtScale);

        if (vignetteCanvas) {
            ctx.drawImage(vignetteCanvas, 0, 0, layout.w, layout.h);
        }

        // Neon border around full viewport
        for (let i = 2; i >= 1; i--) {
            ctx.globalAlpha = 0.06 / i;
            ctx.strokeStyle = C.LIGHT_BLUE;
            ctx.lineWidth = 2 + i * 2;
            ctx.strokeRect(1, 1, layout.w - 2, layout.h - 2);
        }
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = C.DARK_BLUE;
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, layout.w - 2, layout.h - 2);
        ctx.globalAlpha = 1.0;
    }

    // ============================================================
    // READ-ONLY DIAGNOSTIC HOOK FOR AUTOMATED VERIFICATION
    // ============================================================
    window.__THERMAL_BREAKER__ = {
        getState() {
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            const alive = [];

            for (let i = 0; i < bricks.length; i++) {
                const b = bricks[i];
                if (!b.alive) continue;
                alive.push(b);
                if (b.x < minX) minX = b.x;
                if (b.x + b.w > maxX) maxX = b.x + b.w;
                if (b.y < minY) minY = b.y;
                if (b.y + b.h > maxY) maxY = b.y + b.h;
            }

            let bricksOverlapping = false;
            for (let i = 0; i < alive.length && !bricksOverlapping; i++) {
                for (let j = i + 1; j < alive.length; j++) {
                    const a = alive[i];
                    const b = alive[j];
                    if (
                        a.x < b.x + b.w - 0.5 &&
                        a.x + a.w > b.x + 0.5 &&
                        a.y < b.y + b.h - 0.5 &&
                        a.y + a.h > b.y + 0.5
                    ) {
                        bricksOverlapping = true;
                        break;
                    }
                }
            }

            return {
                gameState,
                STATE,
                score,
                lives,
                wave,
                highScore,
                dpr,
                canvasWidth: canvas.width,
                canvasHeight: canvas.height,
                layout: layout ? { ...layout } : null,
                brickGrid: { ...brickGrid },
                brickMetrics: brickMetrics ? { ...brickMetrics } : null,
                paddle: layout
                    ? { x: paddle.x, y: layout.paddleY, w: layout.paddleW, h: layout.paddleH }
                    : null,
                ball: layout ? { ...ball, r: layout.ballR } : null,
                bricksTotal: bricks.length,
                bricksAlive,
                bricksBounds: alive.length > 0 ? { minX, maxX, minY, maxY } : null,
                bricksOverlapping,
            };
        },
    };

    // ============================================================
    // GAME LOOP
    // ============================================================
    let lastTimestamp = 0;

    function gameLoop(timestamp) {
        const dtScale = lastTimestamp ? clamp((timestamp - lastTimestamp) / (1000 / 60), 0.25, 2.5) : 1;
        lastTimestamp = timestamp;

        update(dtScale);
        render(dtScale);
        requestAnimationFrame(gameLoop);
    }

    // ============================================================
    // START
    // ============================================================
    requestAnimationFrame(gameLoop);

})();
