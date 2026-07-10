(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const state = {
    source: null,
    cuts: [],
    history: [],
    historyIndex: -1,
    scale: 1,
    zoomFactor: 1,
    addMode: false,
    mode: "height",
    ratio: "1:1",
    format: "image/jpeg",
    excluded: new Set(),
    customNames: new Map(),
    includeManifest: true,
    exportCancelled: false
  };

  const refs = {
    fileInput: $("#fileInput"), uploadCard: $("#uploadCard"), sourceImage: $("#sourceImage"),
    sourceName: $("#sourceName"), sourceMeta: $("#sourceMeta"), sourceBadge: $("#sourceBadge"),
    imageViewport: $("#imageViewport"), imageBoard: $("#imageBoard"), cutLayer: $("#cutLayer"),
    sliceOverlay: $("#sliceOverlay"), addCutCursor: $("#addCutCursor"),
    fixedHeight: $("#fixedHeight"), sliceCount: $("#sliceCount"), outputWidth: $("#outputWidth"),
    targetSize: $("#targetSize"), qualityRange: $("#qualityRange"), qualityValue: $("#qualityValue"),
    preventUpscale: $("#preventUpscale"), namePrefix: $("#namePrefix"), separator: $("#separator"),
    startNumber: $("#startNumber"), digits: $("#digits"), namePreview: $("#namePreview"),
    canvasStatus: $("#canvasStatus"),
    topExportCount: $("#topExportCount"), exportSubtext: $("#exportSubtext"),
    estimatedSize: $("#estimatedSize"), savingText: $("#savingText"), savingBar: $("#savingBar"),
    undoButton: $("#undoButton"), redoButton: $("#redoButton"), zoomText: $("#zoomText"),
    addCutButton: $("#addCutButton"), exportOverlay: $("#exportOverlay"),
    progressNumber: $("#progressNumber"), progressTitle: $("#progressTitle"),
    progressDetail: $("#progressDetail"), modalProgressBar: $("#modalProgressBar")
  };

  function makeDemoImage() {
    const canvas = document.createElement("canvas");
    canvas.width = 920;
    canvas.height = 3600;
    const ctx = canvas.getContext("2d");
    const colors = ["#f4f0ff", "#ffe9dd", "#e8f8f2", "#eef2ff", "#fff3d9", "#f5eaff"];
    const titles = ["把灵感切成刚好的尺寸", "一次导入，自由分段", "清晰与体积之间不必二选一", "每一张都有自己的名字", "预览确认，再放心导出", "你的图片，只留在你的浏览器"];
    const subtitles = ["LONG IMAGE · SMART SLICES", "DRAG · ADJUST · PREVIEW", "RESIZE · COMPRESS · COMPARE", "BATCH NAME · KEEP ORDER", "PNG · JPG · WEBP · ZIP", "PRIVATE BY DEFAULT"];

    ctx.fillStyle = "#f7f5ef";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < 6; i++) {
      const y = i * 600;
      ctx.fillStyle = colors[i];
      ctx.fillRect(0, y, 920, 600);

      ctx.fillStyle = "rgba(255,255,255,.58)";
      ctx.beginPath();
      ctx.arc(780 - i * 22, y + 95 + i * 8, 150 + i * 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = i === 1 || i === 5 ? "#2b2536" : "#342c45";
      ctx.font = "700 14px Arial";
      ctx.letterSpacing = "2px";
      ctx.fillText(subtitles[i], 72, y + 105);

      ctx.font = "700 44px Arial, sans-serif";
      const title = titles[i];
      if (title.length > 14) {
        ctx.fillText(title.slice(0, 14), 72, y + 190);
        ctx.fillText(title.slice(14), 72, y + 248);
      } else {
        ctx.fillText(title, 72, y + 210);
      }

      ctx.fillStyle = "rgba(52,44,69,.62)";
      ctx.font = "18px Arial";
      ctx.fillText("让长图处理变成一件轻松、准确、可控的小事。", 72, y + 310);

      ctx.fillStyle = i % 2 ? "#7357f6" : "#17191f";
      roundRect(ctx, 72, y + 370, 178, 54, 14);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "700 16px Arial";
      ctx.fillText(i === 5 ? "本地安全处理" : "开始处理图片", 98, y + 404);

      drawMiniCard(ctx, 615, y + 225, 210, 246, i);
      ctx.fillStyle = "rgba(52,44,69,.16)";
      ctx.font = "700 72px Arial";
      ctx.fillText(String(i + 1).padStart(2, "0"), 72, y + 545);
    }

    return canvas.toDataURL("image/png");
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawMiniCard(ctx, x, y, w, h, index) {
    ctx.save();
    ctx.shadowColor = "rgba(38,31,55,.16)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = "rgba(255,255,255,.92)";
    roundRect(ctx, x, y, w, h, 22);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = ["#7357f6", "#ff8c68", "#20b98d"][index % 3];
    roundRect(ctx, x + 20, y + 20, w - 40, 105, 14);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.82)";
    for (let j = 0; j < 3; j++) {
      roundRect(ctx, x + 40, y + 44 + j * 22, 115 - j * 15, 8, 4);
      ctx.fill();
    }
    ctx.fillStyle = "#34303d";
    roundRect(ctx, x + 20, y + 150, 132, 10, 5);
    ctx.fill();
    ctx.fillStyle = "#d8d9df";
    roundRect(ctx, x + 20, y + 175, 168, 7, 4);
    ctx.fill();
    roundRect(ctx, x + 20, y + 193, 122, 7, 4);
    ctx.fill();
  }

  async function loadImage(src, info) {
    const image = new Image();
    image.decoding = "async";
    image.src = src;
    await image.decode();

    if (state.source?.url?.startsWith("blob:")) URL.revokeObjectURL(state.source.url);
    state.source = {
      image,
      url: src,
      width: image.naturalWidth,
      height: image.naturalHeight,
      name: info.name,
      size: info.size || 0,
      type: info.type || "image/png",
      demo: Boolean(info.demo)
    };
    refs.sourceImage.src = src;
    refs.sourceName.textContent = info.name;
    refs.sourceBadge.textContent = extensionFor(info.type || "image/png").toUpperCase();
    refs.sourceMeta.textContent = `${image.naturalWidth} × ${image.naturalHeight} px${info.demo ? " · 演示素材" : ` · ${formatBytes(info.size)}`}`;
    refs.outputWidth.value = image.naturalWidth;
    refs.namePrefix.value = stripExtension(info.name);
    refs.fixedHeight.value = Math.max(200, Math.round(image.naturalHeight / 6 / 50) * 50);
    refs.sliceCount.value = 6;
    state.excluded.clear();
    state.customNames.clear();
    state.zoomFactor = 1;
    setCuts(generateFixedCuts(Number(refs.fixedHeight.value)), true);
    requestAnimationFrame(() => fitImage());
    updateEverything();
    toast(info.demo ? "已载入演示长图，可以直接体验" : "图片已导入，开始设置切割位置吧");
  }

  function handleFile(file) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      toast("暂不支持该格式，请选择 PNG、JPG 或 WEBP");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      toast("图片超过 100 MB，请压缩后再试");
      return;
    }
    const url = URL.createObjectURL(file);
    loadImage(url, { name: file.name, size: file.size, type: file.type }).catch(() => {
      URL.revokeObjectURL(url);
      toast("图片无法读取，文件可能已经损坏");
    });
  }

  function generateFixedCuts(height) {
    const result = [];
    if (!state.source || !Number.isFinite(height) || height < 20) return result;
    for (let y = height; y < state.source.height; y += height) result.push(Math.round(y));
    return result;
  }

  function generateCountCuts(count) {
    count = Math.max(2, Math.min(50, Math.round(count || 2)));
    return Array.from({ length: count - 1 }, (_, i) => Math.round(state.source.height * (i + 1) / count));
  }

  function generateRatioCuts(ratio) {
    const [rw, rh] = ratio.split(":").map(Number);
    return generateFixedCuts(Math.round(state.source.width * rh / rw));
  }

  function setCuts(cuts, resetHistory = false) {
    const minGap = 20;
    const normalized = [...new Set(cuts.map(Math.round))]
      .filter(y => y >= minGap && y <= state.source.height - minGap)
      .sort((a, b) => a - b)
      .filter((y, index, arr) => index === 0 || y - arr[index - 1] >= minGap);
    state.cuts = normalized;
    if (resetHistory) {
      state.history = [normalized.slice()];
      state.historyIndex = 0;
    } else {
      state.history = state.history.slice(0, state.historyIndex + 1);
      state.history.push(normalized.slice());
      state.historyIndex++;
    }
    state.excluded.clear();
    state.customNames.clear();
    updateEverything();
  }

  function getSlices() {
    if (!state.source) return [];
    const bounds = [0, ...state.cuts, state.source.height];
    return bounds.slice(0, -1).map((start, index) => ({ index, start, end: bounds[index + 1], height: bounds[index + 1] - start }));
  }

  function fitImage() {
    if (!state.source) return;
    const available = Math.max(260, refs.imageViewport.clientWidth - 70);
    state.scale = Math.min(1, available / state.source.width) * state.zoomFactor;
    renderBoard();
  }

  function renderBoard() {
    if (!state.source) return;
    refs.imageBoard.style.width = `${Math.round(state.source.width * state.scale)}px`;
    refs.imageBoard.style.height = `${Math.round(state.source.height * state.scale)}px`;
    refs.zoomText.textContent = state.zoomFactor === 1 ? "适应" : `${Math.round(state.zoomFactor * 100)}%`;
    renderCuts();
    renderZones();
  }

  function renderZones() {
    const slices = getSlices();
    refs.sliceOverlay.innerHTML = slices.map((slice, i) => `
      <div class="slice-zone" style="top:${slice.start * state.scale}px;height:${slice.height * state.scale}px">
        <span>${String(i + 1).padStart(2, "0")}</span>
      </div>`).join("");
  }

  function renderCuts() {
    refs.cutLayer.innerHTML = "";
    state.cuts.forEach((y, index) => {
      const line = document.createElement("div");
      line.className = "cut-line";
      line.style.top = `${y * state.scale}px`;
      line.dataset.index = index;
      line.innerHTML = `<div class="cut-label"><span>${y} px</span><button type="button" title="删除这条切割线" aria-label="删除这条切割线">×</button></div>`;
      const deleteButton = line.querySelector("button");
      deleteButton.addEventListener("pointerdown", event => event.stopPropagation());
      deleteButton.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        const cuts = state.cuts.slice();
        cuts.splice(index, 1);
        setCuts(cuts);
      });
      line.addEventListener("pointerdown", event => {
        if (event.target.closest("button")) return;
        startDraggingCut(event, index, line);
      });
      refs.cutLayer.appendChild(line);
    });
  }

  function startDraggingCut(event, index, line) {
    event.preventDefault();
    event.stopPropagation();
    line.setPointerCapture(event.pointerId);
    line.classList.add("dragging");
    const originalCuts = state.cuts.slice();
    let latestY = state.cuts[index];

    const move = e => {
      const rect = refs.imageBoard.getBoundingClientRect();
      const prev = index === 0 ? 20 : state.cuts[index - 1] + 20;
      const next = index === state.cuts.length - 1 ? state.source.height - 20 : state.cuts[index + 1] - 20;
      latestY = Math.max(prev, Math.min(next, Math.round((e.clientY - rect.top) / state.scale)));
      state.cuts[index] = latestY;
      line.style.top = `${latestY * state.scale}px`;
      line.querySelector("span").textContent = `${latestY} px`;
      renderZones();
    };

    const end = () => {
      line.classList.remove("dragging");
      line.removeEventListener("pointermove", move);
      line.removeEventListener("pointerup", end);
      line.removeEventListener("pointercancel", cancel);
      state.cuts = originalCuts;
      const updated = originalCuts.slice();
      updated[index] = latestY;
      setCuts(updated);
    };

    const cancel = () => {
      state.cuts = originalCuts;
      line.classList.remove("dragging");
      renderBoard();
    };
    line.addEventListener("pointermove", move);
    line.addEventListener("pointerup", end);
    line.addEventListener("pointercancel", cancel);
  }

  function updateEverything() {
    if (!state.source) return;
    renderBoard();
    updateSummaries();
    updateNamingPreview();
    refs.undoButton.disabled = state.historyIndex <= 0;
    refs.redoButton.disabled = state.historyIndex >= state.history.length - 1;
  }

  function updateSummaries() {
    const slices = getSlices();
    const selected = slices.filter(s => !state.excluded.has(s.index)).length;
    if (refs.canvasStatus) refs.canvasStatus.textContent = `已生成 ${slices.length} 张切片`;
    if (refs.topExportCount) refs.topExportCount.textContent = selected;
    refs.exportSubtext.textContent = `${selected} 张 · ZIP 压缩包`;
    const baseSize = state.source.size || state.source.width * state.source.height * .75;
    const widthRatio = effectiveOutputWidth() / state.source.width;
    const quality = state.format === "image/png" ? .88 : Number(refs.qualityRange.value) / 100;
    const formatFactor = state.format === "image/png" ? 1.25 : state.format === "image/webp" ? .55 : .72;
    const selectedRatio = slices.length ? selected / slices.length : 0;
    const estimate = baseSize * widthRatio * widthRatio * quality * formatFactor * selectedRatio;
    refs.estimatedSize.textContent = formatBytes(estimate);
    const saving = Math.max(0, Math.min(92, Math.round((1 - estimate / Math.max(1, baseSize * selectedRatio)) * 100)));
    refs.savingText.textContent = state.source.demo ? `预计导出 ${selected} 张图片` : `预计比原图节省 ${saving}%`;
    refs.savingBar.style.width = `${Math.max(8, saving)}%`;
  }

  function updateNamingPreview() {
    refs.namePreview.textContent = fileNameFor(0, true);
  }

  function fileNameFor(index, preview) {
    const ext = extensionFor(state.format);
    if (!preview && state.customNames.has(index)) return `${state.customNames.get(index)}.${ext}`;
    const prefix = sanitizeName(refs.namePrefix.value.trim()) || "切片";
    const start = Number(refs.startNumber.value) || 0;
    const digits = Number(refs.digits.value) || 1;
    const number = String(start + index).padStart(digits, "0");
    return `${prefix}${refs.separator.value}${number}.${ext}`;
  }

  function effectiveOutputWidth() {
    if (!state.source) return 0;
    let width = Math.max(1, Number(refs.outputWidth.value) || state.source.width);
    if (refs.preventUpscale.checked) width = Math.min(width, state.source.width);
    return Math.round(width);
  }

  async function sliceToBlob(slice) {
    const width = effectiveOutputWidth();
    const height = Math.max(1, Math.round(slice.height * width / state.source.width));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: state.format !== "image/jpeg" });
    if (state.format === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(state.source.image, 0, slice.start, state.source.width, slice.height, 0, 0, width, height);

    const requestedQuality = Number(refs.qualityRange.value) / 100;
    const targetBytes = Math.max(0, Number(refs.targetSize.value) || 0) * 1024;
    if (targetBytes && state.format !== "image/png") {
      let low = .08, high = requestedQuality, best = null;
      for (let i = 0; i < 7; i++) {
        const quality = (low + high) / 2;
        const blob = await canvasToBlob(canvas, state.format, quality);
        if (blob.size <= targetBytes) { best = blob; low = quality; } else { high = quality; }
      }
      return best || canvasToBlob(canvas, state.format, .08);
    }
    return canvasToBlob(canvas, state.format, requestedQuality);
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("图片生成失败")), type, quality));
  }

  async function downloadOne(slice) {
    try {
      const blob = await sliceToBlob(slice);
      triggerDownload(blob, fileNameFor(slice.index, false));
      toast(`已生成 ${fileNameFor(slice.index, false)}`);
    } catch (error) {
      toast("这张切片生成失败，请降低输出尺寸后重试");
    }
  }

  async function exportSelected() {
    const selected = getSlices().filter(slice => !state.excluded.has(slice.index));
    if (!selected.length) {
      toast("请至少选择一张切片");
      return;
    }
    state.exportCancelled = false;
    refs.exportOverlay.hidden = false;
    refs.progressTitle.textContent = "正在生成切片";
    const files = [];
    try {
      for (let i = 0; i < selected.length; i++) {
        if (state.exportCancelled) throw new Error("cancelled");
        const slice = selected[i];
        updateExportProgress(i / (selected.length + 1), `正在处理第 ${i + 1} / ${selected.length} 张`);
        const blob = await sliceToBlob(slice);
        files.push({ name: fileNameFor(slice.index, false), data: new Uint8Array(await blob.arrayBuffer()) });
        await new Promise(resolve => setTimeout(resolve, 0));
      }

      if (state.includeManifest) {
        const manifest = {
          createdAt: new Date().toISOString(),
          source: { name: state.source.name, width: state.source.width, height: state.source.height },
          output: { format: extensionFor(state.format), width: effectiveOutputWidth(), quality: Number(refs.qualityRange.value) },
          slices: selected.map(slice => ({ file: fileNameFor(slice.index, false), order: slice.index + 1, yStart: slice.start, yEnd: slice.end, height: slice.height }))
        };
        files.push({ name: "manifest.json", data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
      }

      refs.progressTitle.textContent = "正在打包文件";
      updateExportProgress(.94, "生成 ZIP 压缩包…");
      const zipBlob = createZip(files);
      updateExportProgress(1, "导出完成");
      await new Promise(resolve => setTimeout(resolve, 260));
      triggerDownload(zipBlob, `${sanitizeName(refs.namePrefix.value) || "长图"}_切片.zip`);
      refs.exportOverlay.hidden = true;
      toast(`已导出 ${selected.length} 张切片`);
    } catch (error) {
      refs.exportOverlay.hidden = true;
      if (error.message !== "cancelled") toast("导出失败，请降低图片尺寸后重试");
    }
  }

  function updateExportProgress(value, detail) {
    const percent = Math.round(value * 100);
    refs.progressNumber.textContent = `${percent}%`;
    refs.progressDetail.textContent = detail;
    refs.modalProgressBar.style.width = `${percent}%`;
  }

  function createZip(files) {
    const chunks = [];
    const central = [];
    let offset = 0;
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
    const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

    for (const file of files) {
      const name = new TextEncoder().encode(file.name);
      const crc = crc32(file.data);
      const local = new Uint8Array(30 + name.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, file.data.length, true);
      lv.setUint32(22, file.data.length, true);
      lv.setUint16(26, name.length, true);
      lv.setUint16(28, 0, true);
      local.set(name, 30);
      chunks.push(local, file.data);

      const header = new Uint8Array(46 + name.length);
      const cv = new DataView(header.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, file.data.length, true);
      cv.setUint32(24, file.data.length, true);
      cv.setUint16(28, name.length, true);
      cv.setUint32(42, offset, true);
      header.set(name, 46);
      central.push(header);
      offset += local.length + file.data.length;
    }

    const centralSize = central.reduce((sum, item) => sum + item.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    return new Blob([...chunks, ...central, eocd], { type: "application/zip" });
  }

  const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function triggerDownload(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function extensionFor(type) {
    return type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  }

  function formatBytes(bytes) {
    if (!bytes) return "0 KB";
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  function stripExtension(name) { return name.replace(/\.[^.]+$/, ""); }
  function sanitizeName(name) { return name.replace(/[\\/:*?"<>|]/g, "").trim(); }
  function escapeHtml(text) { return text.replace(/[&<>"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char])); }

  function toast(message) {
    const item = document.createElement("div");
    item.className = "toast";
    item.textContent = message;
    $("#toastStack").appendChild(item);
    setTimeout(() => item.remove(), 3200);
  }

  function bindEvents() {
    refs.fileInput.addEventListener("change", event => handleFile(event.target.files[0]));
    $("#replaceButton")?.addEventListener("click", () => refs.fileInput.click());
    ["dragenter", "dragover"].forEach(type => refs.uploadCard.addEventListener(type, event => { event.preventDefault(); refs.uploadCard.classList.add("dragging"); }));
    ["dragleave", "drop"].forEach(type => refs.uploadCard.addEventListener(type, event => { event.preventDefault(); refs.uploadCard.classList.remove("dragging"); }));
    refs.uploadCard.addEventListener("drop", event => handleFile(event.dataTransfer.files[0]));
    document.addEventListener("paste", event => {
      const file = [...event.clipboardData.items].find(item => item.type.startsWith("image/"))?.getAsFile();
      if (file) handleFile(file);
    });

    $("#modeTabs").addEventListener("click", event => {
      const button = event.target.closest("button[data-mode]");
      if (!button) return;
      state.mode = button.dataset.mode;
      $$("#modeTabs button").forEach(b => b.classList.toggle("active", b === button));
      $$(".mode-panel").forEach(panel => panel.classList.toggle("active", panel.dataset.panel === state.mode));
    });
    $$("[data-height]").forEach(button => button.addEventListener("click", () => {
      refs.fixedHeight.value = button.dataset.height;
      $$("[data-height]").forEach(b => b.classList.toggle("active", b === button));
    }));
    $$("[data-ratio]").forEach(button => button.addEventListener("click", () => {
      state.ratio = button.dataset.ratio;
      $$("[data-ratio]").forEach(b => b.classList.toggle("active", b === button));
    }));
    $("#generateCutsButton").addEventListener("click", () => {
      const cuts = state.mode === "count" ? generateCountCuts(Number(refs.sliceCount.value)) : state.mode === "ratio" ? generateRatioCuts(state.ratio) : generateFixedCuts(Number(refs.fixedHeight.value));
      setCuts(cuts);
      toast(`已重新生成 ${cuts.length + 1} 张切片`);
    });

    refs.addCutButton.addEventListener("click", () => {
      state.addMode = !state.addMode;
      refs.addCutButton.classList.toggle("active", state.addMode);
      refs.imageBoard.classList.toggle("adding", state.addMode);
      refs.addCutButton.innerHTML = state.addMode ? "<span>×</span> 退出添加模式" : "<span>＋</span> 添加切割线";
    });
    refs.imageBoard.addEventListener("mousemove", event => {
      if (!state.addMode) return;
      refs.addCutCursor.style.left = `${event.clientX + 14}px`;
      refs.addCutCursor.style.top = `${event.clientY + 14}px`;
    });
    refs.imageBoard.addEventListener("click", event => {
      if (!state.addMode || event.target.closest(".cut-line")) return;
      const rect = refs.imageBoard.getBoundingClientRect();
      const y = Math.round((event.clientY - rect.top) / state.scale);
      setCuts([...state.cuts, y]);
    });
    $("#clearCutsButton").addEventListener("click", () => { setCuts([]); toast("已清空全部切割线"); });

    refs.undoButton.addEventListener("click", undo);
    refs.redoButton.addEventListener("click", redo);
    $("#resetButton").addEventListener("click", () => {
      refs.fixedHeight.value = Math.max(200, Math.round(state.source.height / 6 / 50) * 50);
      state.zoomFactor = 1;
      setCuts(generateFixedCuts(Number(refs.fixedHeight.value)), true);
      fitImage();
      toast("已恢复默认切图设置");
    });
    $("#zoomIn").addEventListener("click", () => { state.zoomFactor = Math.min(2.5, state.zoomFactor + .15); fitImage(); });
    $("#zoomOut").addEventListener("click", () => { state.zoomFactor = Math.max(.4, state.zoomFactor - .15); fitImage(); });
    $("#fitButton")?.addEventListener("click", () => { state.zoomFactor = 1; fitImage(); });

    $$("#formatGrid button").forEach(button => button.addEventListener("click", () => {
      state.format = button.dataset.format;
      $$("#formatGrid button").forEach(b => b.classList.toggle("active", b === button));
      refs.qualityRange.disabled = state.format === "image/png";
      refs.targetSize.disabled = state.format === "image/png";
      updateEverything();
    }));
    refs.qualityRange.addEventListener("input", () => { refs.qualityValue.textContent = `${refs.qualityRange.value}%`; updateSummaries(); });
    [refs.outputWidth, refs.targetSize, refs.preventUpscale].forEach(input => input.addEventListener("change", updateEverything));
    [refs.namePrefix, refs.separator, refs.startNumber, refs.digits].forEach(input => input.addEventListener("input", updateNamingPreview));

    $("#manifestToggle").addEventListener("click", event => {
      state.includeManifest = !state.includeManifest;
      event.currentTarget.classList.toggle("off", !state.includeManifest);
    });
    [$("#exportButton"), $("#topExportButton")].filter(Boolean).forEach(button => button.addEventListener("click", exportSelected));
    $("#cancelExportButton").addEventListener("click", () => { state.exportCancelled = true; });

    $$("[data-scroll]").forEach(button => button.addEventListener("click", () => {
      document.getElementById(button.dataset.scroll).scrollIntoView({ behavior: "smooth", block: "start" });
      $$(".step").forEach(step => step.classList.toggle("active", step === button));
    }));

    window.addEventListener("resize", () => { clearTimeout(window.__fitTimer); window.__fitTimer = setTimeout(fitImage, 100); });
    document.addEventListener("keydown", event => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        event.shiftKey ? redo() : undo();
      } else if (!typing && event.key === "+") {
        state.zoomFactor = Math.min(2.5, state.zoomFactor + .15); fitImage();
      } else if (!typing && event.key === "-") {
        state.zoomFactor = Math.max(.4, state.zoomFactor - .15); fitImage();
      } else if (!typing && event.key === "0") {
        state.zoomFactor = 1; fitImage();
      } else if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault(); exportSelected();
      }
    });
  }

  function undo() {
    if (state.historyIndex <= 0) return;
    state.historyIndex--;
    state.cuts = state.history[state.historyIndex].slice();
    state.excluded.clear();
    state.customNames.clear();
    updateEverything();
  }

  function redo() {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex++;
    state.cuts = state.history[state.historyIndex].slice();
    state.excluded.clear();
    state.customNames.clear();
    updateEverything();
  }

  bindEvents();
  loadImage(makeDemoImage(), { name: "演示长图.png", type: "image/png", demo: true }).catch(() => toast("演示图片载入失败，请导入本地图片"));
})();
