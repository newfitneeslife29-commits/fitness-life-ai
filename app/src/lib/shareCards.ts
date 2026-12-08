// Share cards drawn on a canvas (no libraries, works offline): "Gym Wrapped"
// stories (1080×1920, dark) and the before/after photo comparison. Every card
// carries the Fitness Life logo.
import { MARK_PATH } from './appIcons';

export const BRAND = 'FITNESS LIFE';
const FONT = '"Inter Variable", Inter, system-ui, sans-serif';
const ORANGE = '#f26b1d';
const INK = '#0d0d0f';
// Titles and big numbers in the brand's condensed type.
const DISPLAY = '"Barlow Condensed", "Inter Variable", Inter, system-ui, sans-serif';

export const ensureFonts = async () => {
    try {
        await Promise.all([document.fonts.load(`800 80px ${FONT}`), document.fonts.load(`500 40px ${FONT}`), document.fonts.load(`800 80px ${DISPLAY}`)]);
    } catch {
        // System font then.
    }
};

export const newCanvas = (w: number, h: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return { canvas, ctx: canvas.getContext('2d')! };
};

// Bold titles and numbers (800+) in the condensed display type, the rest in Inter.
const font = (ctx: CanvasRenderingContext2D, weight: number, size: number) => {
    ctx.font = weight >= 800 ? `${Math.min(weight, 800)} ${Math.round(size * 1.12)}px ${DISPLAY}` : `${weight} ${size}px ${FONT}`;
};

const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
};

// Dark background with two soft glows.
export const darkBackground = (ctx: CanvasRenderingContext2D, w: number, h: number, accent = ORANGE) => {
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, w, h);
    const glow = (x: number, y: number, r: number, color: string) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(11,13,16,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
    };
    glow(w * 0.1, h * 0.08, w * 0.9, `${accent}55`);
    glow(w * 0.95, h * 0.95, w * 0.9, 'rgba(194,65,12,0.22)');
};

// The app icon and the name.
export const drawLogo = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, opts: { name?: boolean; align?: 'left' | 'center'; color?: string } = {}) => {
    const s = size / 512;
    const nameSize = size * 0.42;
    font(ctx, 800, nameSize);
    const textW = opts.name === false ? 0 : ctx.measureText(BRAND).width + size * 0.3;
    const left = opts.align === 'center' ? x - (size + textW) / 2 : x;
    ctx.save();
    roundRect(ctx, left, y, size, size, 112 * s);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.fillStyle = ORANGE;
    ctx.save();
    ctx.translate(left + 256 * s, y + 262 * s);
    ctx.scale(2.5 * s, 2.5 * s);
    ctx.translate(0, -51);
    ctx.fill(new Path2D(MARK_PATH));
    ctx.restore();
    if (opts.name !== false) {
        ctx.fillStyle = opts.color ?? '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        font(ctx, 800, nameSize);
        ctx.fillText(BRAND, left + size * 1.3, y + size / 2 + 2);
    }
    ctx.restore();
};

const text = (ctx: CanvasRenderingContext2D, value: string, x: number, y: number, opts: { size: number; weight?: number; color?: string; align?: CanvasTextAlign; maxWidth?: number }) => {
    font(ctx, opts.weight ?? 600, opts.size);
    ctx.fillStyle = opts.color ?? '#ffffff';
    ctx.textAlign = opts.align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    // Shrink long text to fit.
    if (opts.maxWidth) {
        let size = opts.size;
        while (size > 20 && ctx.measureText(value).width > opts.maxWidth) {
            size -= 4;
            font(ctx, opts.weight ?? 600, size);
        }
    }
    ctx.fillText(value, x, y);
};

// Wraps text in lines that fit `maxWidth`; returns the y after the last line.
const paragraph = (ctx: CanvasRenderingContext2D, value: string, x: number, y: number, maxWidth: number, opts: { size: number; weight?: number; color?: string; align?: CanvasTextAlign; lineHeight?: number }) => {
    font(ctx, opts.weight ?? 500, opts.size);
    const words = value.split(' ');
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
        const next = line ? `${line} ${w}` : w;
        if (ctx.measureText(next).width > maxWidth && line) {
            lines.push(line);
            line = w;
        } else line = next;
    }
    if (line) lines.push(line);
    const lh = opts.lineHeight ?? opts.size * 1.25;
    lines.forEach((l, i) => text(ctx, l, x, y + i * lh, opts));
    return y + lines.length * lh;
};

export interface StoryStat { value: string; label: string }

// Behind the numbers: the plain dark design, a gym poster drawn here (a
// barbell under spotlights) or the user's own photo.
type Picture = CanvasImageSource & { width: number; height: number };
export type CardBackground = { kind: 'plain' } | { kind: 'gym' } | { kind: 'photo'; image: Picture };

// Small seeded random, so the dust in the gym poster is the same every time.
const seeded = (seed: number) => () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
};

const plate = (ctx: CanvasRenderingContext2D, x: number, w: number, h: number) => {
    const g = ctx.createLinearGradient(x, -h / 2, x + w, h / 2);
    g.addColorStop(0, '#2b3038');
    g.addColorStop(0.5, '#15181d');
    g.addColorStop(1, '#0d0f12');
    roundRect(ctx, x, -h / 2, w, h, 14);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(242,107,29,0.85)';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 8, -h / 2 + 18, 6, h - 36);
};

const barbell = (ctx: CanvasRenderingContext2D, cx: number, cy: number, angle: number, scale: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.shadowColor = 'rgba(242,107,29,0.55)';
    ctx.shadowBlur = 70;
    const bar = ctx.createLinearGradient(0, -16, 0, 16);
    bar.addColorStop(0, '#6b737c');
    bar.addColorStop(0.45, '#eef1f4');
    bar.addColorStop(1, '#5a6169');
    roundRect(ctx, -700, -15, 1400, 30, 15);
    ctx.fillStyle = bar;
    ctx.fill();
    ctx.shadowBlur = 40;
    for (const side of [1, -1]) {
        ctx.save();
        ctx.scale(side, 1);
        ctx.fillStyle = '#9aa2ab';
        roundRect(ctx, 380, -38, 34, 76, 8);
        ctx.fill();
        let x = 420;
        for (const [w, h] of [[78, 560], [66, 470], [54, 370], [44, 270]]) {
            plate(ctx, x, w, h);
            x += w + 8;
        }
        ctx.restore();
    }
    ctx.restore();
};

const gymPoster = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#120c09');
    bg.addColorStop(0.55, INK);
    bg.addColorStop(1, '#170d07');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Spotlights from the ceiling.
    for (const [x, spread, a] of [[w * 0.2, 520, 0.16], [w * 0.75, 620, 0.2], [w * 0.5, 380, 0.1]] as const) {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, `rgba(255,190,140,${a})`);
        g.addColorStop(0.8, 'rgba(242,107,29,0)');
        ctx.beginPath();
        ctx.moveTo(x - 40, 0);
        ctx.lineTo(x + 40, 0);
        ctx.lineTo(x + spread, h);
        ctx.lineTo(x - spread, h);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
    }
    // Huge faint word behind everything.
    ctx.save();
    ctx.translate(w / 2, h * 0.58);
    ctx.rotate(-Math.PI / 2);
    font(ctx, 900, 330);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.fillText('NO LIMITS', 0, 0);
    ctx.restore();
    // Floor glow and the barbell.
    const floor = ctx.createRadialGradient(w / 2, h * 0.93, 0, w / 2, h * 0.93, w * 0.8);
    floor.addColorStop(0, 'rgba(242,107,29,0.35)');
    floor.addColorStop(1, 'rgba(242,107,29,0)');
    ctx.fillStyle = floor;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.globalAlpha = 0.9;
    barbell(ctx, w / 2, h * 0.925, -0.08, 0.5);
    ctx.restore();
    // Chalk dust.
    const rand = seeded(42);
    for (let i = 0; i < 90; i++) {
        ctx.beginPath();
        ctx.arc(rand() * w, rand() * h, 1 + rand() * 3, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${0.05 + rand() * 0.18})`;
        ctx.fill();
    }
    // Keep the text area readable.
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(11,13,16,0.35)');
    shade.addColorStop(0.6, 'rgba(11,13,16,0.25)');
    shade.addColorStop(1, 'rgba(11,13,16,0.05)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
};

const photoBackground = (ctx: CanvasRenderingContext2D, image: Picture, w: number, h: number) => {
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, w, h);
    cover(ctx, image, 0, 0, w, h);
    // Darker at the top and bottom, where the text is; the photo shows through.
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(11,13,16,0.82)');
    shade.addColorStop(0.32, 'rgba(11,13,16,0.45)');
    shade.addColorStop(0.62, 'rgba(11,13,16,0.4)');
    shade.addColorStop(1, 'rgba(11,13,16,0.9)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
};

let boxFill = 'rgba(255,255,255,0.06)';


const W = 1080, H = 1920, PAD = 90;

const storyFrame = (eyebrow: string, title: string, bg: CardBackground = { kind: 'plain' }) => {
    const { canvas, ctx } = newCanvas(W, H);
    if (bg.kind === 'photo') photoBackground(ctx, bg.image, W, H);
    else if (bg.kind === 'gym') gymPoster(ctx, W, H);
    else darkBackground(ctx, W, H);
    // Over a picture, text gets a soft shadow and boxes a dark glass.
    boxFill = bg.kind === 'plain' ? 'rgba(255,255,255,0.06)' : 'rgba(11,13,16,0.6)';
    if (bg.kind !== 'plain') {
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 18;
    }
    drawLogo(ctx, PAD, 110, 84);
    text(ctx, eyebrow.toUpperCase(), PAD, 330, { size: 40, weight: 700, color: ORANGE });
    text(ctx, title, PAD, 410, { size: 72, weight: 800, maxWidth: W - PAD * 2 });
    return { canvas, ctx };
};

const statsRow = (ctx: CanvasRenderingContext2D, stats: StoryStat[], y: number) => {
    const colW = (W - PAD * 2) / stats.length;
    stats.forEach((s, i) => {
        const x = PAD + colW * i;
        roundRect(ctx, x + 8, y, colW - 16, 210, 36);
        ctx.fillStyle = boxFill;
        ctx.fill();
        text(ctx, s.value, x + colW / 2, y + 112, { size: 64, weight: 800, align: 'center', maxWidth: colW - 40 });
        text(ctx, s.label, x + colW / 2, y + 168, { size: 30, weight: 500, color: 'rgba(255,255,255,0.6)', align: 'center', maxWidth: colW - 40 });
    });
};

// Every shared card invites whoever sees it: "Download Fitness Life", big and
// orange, with where to get it. Kept above the bottom edge, where Instagram
// lays its reply bar over stories.
export interface CardFooter { cta: string; stores: string }
const CTA_H = 108;
const ctaBlock = (ctx: CanvasRenderingContext2D, f: CardFooter, cx: number, y: number, glass = false) => {
    font(ctx, 800, 46);
    const icon = 68;
    const pw = icon + 26 + ctx.measureText(f.cta).width + 84;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0)';
    if (glass) {
        font(ctx, 600, 30);
        const gw = Math.max(pw, ctx.measureText(f.stores).width) + 56;
        roundRect(ctx, cx - gw / 2, y - 24, gw, CTA_H + 96, 44);
        ctx.fillStyle = 'rgba(11,13,16,0.72)';
        ctx.fill();
    }
    roundRect(ctx, cx - pw / 2, y, pw, CTA_H, CTA_H / 2);
    ctx.fillStyle = ORANGE;
    ctx.shadowColor = 'rgba(242,107,29,0.55)';
    ctx.shadowBlur = 40;
    ctx.fill();
    ctx.shadowBlur = 0;
    drawLogo(ctx, cx - pw / 2 + 22, y + (CTA_H - icon) / 2, icon, { name: false });
    text(ctx, f.cta, cx - pw / 2 + 22 + icon + 26, y + CTA_H / 2 + 16, { size: 46, weight: 800, color: '#ffffff' });
    text(ctx, f.stores, cx, y + CTA_H + 50, { size: 30, weight: 600, color: 'rgba(255,255,255,0.75)', align: 'center' });
    ctx.restore();
};
const footer = (ctx: CanvasRenderingContext2D, f: CardFooter) => ctaBlock(ctx, f, W / 2, H - 250);

// 1. Weight lifted this month, and what it compares to.
export const volumeStory = (o: { bg?: CardBackground; eyebrow: string; title: string; big: string; bigLabel: string; emoji?: string; equivalence?: string; stats: StoryStat[]; footer: CardFooter }) => {
    const { canvas, ctx } = storyFrame(o.eyebrow, o.title, o.bg);
    text(ctx, o.big, W / 2, 760, { size: 190, weight: 900, align: 'center', maxWidth: W - PAD * 2 });
    text(ctx, o.bigLabel, W / 2, 840, { size: 48, weight: 600, color: 'rgba(255,255,255,0.7)', align: 'center' });
    if (o.emoji && o.equivalence) {
        ctx.textAlign = 'center';
        ctx.font = `200px ${FONT}`;
        ctx.fillText(o.emoji, W / 2, 1140);
        paragraph(ctx, o.equivalence, W / 2, 1260, W - PAD * 2, { size: 58, weight: 800, align: 'center', color: '#ffffff' });
    }
    statsRow(ctx, o.stats, 1420);
    footer(ctx, o.footer);
    return canvas;
};

// 2. Personal records of the month.
export const recordsStory = (o: { bg?: CardBackground; eyebrow: string; title: string; rows: { name: string; value: string; badge?: string }[]; empty: string; footer: CardFooter }) => {
    const { canvas, ctx } = storyFrame(o.eyebrow, o.title, o.bg);
    let y = 540;
    if (!o.rows.length) paragraph(ctx, o.empty, W / 2, 900, W - PAD * 2, { size: 52, weight: 700, align: 'center' });
    o.rows.forEach((r, i) => {
        roundRect(ctx, PAD, y, W - PAD * 2, 190, 40);
        const g = ctx.createLinearGradient(PAD, y, W - PAD, y);
        const plain = boxFill.startsWith('rgba(255');
        g.addColorStop(0, i === 0 ? 'rgba(242,107,29,0.45)' : plain ? 'rgba(255,255,255,0.08)' : boxFill);
        g.addColorStop(1, plain ? 'rgba(255,255,255,0.04)' : 'rgba(11,13,16,0.45)');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.font = `76px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(i === 0 ? '🏆' : '💪', PAD + 40, y + 122);
        text(ctx, r.name, PAD + 160, y + 82, { size: 44, weight: 700, maxWidth: W - PAD * 2 - 200 });
        text(ctx, r.value, PAD + 160, y + 144, { size: 40, weight: 600, color: 'rgba(255,255,255,0.65)' });
        if (r.badge) {
            font(ctx, 800, 28);
            const bw = ctx.measureText(r.badge).width + 40;
            roundRect(ctx, W - PAD - bw - 30, y + 110, bw, 52, 26);
            ctx.fillStyle = ORANGE;
            ctx.fill();
            text(ctx, r.badge, W - PAD - 30 - bw / 2, y + 146, { size: 28, weight: 800, align: 'center', color: INK });
        }
        y += 212;
    });
    footer(ctx, o.footer);
    return canvas;
};

// 3. Attendance heat map: the month as a calendar.
export const heatmapStory = (o: { bg?: CardBackground; eyebrow: string; title: string; weekdays: string[]; days: { day: number; inMonth: boolean; trained: boolean }[][]; stats: StoryStat[]; footer: CardFooter }) => {
    const { canvas, ctx } = storyFrame(o.eyebrow, o.title, o.bg);
    const gap = 18, cell = (W - PAD * 2 - gap * 6) / 7;
    o.weekdays.forEach((w, i) => text(ctx, w, PAD + i * (cell + gap) + cell / 2, 560, { size: 30, weight: 700, color: 'rgba(255,255,255,0.45)', align: 'center' }));
    o.days.forEach((week, r) => week.forEach((d, i) => {
        const x = PAD + i * (cell + gap), y = 600 + r * (cell + gap);
        roundRect(ctx, x, y, cell, cell, 28);
        ctx.fillStyle = !d.inMonth ? 'rgba(255,255,255,0.02)' : d.trained ? ORANGE : boxFill.startsWith('rgba(255') ? 'rgba(255,255,255,0.07)' : boxFill;
        ctx.fill();
        if (d.inMonth) text(ctx, String(d.day), x + cell / 2, y + cell / 2 + 14, { size: 38, weight: d.trained ? 800 : 500, align: 'center', color: d.trained ? INK : 'rgba(255,255,255,0.5)' });
    }));
    statsRow(ctx, o.stats, 600 + o.days.length * (cell + gap) + 36);
    footer(ctx, o.footer);
    return canvas;
};

// Before/after: two photos side by side, stacked, or one over the other with
// a divider, with labels and the logo as a watermark.
// 4. A medal: achievements and streak milestones, ready for a story.
export const badgeStory = (o: { bg?: CardBackground; eyebrow: string; title: string; description: string; emoji: string; date: string; footer: CardFooter }) => {
    const { canvas, ctx } = newCanvas(W, H);
    if (o.bg?.kind === 'photo') photoBackground(ctx, o.bg.image, W, H);
    else if (o.bg?.kind === 'gym') gymPoster(ctx, W, H);
    else darkBackground(ctx, W, H);
    drawLogo(ctx, W / 2, 130, 84, { align: 'center' });
    text(ctx, o.eyebrow.toUpperCase(), W / 2, 360, { size: 40, weight: 700, color: ORANGE, align: 'center' });

    const cx = W / 2, cy = 830, r = 300;
    // Ribbons behind the medal.
    ctx.save();
    for (const [side, color] of [[-1, '#e2541a'], [1, '#f59e0b']] as const) {
        ctx.beginPath();
        ctx.moveTo(cx + side * 70, cy + 120);
        ctx.lineTo(cx + side * 230, cy + 560);
        ctx.lineTo(cx + side * 150, cy + 520);
        ctx.lineTo(cx + side * 110, cy + 610);
        ctx.lineTo(cx + side * -40, cy + 170);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
    }
    ctx.restore();
    // Glow, golden rim and the face.
    const glow = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 1.7);
    glow.addColorStop(0, 'rgba(251,191,36,0.45)');
    glow.addColorStop(1, 'rgba(251,191,36,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, cy - r * 1.8, W, r * 3.6);
    const rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    rim.addColorStop(0, '#fde68a');
    rim.addColorStop(0.45, '#f59e0b');
    rim.addColorStop(1, '#b45309');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = rim;
    ctx.fill();
    const face = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r * 0.82);
    face.addColorStop(0, '#2b2f36');
    face.addColorStop(1, INK);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = face;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(253,230,138,0.55)';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `260px ${FONT}`;
    ctx.fillText(o.emoji, cx, cy + 12);

    text(ctx, o.title, W / 2, 1440, { size: 84, weight: 900, align: 'center', maxWidth: W - PAD * 2 });
    const after = paragraph(ctx, o.description, W / 2, 1520, W - PAD * 2, { size: 44, weight: 500, align: 'center', color: 'rgba(255,255,255,0.75)' });
    text(ctx, o.date, W / 2, Math.min(after + 20, 1625), { size: 34, weight: 600, align: 'center', color: 'rgba(255,255,255,0.5)' });
    footer(ctx, o.footer);
    return canvas;
};

// 5. The workout just saved: the streak and the record, big.
export const workoutStory = (o: { bg?: CardBackground; eyebrow: string; title: string; streak?: { value: string; label: string }; record?: { label: string; name: string; value: string }; stats: StoryStat[]; footer: CardFooter }) => {
    const { canvas, ctx } = storyFrame(o.eyebrow, o.title.toUpperCase(), o.bg);
    let y = 560;
    if (o.streak) {
        ctx.textAlign = 'center';
        ctx.font = `150px ${FONT}`;
        ctx.fillText('🔥', W / 2, y + 150);
        text(ctx, o.streak.value, W / 2, y + 400, { size: 250, weight: 900, align: 'center', color: ORANGE });
        text(ctx, o.streak.label.toUpperCase(), W / 2, y + 480, { size: 44, weight: 700, align: 'center', color: 'rgba(255,255,255,0.8)' });
        y += 560;
    }
    if (o.record) {
        roundRect(ctx, PAD, y, W - PAD * 2, 190, 40);
        const g = ctx.createLinearGradient(PAD, y, W - PAD, y);
        g.addColorStop(0, 'rgba(242,107,29,0.5)');
        g.addColorStop(1, 'rgba(242,107,29,0.12)');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.font = `80px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText('🏆', PAD + 36, y + 124);
        text(ctx, o.record.label.toUpperCase(), PAD + 160, y + 62, { size: 30, weight: 700, color: '#ffffff' });
        text(ctx, o.record.name, PAD + 160, y + 116, { size: 46, weight: 800, maxWidth: W - PAD * 2 - 200 });
        text(ctx, o.record.value, PAD + 160, y + 162, { size: 36, weight: 600, color: 'rgba(255,255,255,0.8)' });
        y += 230;
    }
    statsRow(ctx, o.stats, o.streak || o.record ? y : 900);
    footer(ctx, o.footer);
    return canvas;
};

// 6. "I joined the 21-day challenge": the challenge's badge, the line in big
// letters and the days to fill in, one dot each.
export const challengeStory = (o: { bg?: CardBackground; eyebrow: string; title: string; detail: string; emoji: string; days: number; footer: CardFooter }) => {
    const { canvas, ctx } = newCanvas(W, H);
    if (o.bg?.kind === 'photo') photoBackground(ctx, o.bg.image, W, H);
    else if (o.bg?.kind === 'gym') gymPoster(ctx, W, H);
    else darkBackground(ctx, W, H);
    boxFill = o.bg?.kind === 'plain' || !o.bg ? 'rgba(255,255,255,0.06)' : 'rgba(11,13,16,0.6)';
    drawLogo(ctx, W / 2, 130, 84, { align: 'center' });

    // The badge: an orange tile with the challenge's emoji, glowing.
    const size = 300, bx = (W - size) / 2, by = 330;
    const glow = ctx.createRadialGradient(W / 2, by + size / 2, size * 0.3, W / 2, by + size / 2, size * 1.3);
    glow.addColorStop(0, 'rgba(242,107,29,0.5)');
    glow.addColorStop(1, 'rgba(242,107,29,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, by - size, W, size * 3);
    roundRect(ctx, bx, by, size, size, 80);
    const tile = ctx.createLinearGradient(bx, by, bx + size, by + size);
    tile.addColorStop(0, '#ff8a3d');
    tile.addColorStop(1, '#e2541a');
    ctx.fillStyle = tile;
    ctx.fill();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `170px ${FONT}`;
    ctx.fillText(o.emoji, W / 2, by + size / 2 + 8);
    ctx.restore();

    text(ctx, o.eyebrow.toUpperCase(), W / 2, by + size + 110, { size: 40, weight: 700, color: ORANGE, align: 'center' });
    ctx.save();
    ctx.font = `800 100px ${DISPLAY}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    // Big condensed lines, word-wrapped.
    const words = o.title.toUpperCase().split(' ');
    const lines: string[] = [];
    for (const w of words) {
        const line = lines.length ? `${lines[lines.length - 1]} ${w}` : w;
        if (lines.length && ctx.measureText(line).width <= W - PAD * 2) lines[lines.length - 1] = line;
        else lines.push(w);
    }
    let y = by + size + 230;
    for (const line of lines.slice(0, 4)) {
        ctx.fillText(line, W / 2, y);
        y += 104;
    }
    ctx.restore();

    // The days, 7 per row, to fill in one by one.
    const cols = 7, dot = 64, gap = 26;
    const rows = Math.ceil(o.days / cols);
    const gx = (W - (cols * dot + (cols - 1) * gap)) / 2;
    const gy = y + 10;
    for (let i = 0; i < o.days; i++) {
        const cx = gx + (i % cols) * (dot + gap) + dot / 2;
        const cy = gy + Math.floor(i / cols) * (dot + gap) + dot / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, dot / 2, 0, Math.PI * 2);
        ctx.fillStyle = i === 0 ? ORANGE : boxFill;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = i === 0 ? ORANGE : 'rgba(255,255,255,0.18)';
        ctx.stroke();
        text(ctx, String(i + 1), cx, cy + 11, { size: 28, weight: 700, align: 'center', color: i === 0 ? '#ffffff' : 'rgba(255,255,255,0.5)' });
    }
    const after = gy + rows * (dot + gap) + 40;
    text(ctx, o.detail, W / 2, Math.min(after, H - 330), { size: 38, weight: 600, align: 'center', color: 'rgba(255,255,255,0.75)', maxWidth: W - PAD * 2 });
    footer(ctx, o.footer);
    return canvas;
};

export type CompareLayout = 'side' | 'stack' | 'overlay';
export interface ComparePhoto { image: CanvasImageSource & { width: number; height: number }; label: string; note?: string }

const cover = (ctx: CanvasRenderingContext2D, img: ComparePhoto['image'], x: number, y: number, w: number, h: number) => {
    const scale = Math.max(w / img.width, h / img.height);
    const sw = w / scale, sh = h / scale;
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
};

const label = (ctx: CanvasRenderingContext2D, p: ComparePhoto, x: number, y: number, align: 'left' | 'right') => {
    font(ctx, 800, 40);
    const w1 = ctx.measureText(p.label.toUpperCase()).width;
    font(ctx, 600, 30);
    const w2 = p.note ? ctx.measureText(p.note).width : 0;
    const w = Math.max(w1, w2) + 56, h = p.note ? 118 : 74;
    const left = align === 'left' ? x : x - w;
    roundRect(ctx, left, y, w, h, 24);
    ctx.fillStyle = 'rgba(11,13,16,0.72)';
    ctx.fill();
    text(ctx, p.label.toUpperCase(), left + 28, y + 52, { size: 40, weight: 800, color: '#ffffff' });
    if (p.note) text(ctx, p.note, left + 28, y + 96, { size: 30, weight: 600, color: 'rgba(255,255,255,0.75)' });
};


export const compareImage = (before: ComparePhoto, after: ComparePhoto, layout: CompareLayout, split = 0.5, f?: CardFooter) => {
    const w = 1080, h = layout === 'stack' ? 1920 : 1350;
    const { canvas, ctx } = newCanvas(w, h);
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, w, h);
    if (layout === 'side') {
        cover(ctx, before.image, 0, 0, w / 2 - 4, h);
        cover(ctx, after.image, w / 2 + 4, 0, w / 2 - 4, h);
        label(ctx, before, 32, 32, 'left');
        label(ctx, after, w / 2 + 36, 32, 'left');
    } else if (layout === 'stack') {
        cover(ctx, before.image, 0, 0, w, h / 2 - 4);
        cover(ctx, after.image, 0, h / 2 + 4, w, h / 2 - 4);
        label(ctx, before, 32, 32, 'left');
        label(ctx, after, 32, h / 2 + 36, 'left');
    } else {
        const x = Math.round(w * Math.min(0.95, Math.max(0.05, split)));
        cover(ctx, after.image, 0, 0, w, h);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, x, h);
        ctx.clip();
        cover(ctx, before.image, 0, 0, w, h);
        ctx.restore();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - 3, 0, 6, h);
        ctx.beginPath();
        ctx.arc(x, h / 2, 36, 0, Math.PI * 2);
        ctx.fillStyle = ORANGE;
        ctx.fill();
        text(ctx, '‹ ›', x, h / 2 + 14, { size: 40, weight: 800, align: 'center', color: '#ffffff' });
        label(ctx, before, 32, 32, 'left');
        label(ctx, after, w - 32, 32, 'right');
    }
    // The app's name at the top, and the invitation over the photos.
    font(ctx, 800, 30);
    const tw = 56 + 22 + ctx.measureText(BRAND).width + 44;
    const top = layout === 'stack' ? h / 2 - 38 : h - 110;
    if (f) ctaBlock(ctx, f, w / 2, h - (layout === 'stack' ? 270 : 230), true);
    else {
        roundRect(ctx, (w - tw) / 2, top, tw, 76, 38);
        ctx.fillStyle = 'rgba(11,13,16,0.72)';
        ctx.fill();
        drawLogo(ctx, w / 2, top + 10, 56, { align: 'center' });
    }
    return canvas;
};

export const canvasBlob = (canvas: HTMLCanvasElement) =>
    new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/png'));
