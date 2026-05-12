// index.ts
import { imageData as roseImageData } from '../../image/1rose';
import { imageData as heartImageData } from '../../image/2heart';
import { imageData as treeImageData } from '../../image/3tree';
import { imageData as starImageData } from '../../image/4star';
import { imageData as sunflowerImageData } from '../../image/5sunflower';
import { imageData as planetImageData } from '../../image/6planet';
import { westernQuotesZh } from '../../image/quotes';

interface RoseData {
  width_cell: number;
  height_cell: number;
  palette: string[];
  cells: number[][];
  colors: string[];
  colorName: string[];
  colorIndexes: number[];
}

interface ImageItem {
  name: string;
  data: RoseData;
}

interface FireworkParticle {
  id: number;
  style: string;
  symbol: string;
}

const TARGET_WIDTH = 15;
const TARGET_HEIGHT = 18;

const basePalette = [
  '#000000', '#ffffff', '#2196F3', '#FF9800', '#9C27B0', '#795548', '#00BCD4', '#8BC34A',
];
const fillTo8 = (arr: string[], fillArr: string[]) => {
  const res = [...arr];
  let i = 0;
  while (res.length < 8 && i < fillArr.length) {
    if (!res.includes(fillArr[i])) res.push(fillArr[i]);
    i++;
  }
  return res.slice(0, 8);
};

const hasNumberedCells = (cells: number[][], gridWidth: number, gridHeight: number): boolean => {
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      if ((cells[y]?.[x] || 0) > 0) return true;
    }
  }
  return false;
};

const areAllNumberedCellsFilled = (
  colorMap: Record<string, string>,
  cells: number[][],
  gridWidth: number,
  gridHeight: number,
): boolean => {
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      const v = cells[y]?.[x] || 0;
      if (v > 0) {
        const c = (colorMap[`${x},${y}`] || '').toLowerCase();
        if (!c || c === '#ffffff') return false;
      }
    }
  }
  return true;
};

/** 线段经过的所有格子坐标（含端点），用于拖动一笔连续填色 */
const gridCellsAlongSegment = (x0: number, y0: number, x1: number, y1: number): [number, number][] => {
  const points: [number, number][] = [];
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  while (true) {
    points.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
  return points;
};

const applyStrokeToColorMap = (
  baseMap: Record<string, string>,
  cells: number[][],
  gridWidth: number,
  gridHeight: number,
  selectedColor: string,
  gx0: number,
  gy0: number,
  gx1: number,
  gy1: number,
): Record<string, string> => {
  const next = { ...baseMap };
  const segment = gridCellsAlongSegment(gx0, gy0, gx1, gy1);
  for (let i = 0; i < segment.length; i++) {
    const gx = segment[i][0];
    const gy = segment[i][1];
    if (gx < 0 || gx >= gridWidth || gy < 0 || gy >= gridHeight) continue;
    next[`${gx},${gy}`] = selectedColor;
  }
  return next;
};

/** canvas fillText 中英文自动换行（按宽度拆行） */
const wrapTextForCanvas = (ctx: any, text: string, maxWidth: number): string[] => {
  const t = (text || '').trim();
  if (!t) return [];
  const lines: string[] = [];
  let line = '';
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
};

const normalizeCellsToTarget = (
  sourceCells: number[][],
  sourceWidth: number,
  sourceHeight: number,
): number[][] => {
  if (sourceWidth === TARGET_WIDTH && sourceHeight === TARGET_HEIGHT) {
    return sourceCells.map((row) => row.slice(0, TARGET_WIDTH));
  }

  const normalized: number[][] = [];
  for (let y = 0; y < TARGET_HEIGHT; y++) {
    const sourceY = Math.min(sourceHeight - 1, Math.floor((y * sourceHeight) / TARGET_HEIGHT));
    const row: number[] = [];
    for (let x = 0; x < TARGET_WIDTH; x++) {
      const sourceX = Math.min(sourceWidth - 1, Math.floor((x * sourceWidth) / TARGET_WIDTH));
      const value = sourceCells[sourceY]?.[sourceX];
      row.push(typeof value === 'number' ? value : 0);
    }
    normalized.push(row);
  }
  return normalized;
};

const imageList: ImageItem[] = [
  { name: '1rose', data: roseImageData as RoseData },
  { name: '2heart', data: heartImageData as RoseData },
  { name: '3tree', data: treeImageData as RoseData },
  { name: '4star', data: starImageData as RoseData },
  { name: '5sunflower', data: sunflowerImageData as RoseData },
  { name: '6planet', data: planetImageData as RoseData },
];

/** 内部名如 1rose → 展示用 Rose（去前导数字，首字母大写） */
const toScriptDisplayTitle = (internalName: string): string => {
  const word = internalName.replace(/^\d+/, '').trim();
  if (!word) return internalName;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
};

const pickRandomWesternQuote = (): string => {
  if (!westernQuotesZh.length) return '';
  const i = Math.floor(Math.random() * westernQuotesZh.length);
  return westernQuotesZh[i];
};

Page({
  data: {
    imageNames: imageList.map((item) => item.name),
    currentImageIndex: 0,
    currentImageName: imageList[0].name,
    imageTitleEnglish: toScriptDisplayTitle(imageList[0].name),
    colors: [] as string[],
    selectedColor: '#000000',
    colorName: [] as string[],
    colorIndexes: [] as (number | string)[],
    gridWidth: 0,
    gridHeight: 0,
    cellSize: 0,
    offsetX: 0,
    offsetY: 0,
    colorMap: {} as Record<string, string>,
    palette: [] as string[],
    cells: [] as number[][],
    quote: '',
    canvasWidth: 0,
    canvasHeight: 0,
    sparkleVisible: false,
    sparkleX: 0,
    sparkleY: 0,
    fireworkParticles: [] as FireworkParticle[],
    meteorVisible: false,
    meteorX: 0,
    meteorY: 0,
    showActions: true,
    completionCelebrationPlayed: false,
    celebrationSparkle: false,
    celebrationMeteor: false,
    celebrationFirework: false,
    showNumbers: true,
  },

  canvasContext: null as any,
  canvasNode: null as any,
  exportCanvasNode: null as any,
  sparkleTimer: null as ReturnType<typeof setTimeout> | null,
  fireworkTimer: null as ReturnType<typeof setTimeout> | null,
  paintStrokeActive: false,
  paintLastGx: 0,
  paintLastGy: 0,
  strokeColorMap: null as Record<string, string> | null,
  imageProgressMap: {} as Record<string, { colorMap: Record<string, string>, celebrationPlayed: boolean }>,

  onLoad(options?: any) {
    wx.showShareMenu({
      withShareTicket: true,
      menus: ['shareAppMessage', 'shareTimeline'],  // 两者必须都开启
      success() {
        console.log('开启分享菜单成功');
      },
      fail(err) {
        console.error('开启分享菜单失败', err);
      },
    });

    // 处理分享进入的情况
    let startIndex = 0;
    if (options && options.index) {
      const idx = parseInt(options.index, 10);
      if (!isNaN(idx) && idx >= 0 && idx < imageList.length) {
        startIndex = idx;
      }
    }

    this.loadImageByIndex(startIndex);
    setTimeout(() => {
      this.initCanvas();
    }, 100);
  },
  onShareTimeline() {
    try {
      const finalImagePath = this.composeExportImage();
      return {
        title: `我正在填色：${this.data.imageTitleEnglish}，快来一起玩吧！`, // 朋友圈显示的标题
        imageUrl: finalImagePath,                           // 分享大图
        query: `index=${this.data.currentImageIndex}`,      // 别人点开后跳转的参数
      };
    } catch (err) {
      console.error('生成分享图片失败', err);
      return {
        title: `我正在填色：${this.data.imageTitleEnglish}`,
      };
    }
  },
  async onShareAppMessage() {
    try {
      const imagePath = await this.composeExportImage();
      return {
        title: `我正在填色：${this.data.imageTitleEnglish}，邀你一起创作！`,
        path: `/pages/index/index?index=${this.data.currentImageIndex}`, // 分享当前页面并带上索引
        imageUrl: imagePath,
      };
    } catch (err) {
      console.error('生成分享图片失败', err);
      return {
        title: '分享 DIY 填色',
        path: `/pages/index/index`,
      };
    }
  },
  getCurrentImageData(index?: number): RoseData {
    const targetIndex = typeof index === 'number' ? index : this.data.currentImageIndex;
    return imageList[targetIndex].data;
  },

  loadImageByIndex(index: number) {
    // 1. 保存当前图片的进度
    const oldIndex = this.data.currentImageIndex;
    const oldName = imageList[oldIndex].name;
    this.imageProgressMap[oldName] = {
      colorMap: { ...this.data.colorMap },
      celebrationPlayed: this.data.completionCelebrationPlayed,
    };

    const imageItem = imageList[index];
    const imageData = imageItem.data;
    const allColors = fillTo8(imageData.colors, basePalette);
    const allColorNames = fillTo8(imageData.colorName, ['黑色', '白色', '蓝色', '橙色', '紫色', '棕色', '青色', '浅绿']);
    const allColorIndexes = fillTo8(
      imageData.colorIndexes.map((item) => item.toString()),
      ['', '', '', '', '', '', '', ''],
    );

    // 2. 检查是否有新图片的存档
    const savedProgress = this.imageProgressMap[imageItem.name];

    this.setData({
      currentImageIndex: index,
      currentImageName: imageItem.name,
      imageTitleEnglish: toScriptDisplayTitle(imageItem.name),
      quote: pickRandomWesternQuote(),
      colors: allColors,
      selectedColor: allColors[0],
      colorName: allColorNames,
      colorIndexes: allColorIndexes,
      gridWidth: TARGET_WIDTH,
      gridHeight: TARGET_HEIGHT,
      palette: imageData.palette,
      cells: normalizeCellsToTarget(
        imageData.cells,
        imageData.width_cell,
        imageData.height_cell,
      ),
      showActions: true,
      sparkleVisible: false,
      fireworkParticles: [],
      meteorVisible: false,
      completionCelebrationPlayed: savedProgress ? savedProgress.celebrationPlayed : false,
      celebrationSparkle: false,
      celebrationMeteor: false,
      celebrationFirework: false,
      showNumbers: true,
    }, () => {
      // 布局已固定，直接计算即可
      this.initLayout();
    });

    // 3. 恢复进度或初始化新图片的 colorMap
    if (savedProgress) {
      this.setData({
        colorMap: savedProgress.colorMap,
      });
    } else {
      this.initColorMap(TARGET_WIDTH, TARGET_HEIGHT);
    }

    this.paintStrokeActive = false;
    this.strokeColorMap = null;
    if (this.canvasContext) {
      this.drawCanvas();
    }
  },

  prevImage() {
    const nextIndex = (this.data.currentImageIndex - 1 + imageList.length) % imageList.length;
    this.loadImageByIndex(nextIndex);
  },

  nextImage() {
    const nextIndex = (this.data.currentImageIndex + 1) % imageList.length;
    this.loadImageByIndex(nextIndex);
  },

  initLayout() {
    const gridW = TARGET_WIDTH;
    const gridH = TARGET_HEIGHT;

    const query = wx.createSelectorQuery().in(this);
    query.select('.main-content').boundingClientRect();

    query.exec((res) => {
      if (!res[0]) return;
      
      const sysInfo = wx.getSystemInfoSync();
      const windowWidth = sysInfo.windowWidth;

      const mainContentH = res[0].height;
      // 使用固定高度计算：140rpx 换算为 px
      const headerH_px = (140 * windowWidth) / 750;

      // 画布最大可用高度 = 容器高度 - 固定头部高度 - 少量余量
      let maxCanvasHeight = mainContentH - headerH_px - 10; 
      maxCanvasHeight = Math.max(100, maxCanvasHeight);

      const maxCanvasWidth = Math.max(80, windowWidth - 24);

      const cellFromWidth = maxCanvasWidth / gridW;
      const cellFromHeight = maxCanvasHeight / gridH;
      
      // 严格按照比例缩放
      const cellSize = Math.floor(Math.min(cellFromWidth, cellFromHeight) * 10) / 10;

      const canvasWidth = Math.ceil(gridW * cellSize);
      const canvasHeight = Math.ceil(gridH * cellSize);

      this.setData(
        {
          canvasWidth,
          canvasHeight,
          cellSize: canvasWidth / gridW,
          offsetX: (windowWidth - canvasWidth) / 2,
          offsetY: 5, // 稍微上移一点
        },
        () => {
          this.initCanvas();
        },
      );
    });
  },

  initColorMap(gridWidth: number, gridHeight: number) {
    const colorMap: Record<string, string> = {};
    for (let y = 0; y < gridHeight; y++) {
      for (let x = 0; x < gridWidth; x++) {
        colorMap[`${x},${y}`] = '#ffffff';
      }
    }

    this.setData({
      colorMap,
    });
  },

  initCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query.select('#gameCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res[0]) return;
        
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        const { canvasWidth, canvasHeight } = this.data;
        console.log('canvas width is ', canvasWidth);
        console.log('canvas height is ', canvasHeight);
        // 设置canvas实际大小
        const dpr = wx.getSystemInfoSync().pixelRatio;
        canvas.width = canvasWidth * dpr;
        canvas.height = canvasHeight * dpr;
        ctx.scale(dpr, dpr);
        this.canvasNode = canvas;
        this.canvasContext = ctx;
        this.drawCanvas();
      });
  },

  drawCanvas() {
    const ctx = this.canvasContext;
    if (!ctx) return;

    const { gridWidth, gridHeight, cellSize, colorMap, cells, canvasWidth, canvasHeight, showNumbers } = this.data;

    // 清空画布
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    // 绘制网格和颜色
    for (let y = 0; y < gridHeight; y++) {
      for (let x = 0; x < gridWidth; x++) {
        const key = `${x},${y}`;
        const color = colorMap[key] || '#ffffff';
        const cellValue = cells[y]?.[x] || 0;
        
        const drawX = x * cellSize;
        const drawY = y * cellSize;
        
        ctx.fillStyle = color;
        ctx.fillRect(drawX, drawY, cellSize, cellSize);
        
        // 绘制网格线
        ctx.strokeStyle = '#ccc';
        ctx.lineWidth = 1;
        ctx.strokeRect(drawX, drawY, cellSize, cellSize);
        
        if (showNumbers && cellValue > 0) {
          ctx.fillStyle = '#666';
          ctx.font = `${cellSize * 0.6}px Arial`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cellValue.toString(), drawX + cellSize / 2, drawY + cellSize / 2);
        }
      }
    }
  },

  makeFireworkParticles(centerX: number, centerY: number, celebration = false): FireworkParticle[] {
    const particles: FireworkParticle[] = [];
    const symbols = ['✨', '✦', '✺', '✹', '★', '✴', '❋', '✳'];
    const count = celebration ? 22 : 8;
    const radiusCap = Math.min(centerX, centerY, 160) * (celebration ? 1.05 : 0.45);
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (celebration ? (Math.random() - 0.5) * 0.4 : 0);
      const distance = celebration
        ? 42 + Math.random() * Math.max(80, radiusCap)
        : 26 + Math.random() * 38;
      const offsetX = Math.cos(angle) * distance;
      const offsetY = Math.sin(angle) * distance;
      const size = celebration
        ? 52 + Math.floor(Math.random() * 56)
        : 20 + Math.floor(Math.random() * 24);
      const delay = celebration ? i * 22 : i * 30;
      particles.push({
        id: Date.now() + i + Math.random(),
        symbol: symbols[i % symbols.length],
        style: `left:${centerX}px;top:${centerY}px;--dx:${offsetX}px;--dy:${offsetY}px;--size:${size}rpx;animation-delay:${delay}ms;`,
      });
    }
    return particles;
  },

  touchToGridClamped(x: number, y: number): { gx: number; gy: number } {
    const { cellSize, gridWidth, gridHeight } = this.data;
    const gx = Math.max(0, Math.min(gridWidth - 1, Math.floor(x / cellSize)));
    const gy = Math.max(0, Math.min(gridHeight - 1, Math.floor(y / cellSize)));
    return { gx, gy };
  },

  commitColorMapUpdate(newColorMap: Record<string, string>) {
    const { cells, gridWidth, gridHeight, canvasWidth, canvasHeight, completionCelebrationPlayed } = this.data;
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    
    const isCompleted = areAllNumberedCellsFilled(newColorMap, cells, gridWidth, gridHeight);
    const shouldCelebrate = !completionCelebrationPlayed && hasNumberedCells(cells, gridWidth, gridHeight) && isCompleted;

    const patch: Record<string, any> = {
      colorMap: newColorMap,
    };

    if (shouldCelebrate) {
      patch.completionCelebrationPlayed = true;
      patch.celebrationSparkle = true;
      patch.celebrationMeteor = true;
      patch.celebrationFirework = true;
      patch.sparkleVisible = true;
      patch.sparkleX = cx;
      patch.sparkleY = cy;
      
      // 生成更多且分批的烟花粒子
      const burst1 = this.makeFireworkParticles(cx, cy, true);
      const burst2 = this.makeFireworkParticles(cx - 40, cy - 30, true);
      const burst3 = this.makeFireworkParticles(cx + 40, cy - 50, true);
      patch.fireworkParticles = [...burst1, ...burst2, ...burst3];
      
      patch.meteorVisible = true;
      patch.meteorX = cx - 80;
      patch.meteorY = cy - 60;
    }

    this.setData(patch, () => {
      this.drawCanvas();
    });

    if (shouldCelebrate) {
      if (this.sparkleTimer) clearTimeout(this.sparkleTimer);
      if (this.fireworkTimer) clearTimeout(this.fireworkTimer);
      
      this.sparkleTimer = setTimeout(() => {
        this.setData({
          sparkleVisible: false,
          meteorVisible: false,
          celebrationSparkle: false,
          celebrationMeteor: false,
        });
      }, 2000); // 延长显示时间
      
      this.fireworkTimer = setTimeout(() => {
        this.setData({
          fireworkParticles: [],
          celebrationFirework: false,
        });
      }, 2500);
    }
  },

  handleCanvasTouchStart(e: any) {
    const touch = e.touches[0];
    const { gridWidth, gridHeight, cells, selectedColor } = this.data;
    const { gx, gy } = this.touchToGridClamped(touch.x, touch.y);

    if (gx >= 0 && gx < gridWidth && gy >= 0 && gy < gridHeight) {
      this.paintStrokeActive = true;
      this.paintLastGx = gx;
      this.paintLastGy = gy;

      this.strokeColorMap = applyStrokeToColorMap(
        { ...this.data.colorMap },
        cells,
        gridWidth,
        gridHeight,
        selectedColor,
        gx,
        gy,
        gx,
        gy,
      );
      this.commitColorMapUpdate(this.strokeColorMap);
    } else {
      this.paintStrokeActive = false;
    }
  },

  handleCanvasTouchMove(e: any) {
    if (!this.paintStrokeActive || !e.touches?.length) return;

    const touch = e.touches[0];
    const { gridWidth, gridHeight, cells, selectedColor } = this.data;
    const { gx, gy } = this.touchToGridClamped(touch.x, touch.y);

    if (gx === this.paintLastGx && gy === this.paintLastGy) return;

    const baseMap = this.strokeColorMap || this.data.colorMap;
    this.strokeColorMap = applyStrokeToColorMap(
      baseMap,
      cells,
      gridWidth,
      gridHeight,
      selectedColor,
      this.paintLastGx,
      this.paintLastGy,
      gx,
      gy,
    );
    this.paintLastGx = gx;
    this.paintLastGy = gy;
    this.commitColorMapUpdate(this.strokeColorMap);
  },

  handleCanvasTouchEnd() {
    this.paintStrokeActive = false;
    this.strokeColorMap = null;
  },

  handleColorSelect(e: any) {
    const color = e.currentTarget.dataset.color;
    this.setData({
      selectedColor: color,
    });
  },

  toggleNumbers() {
    this.setData({
      showNumbers: !this.data.showNumbers,
    }, () => {
      this.drawCanvas();
    });
  },

  saveImageToAlbum() {
    // 先检查授权
    wx.getSetting({
      success: (res) => {
        // 如果未授权
        if (!res.authSetting['scope.writePhotosAlbum']) {
          // 请求授权
          wx.authorize({
            scope: 'scope.writePhotosAlbum',
            success: () => {
              // 授权成功，开始保存图片
              this.startSaveImage();
            },
            fail: () => {
              // 授权失败，引导用户去设置页手动开启
              wx.showModal({
                title: '提示',
                content: '您已拒绝相册权限，无法保存图片，请前往设置开启',
                confirmText: '去设置',
                success: (modalRes) => {
                  if (modalRes.confirm) {
                    wx.openSetting();
                  }
                },
              });
            },
          });
        } else {
          // 已有授权，直接保存
          this.startSaveImage();
        }
      },
    });
  },
  async startSaveImage() {
    try {
      const finalImagePath = await this.composeExportImage();
      // 保存到相册
      await wx.saveImageToPhotosAlbum({ filePath: finalImagePath });
      wx.showToast({ title: '已保存到相册', icon: 'success' });
    } catch (err) {
      wx.showToast({ title: '生成图片失败', icon: 'none' });
    }
  },

  async shareToTimeline() {
      try {
        const finalImagePath = await this.composeExportImage();
        // 直接弹出分享图片菜单（朋友圈入口在菜单里）
        wx.showShareImageMenu({
          path: finalImagePath,
          needShowEntrance: true,
          success: () => {
            // 可选：提示分享成功
          },
          fail: (err) => {
            wx.showToast({ title: '分享失败', icon: 'none' });
          },
        });
      } catch (err) {
        wx.showToast({ title: '准备图片失败', icon: 'none' });
      }
    },
  // 新增方法：合成最终带装饰的图片，返回临时路径 Promise
composeExportImage(): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!this.canvasNode) {
      wx.showToast({ title: '画布未就绪', icon: 'none' });
      reject(new Error('canvas not ready'));
      return;
    }

    // 第一步：把主 canvas 转为临时图片
    wx.canvasToTempFilePath({
      canvas: this.canvasNode,
      success: (snap) => {
        const gridPath = snap.tempFilePath;
        wx.createSelectorQuery()
          .in(this)
          .select('#exportCanvas')
          .fields({ node: true, size: true })
          .exec((execRes) => {
            const canvas = execRes[0]?.node as any;
            if (!canvas) {
              reject(new Error('exportCanvas not found'));
              return;
            }

            const ctx = canvas.getContext('2d');
            const dpr = wx.getSystemInfoSync().pixelRatio || 1;
            const { canvasWidth: gw, canvasHeight: gh, imageTitleEnglish, quote } = this.data;

            // 尺寸计算：调整为更接近屏幕显示的比例
            const SIDE = 32;
            const TITLE_BLOCK = 48; // 缩小标题块高度
            const TITLE_TO_QUOTE_GAP = 4;
            const QUOTE_FONT = 14; // 缩小引言字体
            const QUOTE_LINE_H = Math.round(QUOTE_FONT * 1.45);
            const QUOTE_TOP_PAD = 4;
            const QUOTE_BOTTOM_GAP = 12;
            const FRAME = 10;

            const textMaxW = gw + FRAME * 2 - 8;
            ctx.font = `${QUOTE_FONT}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif`;
            const quoteLines = wrapTextForCanvas(ctx, quote, textMaxW);
            const quoteBlockH =
              quoteLines.length > 0
                ? QUOTE_TOP_PAD + quoteLines.length * QUOTE_LINE_H + QUOTE_BOTTOM_GAP
                : 0;

            const outW = SIDE * 2 + FRAME * 2 + gw;
            const outH =
              SIDE +
              TITLE_BLOCK +
              TITLE_TO_QUOTE_GAP +
              quoteBlockH +
              FRAME * 2 +
              gh +
              SIDE;

            canvas.width = outW * dpr;
            canvas.height = outH * dpr;
            ctx.scale(dpr, dpr);

            // 绘制背景、边框、标题、引言
            ctx.fillStyle = '#f5f0ff';
            ctx.fillRect(0, 0, outW, outH);
            ctx.strokeStyle = '#c9b3de';
            ctx.lineWidth = 2;
            ctx.strokeRect(6, 6, outW - 12, outH - 12);

            ctx.fillStyle = '#4a2f6b';
            ctx.font = `italic ${Math.round(TITLE_BLOCK * 0.42)}px Georgia, "Times New Roman", serif`; // 缩小标题字体倍数
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(imageTitleEnglish, outW / 2, SIDE + TITLE_BLOCK / 2);

            let yAfterTitle = SIDE + TITLE_BLOCK + TITLE_TO_QUOTE_GAP;
            if (quoteLines.length > 0) {
              ctx.fillStyle = '#5c4a72';
              ctx.font = `${QUOTE_FONT}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'top';
              let qy = yAfterTitle + QUOTE_TOP_PAD;
              for (let i = 0; i < quoteLines.length; i++) {
                ctx.fillText(quoteLines[i], outW / 2, qy);
                qy += QUOTE_LINE_H;
              }
              yAfterTitle = yAfterTitle + quoteBlockH;
            }

            const gx = SIDE + FRAME;
            const gy = yAfterTitle + FRAME;

            // 把之前的网格图画到合成画布上
            const img = canvas.createImage();
            img.onload = () => {
              ctx.drawImage(img, gx, gy, gw, gh);
              ctx.strokeStyle = '#8e6bad';
              ctx.lineWidth = 8;
              ctx.strokeRect(gx - 4, gy - 4, gw + 8, gh + 8);

              // 将最终的合成画布导出为临时文件
              wx.canvasToTempFilePath(
                {
                  canvas,
                  success: (out) => {
                    resolve(out.tempFilePath);
                  },
                  fail: (err) => {
                    reject(err);
                  },
                },
                this,
              );
            };
            img.onerror = () => {
              reject(new Error('load grid image failed'));
            };
            img.src = gridPath;
          });
      },
      fail: (err) => {
        reject(err);
      },
    }, this);
  });
},

});