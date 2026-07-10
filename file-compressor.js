(() => {
  const fileInput = document.getElementById("fileInput");
  const dropZone = document.getElementById("dropZone");
  const taskList = document.getElementById("taskList");
  const taskTemplate = document.getElementById("taskTemplate");
  const emptyList = document.getElementById("emptyList");
  const summaryBar = document.getElementById("summaryBar");
  const taskCount = document.getElementById("taskCount");
  const summaryCount = document.getElementById("summaryCount");
  const summaryOriginal = document.getElementById("summaryOriginal");
  const summarySaving = document.getElementById("summarySaving");
  const oneClickButton = document.getElementById("oneClickButton");
  const downloadAllButton = document.getElementById("downloadAllButton");
  const clearButton = document.getElementById("clearButton");
  const presetList = document.getElementById("presetList");
  const advancedToggle = document.getElementById("advancedToggle");
  const advancedSettings = document.getElementById("advancedSettings");
  const qualityRange = document.getElementById("qualityRange");
  const qualityOutput = document.getElementById("qualityOutput");
  const estimatedSizeOutput = document.getElementById("estimatedSizeOutput");
  const toastStack = document.getElementById("toastStack");
  const runtimeNotice = document.getElementById("runtimeNotice");
  const copyLaunchCommand = document.getElementById("copyLaunchCommand");

  const tasks = new Map();
  let preset = "balanced";
  let taskId = 0;
  let processing = false;
  let ffmpeg = null;
  let ffmpegLoading = null;

  const presetConfig = {
    clear: { quality: 88, max: 2560, estimate: 0.22 },
    balanced: { quality: 78, max: 1920, estimate: 0.42 },
    small: { quality: 58, max: 1280, estimate: 0.63 }
  };

  const gifPresetConfig = {
    clear: { fps: 20, maxWidth: 1600, colors: 224, dither: 3, estimate: 0.18 },
    balanced: { fps: 15, maxWidth: 1200, colors: 160, dither: 4, estimate: 0.38 },
    small: { fps: 10, maxWidth: 900, colors: 96, dither: 5, estimate: 0.56 }
  };

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
    const units = ["B", "KB", "MB", "GB"];
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const value = bytes / 1024 ** index;
    return `${value.toFixed(index === 0 ? 0 : value >= 10 ? 1 : 2)} ${units[index]}`;
  }

  function extensionOf(name) {
    return (name.split(".").pop() || "FILE").toUpperCase();
  }

  function classify(file) {
    const ext = extensionOf(file.name).toLowerCase();
    if (file.type.startsWith("image/") || ["jpg", "jpeg", "png", "webp", "gif"].includes(ext)) return "image";
    if (file.type.startsWith("video/") || ["mp4", "mov", "webm", "mkv", "avi"].includes(ext)) return "video";
    if (["pdf", "ppt", "pptx"].includes(ext) || file.type.includes("pdf") || file.type.includes("presentation") || file.type.includes("powerpoint")) return "document";
    return "unknown";
  }

  function engineReady(task) {
    if (task.ext === "GIF") return location.protocol !== "file:" && Boolean(window.FFmpegWASM?.FFmpeg);
    if (task.kind === "image") return true;
    if (task.kind === "video") return location.protocol !== "file:" && Boolean(window.FFmpegWASM?.FFmpeg);
    if (task.ext === "PDF") return Boolean(window.PDFLib?.PDFDocument);
    if (task.ext === "PPTX") return Boolean(window.JSZip);
    return false;
  }

  function pendingLabel(task) {
    if ((task.kind === "video" || task.ext === "GIF") && location.protocol === "file:") return "需本地服务";
    if (task.ext === "PPT") return "需转换 PPTX";
    if (task.ext === "GIF") return "GIF 内核不可用";
    return "模块加载失败";
  }

  function showToast(message) {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    toastStack.append(toast);
    setTimeout(() => toast.remove(), 3200);
  }

  function addFiles(fileList) {
    const files = [...fileList];
    let accepted = 0;
    files.forEach((file) => {
      const kind = classify(file);
      if (kind === "unknown") return;
      const id = `task-${++taskId}`;
      const task = { id, file, kind, ext: extensionOf(file.name), status: "waiting", result: null, resultUrl: "" };
      tasks.set(id, task);
      renderTask(task);
      accepted += 1;
    });
    fileInput.value = "";
    updateSummary();
    if (accepted) showToast(`已添加 ${accepted} 个文件`);
    if (accepted !== files.length) showToast("已忽略暂不支持的文件格式");
  }

  function renderTask(task) {
    const fragment = taskTemplate.content.cloneNode(true);
    const item = fragment.querySelector(".task-item");
    item.dataset.id = task.id;
    item.dataset.kind = task.kind;
    const icon = item.querySelector(".file-icon");
    icon.classList.add(task.kind);
    icon.querySelector("b").textContent = task.ext.slice(0, 4);
    item.querySelector(".file-info strong").textContent = task.file.name;
    item.querySelector(".file-info > span").textContent = `${formatBytes(task.file.size)} · ${task.ext}`;
    const chip = item.querySelector(".status-chip");
    chip.textContent = engineReady(task) ? "等待处理" : pendingLabel(task);
    if (!engineReady(task)) chip.classList.add("pending-engine");
    item.querySelector(".result-info strong").textContent = "—";
    item.querySelector(".result-info span").textContent = engineReady(task) ? "预计可压缩" : "暂不可处理";
    item.querySelector(".remove-button").addEventListener("click", () => removeTask(task.id));
    taskList.append(fragment);
  }

  function removeTask(id) {
    const task = tasks.get(id);
    if (!task || processing) return;
    if (task.resultUrl) URL.revokeObjectURL(task.resultUrl);
    tasks.delete(id);
    taskList.querySelector(`[data-id="${id}"]`)?.remove();
    updateSummary();
  }

  function clearTasks() {
    if (processing) return;
    tasks.forEach((task) => task.resultUrl && URL.revokeObjectURL(task.resultUrl));
    tasks.clear();
    taskList.innerHTML = "";
    updateSummary();
  }

  function estimateCompressedSize(task) {
    const quality = Number(qualityRange.value) / 100;
    let ratio = 1;
    if (task.ext === "GIF") ratio = 1 - gifPresetConfig[preset].estimate;
    else if (task.kind === "image") ratio = .08 + quality * quality * .5;
    else if (task.kind === "video") ratio = 1 - presetConfig[preset].estimate;
    else if (task.ext === "PPTX") ratio = .42 + quality * .38;
    else if (task.ext === "PDF") ratio = .9;
    return task.file.size * Math.min(1, Math.max(.08, ratio));
  }

  function updateSummary() {
    const list = [...tasks.values()];
    const total = list.reduce((sum, task) => sum + task.file.size, 0);
    const ready = list.filter(engineReady);
    const hasResult = list.some((task) => task.result);
    const originalReady = ready.reduce((sum, task) => sum + task.file.size, 0);
    const resultReady = ready.reduce((sum, task) => sum + (task.result?.size || task.file.size), 0);
    const saving = originalReady ? Math.max(0, 1 - resultReady / originalReady) : 0;
    const estimatedTotal = list.reduce((sum, task) => sum + estimateCompressedSize(task), 0);
    const estimatedSaving = total ? Math.max(0, 1 - estimatedTotal / total) : 0;
    taskCount.textContent = list.length;
    summaryCount.textContent = `${list.length} 个`;
    summaryOriginal.textContent = formatBytes(total);
    summarySaving.textContent = hasResult ? `${Math.round(saving * 100)}%` : ready.length ? `约 ${Math.round(estimatedSaving * 100)}%` : "待接入";
    estimatedSizeOutput.textContent = list.length ? `约 ${formatBytes(estimatedTotal)}` : "添加文件后显示";
    emptyList.hidden = list.length > 0;
    summaryBar.hidden = list.length === 0;
    clearButton.disabled = processing || list.length === 0;
    oneClickButton.disabled = processing || ready.length === 0;
    oneClickButton.querySelector("span").textContent = processing ? "正在压缩…" : "一键压缩";
    downloadAllButton.disabled = processing || !list.some((task) => task.result);
  }

  function setPreset(nextPreset) {
    preset = nextPreset;
    presetList.querySelectorAll("button").forEach((button) => button.classList.toggle("active", button.dataset.preset === preset));
    const config = presetConfig[preset];
    qualityRange.value = config.quality;
    qualityOutput.value = `${config.quality}%`;
    updateSummary();
  }

  async function decodeImage(file) {
    if ("createImageBitmap" in window) return createImageBitmap(file);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("浏览器无法生成压缩文件")), type, quality);
    });
  }

  async function compressImageBlob(source, mime, onProgress = () => {}) {
    const image = await decodeImage(source);
    onProgress(28);
    const sourceWidth = image.naturalWidth || image.width;
    const sourceHeight = image.naturalHeight || image.height;
    const max = presetConfig[preset].max;
    const scale = max > 0 ? Math.min(1, max / Math.max(sourceWidth, sourceHeight)) : 1;
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: mime !== "image/jpeg" });
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);
    if (typeof image.close === "function") image.close();
    onProgress(68);
    const quality = Number(qualityRange.value) / 100;
    let blob;
    if (mime === "image/png" && window.UPNG?.encode) {
      const pixels = context.getImageData(0, 0, width, height).data;
      const colors = quality >= .9 ? 0 : Math.max(32, Math.round(32 + quality * 224));
      const encoded = window.UPNG.encode([pixels.buffer], width, height, colors);
      blob = new Blob([encoded], { type: "image/png" });
    } else {
      blob = await canvasToBlob(canvas, mime, quality);
    }
    onProgress(92);
    return blob.size < source.size ? blob : source;
  }

  async function compressImage(task, onProgress) {
    const mime = task.file.type === "image/webp" ? "image/webp" : task.file.type === "image/png" ? "image/png" : "image/jpeg";
    return compressImageBlob(task.file, mime, onProgress);
  }

  async function compressPdf(task, onProgress) {
    onProgress(12);
    const source = new Uint8Array(await task.file.arrayBuffer());
    const pdf = await window.PDFLib.PDFDocument.load(source, {
      ignoreEncryption: false,
      updateMetadata: false
    });
    onProgress(58);
    const bytes = await pdf.save({
      useObjectStreams: true,
      addDefaultPage: false,
      updateFieldAppearances: false,
      objectsPerTick: 35
    });
    onProgress(94);
    const result = new Blob([bytes], { type: "application/pdf" });
    return result.size < task.file.size ? result : task.file;
  }

  async function compressPptx(task, onProgress) {
    onProgress(6);
    const zip = await window.JSZip.loadAsync(await task.file.arrayBuffer());
    const media = Object.values(zip.files).filter((entry) => !entry.dir && /^ppt\/media\/.*\.(jpe?g|png|webp)$/i.test(entry.name));
    for (let index = 0; index < media.length; index += 1) {
      const entry = media[index];
      const ext = entry.name.split(".").pop().toLowerCase();
      const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
      const source = new Blob([await entry.async("uint8array")], { type: mime });
      try {
        const result = await compressImageBlob(source, mime);
        if (result.size < source.size) zip.file(entry.name, await result.arrayBuffer());
      } catch (error) {
        console.warn(`跳过无法解析的演示文稿图片：${entry.name}`, error);
      }
      onProgress(12 + Math.round(((index + 1) / Math.max(1, media.length)) * 66));
    }
    const result = await zip.generateAsync({
      type: "blob",
      mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      compression: "DEFLATE",
      compressionOptions: { level: 9 }
    }, (metadata) => onProgress(78 + Math.round(metadata.percent * .2)));
    return result.size < task.file.size ? result : task.file;
  }

  async function getFfmpeg() {
    if (ffmpeg?.loaded) return ffmpeg;
    if (ffmpegLoading) return ffmpegLoading;
    ffmpegLoading = (async () => {
      ffmpeg = new window.FFmpegWASM.FFmpeg();
      const coreURL = new URL("vendor/ffmpeg-core.js", document.baseURI).href;
      const runtimeConfig = window.MaterialCloudConfig;
      const wasmURL = runtimeConfig?.supabaseUrl && runtimeConfig?.runtimeBucket
        ? `${runtimeConfig.supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${runtimeConfig.runtimeBucket}/ffmpeg-core.wasm`
        : new URL("vendor/ffmpeg-core.wasm", document.baseURI).href;
      await ffmpeg.load({ coreURL, wasmURL });
      return ffmpeg;
    })();
    try {
      return await ffmpegLoading;
    } finally {
      ffmpegLoading = null;
    }
  }

  async function compressVideo(task, onProgress) {
    onProgress(3);
    const engine = await getFfmpeg();
    const inputName = `input-${task.id}.${task.ext.toLowerCase()}`;
    const outputName = `output-${task.id}.mp4`;
    const config = preset === "clear"
      ? { crf: "23", audio: "160k", height: 2160 }
      : preset === "small"
        ? { crf: "31", audio: "96k", height: 720 }
        : { crf: "27", audio: "128k", height: 1080 };
    const progressHandler = ({ progress }) => onProgress(8 + Math.round(Math.max(0, Math.min(1, progress)) * 86));
    engine.on("progress", progressHandler);
    try {
      await engine.writeFile(inputName, new Uint8Array(await task.file.arrayBuffer()));
      const code = await engine.exec([
        "-i", inputName,
        "-vf", `scale=-2:min(ih\\,${config.height})`,
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-crf", config.crf,
        "-c:a", "aac",
        "-b:a", config.audio,
        "-movflags", "+faststart",
        outputName
      ]);
      if (code !== 0) throw new Error(`视频编码失败，代码 ${code}`);
      const bytes = await engine.readFile(outputName);
      onProgress(97);
      const result = new Blob([bytes], { type: "video/mp4" });
      if (result.size < task.file.size) {
        task.outputExtension = ".mp4";
        return result;
      }
      task.outputExtension = "";
      return task.file;
    } finally {
      engine.off("progress", progressHandler);
      await engine.deleteFile(inputName).catch(() => {});
      await engine.deleteFile(outputName).catch(() => {});
    }
  }

  async function compressGif(task, onProgress) {
    onProgress(3);
    const engine = await getFfmpeg();
    const inputName = `input-${task.id}.gif`;
    const outputName = `output-${task.id}.gif`;
    const config = gifPresetConfig[preset];
    const filter = [
      `[0:v]fps=${config.fps},scale='min(${config.maxWidth},iw)':-2:flags=lanczos,split[s0][s1]`,
      `[s0]palettegen=max_colors=${config.colors}:stats_mode=diff[p]`,
      `[s1][p]paletteuse=dither=bayer:bayer_scale=${config.dither}:diff_mode=rectangle`
    ].join(";");
    const progressHandler = ({ progress }) => onProgress(8 + Math.round(Math.max(0, Math.min(1, progress)) * 86));
    engine.on("progress", progressHandler);
    try {
      await engine.writeFile(inputName, new Uint8Array(await task.file.arrayBuffer()));
      const code = await engine.exec([
        "-i", inputName,
        "-filter_complex", filter,
        "-loop", "0",
        outputName
      ]);
      if (code !== 0) throw new Error(`GIF 编码失败，代码 ${code}`);
      const bytes = await engine.readFile(outputName);
      onProgress(97);
      const result = new Blob([bytes], { type: "image/gif" });
      if (result.size < task.file.size) {
        task.outputExtension = ".gif";
        return result;
      }
      task.outputExtension = "";
      return task.file;
    } finally {
      engine.off("progress", progressHandler);
      await engine.deleteFile(inputName).catch(() => {});
      await engine.deleteFile(outputName).catch(() => {});
    }
  }

  function compressTask(task, onProgress) {
    if (task.ext === "GIF") return compressGif(task, onProgress);
    if (task.kind === "image") return compressImage(task, onProgress);
    if (task.kind === "video") return compressVideo(task, onProgress);
    if (task.ext === "PDF") return compressPdf(task, onProgress);
    if (task.ext === "PPTX") return compressPptx(task, onProgress);
    throw new Error("暂不支持此文件格式");
  }

  function outputName(task) {
    const dot = task.file.name.lastIndexOf(".");
    const base = dot > 0 ? task.file.name.slice(0, dot) : task.file.name;
    const extension = task.outputExtension || (dot > 0 ? task.file.name.slice(dot) : `.${task.ext.toLowerCase()}`);
    return `${base}-compressed${extension}`;
  }

  function updateTaskUI(task, status, progress = 0) {
    const item = taskList.querySelector(`[data-id="${task.id}"]`);
    if (!item) return;
    const chip = item.querySelector(".status-chip");
    const bar = item.querySelector(".progress");
    chip.className = "status-chip";
    chip.textContent = status;
    bar.classList.toggle("active", progress > 0 && progress < 100);
    bar.querySelector("i").style.width = `${progress}%`;
  }

  async function processTasks() {
    if (processing || !tasks.size) return;
    const ready = [...tasks.values()].filter(engineReady);
    if (!ready.length) {
      const ffmpegBlocked = [...tasks.values()].some((task) => (task.kind === "video" || task.ext === "GIF") && location.protocol === "file:");
      showToast(ffmpegBlocked ? "视频与 GIF 请通过 localhost 或正式网站打开后处理" : "当前文件格式暂时无法在浏览器中处理");
      return;
    }
    processing = true;
    updateSummary();
    for (const task of ready) {
      try {
        if (task.resultUrl) URL.revokeObjectURL(task.resultUrl);
        updateTaskUI(task, "处理中", 5);
        const result = await compressTask(task, (value) => updateTaskUI(task, (task.kind === "video" || task.ext === "GIF") && value < 8 ? "加载内核" : "处理中", value));
        task.result = result;
        task.resultUrl = URL.createObjectURL(result);
        task.status = "done";
        const item = taskList.querySelector(`[data-id="${task.id}"]`);
        const ratio = Math.max(0, Math.round((1 - result.size / task.file.size) * 100));
        item.querySelector(".result-info strong").textContent = formatBytes(result.size);
        item.querySelector(".result-info span").textContent = ratio ? `节省 ${ratio}%` : "已是较优体积";
        const download = item.querySelector(".download-button");
        download.href = task.resultUrl;
        download.download = outputName(task);
        download.hidden = false;
        updateTaskUI(task, ratio ? "压缩完成" : "无需压缩", 100);
        item.querySelector(".status-chip").classList.add("done");
      } catch (error) {
        task.status = "error";
        updateTaskUI(task, "处理失败", 0);
        console.error(error);
      }
      updateSummary();
    }
    processing = false;
    updateSummary();
    showToast("本地文件处理已完成");
  }

  function triggerDownload(url, name) {
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
  }

  async function downloadAllResults() {
    const completed = [...tasks.values()].filter((task) => task.result && task.resultUrl);
    if (!completed.length) {
      showToast("请先完成压缩");
      return;
    }
    if (completed.length === 1) {
      triggerDownload(completed[0].resultUrl, outputName(completed[0]));
      return;
    }
    downloadAllButton.disabled = true;
    downloadAllButton.querySelector("span").textContent = "正在打包…";
    try {
      const zip = new window.JSZip();
      for (let index = 0; index < completed.length; index += 1) {
        const task = completed[index];
        const name = outputName(task);
        const uniqueName = completed.filter((item) => outputName(item) === name).length > 1 ? `${index + 1}-${name}` : name;
        zip.file(uniqueName, await task.result.arrayBuffer());
      }
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
      const url = URL.createObjectURL(blob);
      triggerDownload(url, "轻压-全部文件.zip");
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      showToast(`已打包 ${completed.length} 个文件`);
    } catch (error) {
      console.error(error);
      showToast("打包失败，请使用文件右侧的单独下载按钮");
    } finally {
      downloadAllButton.querySelector("span").textContent = "全部下载";
      updateSummary();
    }
  }

  ["dragenter", "dragover"].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("dragging");
  }));
  ["dragleave", "drop"].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("dragging");
  }));
  dropZone.addEventListener("drop", (event) => addFiles(event.dataTransfer.files));
  fileInput.addEventListener("change", () => addFiles(fileInput.files));
  clearButton.addEventListener("click", clearTasks);
  oneClickButton.addEventListener("click", processTasks);
  downloadAllButton.addEventListener("click", downloadAllResults);
  presetList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-preset]");
    if (button) setPreset(button.dataset.preset);
  });
  advancedToggle.addEventListener("click", () => {
    const open = advancedToggle.getAttribute("aria-expanded") === "true";
    advancedToggle.setAttribute("aria-expanded", String(!open));
    advancedSettings.hidden = open;
  });
  qualityRange.addEventListener("input", () => {
    qualityOutput.value = `${qualityRange.value}%`;
    updateSummary();
  });
  if (location.protocol === "file:") {
    runtimeNotice.hidden = false;
    copyLaunchCommand.addEventListener("click", async () => {
      const folder = decodeURIComponent(location.pathname).replace(/\/[^/]*$/, "").replace(/'/g, "'\\''");
      const command = `cd '${folder}' && python3 -m http.server 8765`;
      try {
        await navigator.clipboard.writeText(command);
        showToast("启动命令已复制；运行后访问 localhost:8765/compressor.html");
      } catch (error) {
        showToast("请在此文件夹运行：python3 -m http.server 8765");
      }
    });
  }

  setPreset("balanced");
  updateSummary();
})();
