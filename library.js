const authSession = window.__materialAuthSession || window.MaterialAuth?.getSession();
const isAdminUser = authSession?.role === "admin";
const categories = ["老师照片", "IP形象", "硬件物料", "礼盒包装", "编程元素", "荣誉物料"];
const defaultFolders = {
  老师照片: ["全部", "头像", "课堂", "活动"],
  IP形象: ["全部", "主形象", "表情包", "动作"],
  硬件物料: ["全部", "设备", "展架", "贴纸"],
  礼盒包装: ["全部", "外盒", "内衬", "手提袋"],
  编程元素: ["全部", "图标", "代码块", "背景"],
  荣誉物料: ["全部", "奖杯", "证书", "奖牌"],
};

const storageKey = "material-site-assets";
const foldersKey = "material-site-folders";
const userKey = "material-site-user";
const themeKey = "material-site-theme";
const supportedAssetTypes = ["image/png", "image/jpeg", "image/gif"];
const supportedAssetExtensions = [".png", ".jpg", ".jpeg", ".gif"];
const maxAssetSize = 100 * 1024 * 1024;
const databaseName = "material-site-database";
const databaseStore = "library";
const databaseAssetsKey = "assets";
const cloudMigrationKey = `material-cloud-migrated-${authSession?.username || "guest"}`;

let state = {
  category: categories[0],
  folder: "全部",
  assets: load(storageKey, seedAssets()),
  folders: normalizeFolders(load(foldersKey, defaultFolders)),
};
const cloudReadable = Boolean(window.MaterialCloud?.isReady?.());
const cloudWritable = Boolean(isAdminUser && authSession?.cloud && window.MaterialCloud?.isReady?.());
let folderEditor = null;

const tabs = document.querySelectorAll(".tab");
const categoryTitle = document.querySelector("#categoryTitle");
const categoryIcon = document.querySelector("#categoryIcon");
const folderToolbar = document.querySelector("#folderToolbar");
const fileInput = document.querySelector("#fileInput");
const searchInput = document.querySelector("#searchInput");
const dropZone = document.querySelector("#dropZone");
const gallery = document.querySelector("#gallery");
const emptyState = document.querySelector("#emptyState");
const itemCount = document.querySelector("#itemCount");
const sortButton = document.querySelector("#sortButton");
const sortMenu = document.querySelector("#sortMenu");
const manageButton = document.querySelector("#manageButton");
const bulkActions = document.querySelector("#bulkActions");
const selectedCount = document.querySelector("#selectedCount");
const bulkMoveSelect = document.querySelector("#bulkMoveSelect");
const bulkMoveButton = document.querySelector("#bulkMoveButton");
const bulkDeleteButton = document.querySelector("#bulkDeleteButton");
const bulkCancelButton = document.querySelector("#bulkCancelButton");
const cardTemplate = document.querySelector("#assetCardTemplate");
const deleteModal = document.querySelector("#deleteModal");
const confirmDelete = document.querySelector("#confirmDelete");
const cancelDelete = document.querySelector("#cancelDelete");
const userProfile = document.querySelector("#userProfile");
const userAvatar = document.querySelector("#userAvatar");
const userName = document.querySelector("#userName");
const avatarInput = document.querySelector("#avatarInput");
const accountModal = document.querySelector("#accountModal");
const accountMessage = document.querySelector("#accountMessage");
const confirmAccount = document.querySelector("#confirmAccount");
const cancelAccount = document.querySelector("#cancelAccount");
const folderMenu = document.createElement("div");
folderMenu.className = "folder-menu";
folderMenu.setAttribute("role", "menu");
document.body.append(folderMenu);
const accountMenu = document.createElement("div");
accountMenu.className = "folder-menu account-menu";
accountMenu.setAttribute("role", "menu");
document.body.append(accountMenu);
const statusToast = document.createElement("div");
statusToast.className = "status-toast";
statusToast.setAttribute("role", "status");
statusToast.setAttribute("aria-live", "polite");
document.body.append(statusToast);
let pendingDeleteId = null;
let pendingAccountAction = null;
let modalReturnTarget = null;
let sortMode = "time-desc";
let manageMode = false;
let selectedAssetIds = new Set();
let userState = {
  ...load(userKey, {
    name: authSession?.displayName || "内部用户",
    avatar: "assets/logo.png",
    accountIndex: 0,
  }),
  name: authSession?.displayName || "内部用户",
};
let themeMode = localStorage.getItem(themeKey) || "dark";
const sortLabels = {
  "time-desc": "上传时间最新",
  "time-asc": "上传时间最早",
  "name-asc": "名称 A-Z / 拼音",
  "name-desc": "名称 Z-A / 拼音",
};
const categoryIcons = {
  老师照片: "assets/icons/teacher.svg",
  IP形象: "assets/icons/ip.svg",
  硬件物料: "assets/icons/hardware.svg",
  礼盒包装: "assets/icons/gift.svg",
  编程元素: "assets/icons/code.svg",
  荣誉物料: "assets/icons/trophy.svg",
};
const nameCollator = new Intl.Collator("zh-Hans-CN", {
  numeric: true,
  sensitivity: "base",
});

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch {
    return fallback;
  }
}

function normalizeFolders(value) {
  const source = value && typeof value === "object" ? value : {};
  return categories.reduce((result, category) => {
    const current = Array.isArray(source[category]) ? source[category] : defaultFolders[category];
    result[category] = [...new Set(["全部", ...current.filter((folder) => typeof folder === "string" && folder && folder !== "全部")])];
    return result;
  }, {});
}

function save() {
  try {
    localStorage.setItem(foldersKey, JSON.stringify(state.folders));
  } catch (error) {
    console.warn("文件夹设置暂时无法保存。", error);
  }
  return saveAssetsToDatabase(state.assets);
}

async function syncFolderCreate(category, folder) {
  if (!cloudWritable || folder === "全部") return;
  try {
    await window.MaterialCloud.createFolder(category, folder);
  } catch (error) {
    console.warn("云端文件夹创建失败。", error);
    notify("文件夹已在本地显示，云端同步稍后再试");
  }
}

async function syncFolderRename(category, folder, nextFolder) {
  if (!cloudWritable || folder === "全部") return;
  try {
    await window.MaterialCloud.renameFolder(category, folder, nextFolder);
  } catch (error) {
    console.warn("云端文件夹重命名失败。", error);
    notify("文件夹已在本地重命名，云端同步稍后再试");
  }
}

async function syncFolderDelete(category, folder) {
  if (!cloudWritable || folder === "全部") return;
  try {
    await window.MaterialCloud.deleteFolder(category, folder);
  } catch (error) {
    console.warn("云端文件夹删除失败。", error);
    notify("文件夹已在本地删除，云端同步稍后再试");
  }
}

function saveUser() {
  try {
    localStorage.setItem(userKey, JSON.stringify(userState));
  } catch (error) {
    console.warn("用户设置暂时无法保存。", error);
  }
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("当前浏览器不支持素材数据库。"));
      return;
    }

    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(databaseStore)) {
        database.createObjectStore(databaseStore);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readAssetsFromDatabase() {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(databaseStore, "readonly");
    const request = transaction.objectStore(databaseStore).get(databaseAssetsKey);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
  });
}

async function saveAssetsToDatabase(assets) {
  try {
    const database = await openDatabase();
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(databaseStore, "readwrite");
      transaction.objectStore(databaseStore).put(assets, databaseAssetsKey);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
    localStorage.removeItem(storageKey);
  } catch (error) {
    console.warn("素材暂时无法保存到浏览器数据库。", error);
    notify("素材暂时无法保存，请稍后再试");
  }
}

function notify(message) {
  statusToast.textContent = message;
  statusToast.classList.add("show");
  window.clearTimeout(notify.timer);
  notify.timer = window.setTimeout(() => {
    statusToast.classList.remove("show");
  }, 2200);
}

async function hydrateAssets() {
  let localAssets = state.assets;
  try {
    const storedAssets = await readAssetsFromDatabase();
    if (Array.isArray(storedAssets)) {
      state.assets = storedAssets;
      localAssets = storedAssets;
    } else {
      await saveAssetsToDatabase(state.assets);
    }
  } catch (error) {
    console.warn("素材数据库读取失败，已使用当前缓存数据。", error);
  }

  if (cloudReadable) {
    try {
      const library = await window.MaterialCloud.loadLibrary(categories, defaultFolders);
      state.assets = library.assets;
      state.folders = normalizeFolders(library.folders);
      await migrateLocalAssetsToCloud(localAssets);
      await save();
    } catch (error) {
      console.warn("云端素材读取失败，已继续使用本地缓存。", error);
      notify("云端暂时连接失败，已显示本地缓存");
    }
  }

  render();
}

async function migrateLocalAssetsToCloud(localAssets) {
  if (!cloudWritable || localStorage.getItem(cloudMigrationKey) === "true") return;
  const localFolders = normalizeFolders(
    localAssets.reduce((result, asset) => {
      if (!result[asset.category]) result[asset.category] = ["全部"];
      if (asset.folder && !result[asset.category].includes(asset.folder)) result[asset.category].push(asset.folder);
      return result;
    }, {}),
  );
  for (const category of categories) {
    for (const folder of localFolders[category]) {
      if (folder !== "全部" && !state.folders[category].includes(folder)) {
        state.folders[category].push(folder);
        await syncFolderCreate(category, folder);
      }
    }
  }

  const existingNames = new Set(state.assets.map((asset) => `${asset.category}/${asset.folder}/${asset.name}`));
  const candidates = localAssets.filter((asset) =>
    asset?.src?.startsWith("data:image/") &&
    !asset.src.startsWith("data:image/svg+xml") &&
    !existingNames.has(`${asset.category}/${asset.folder}/${asset.name}`),
  );

  if (!candidates.length) {
    localStorage.setItem(cloudMigrationKey, "true");
    return;
  }

  notify(`正在迁移 ${candidates.length} 个本地素材到云端`);
  const migratedAssets = [];
  for (const localAsset of candidates) {
    try {
      const file = dataUrlToFile(localAsset.src, localAsset.name, localAsset.type);
      const asset = {
        ...localAsset,
        id: crypto.randomUUID(),
        temporary: false,
      };
      migratedAssets.push(await window.MaterialCloud.uploadAsset(file, asset));
    } catch (error) {
      console.warn(`本地素材迁移失败：${localAsset.name}`, error);
    }
  }

  if (migratedAssets.length) {
    state.assets = [...migratedAssets, ...state.assets];
    notify(`${migratedAssets.length} 个本地素材已迁移到云端`);
  }
  localStorage.setItem(cloudMigrationKey, "true");
}

function dataUrlToFile(dataUrl, name, fallbackType = "image/png") {
  const [header, body] = dataUrl.split(",");
  const mimeMatch = header.match(/data:([^;]+)/);
  const mimeType = mimeMatch?.[1] || fallbackType;
  const binary = atob(body || "");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new File([bytes], name, { type: mimeType });
}

function seedAssets() {
  const palette = {
    老师照片: ["#1f4f68", "#d88945"],
    IP形象: ["#8b3f86", "#efc04a"],
    硬件物料: ["#2f6f61", "#93b7a5"],
    礼盒包装: ["#a53131", "#e8bf72"],
    编程元素: ["#26364d", "#5cb7a9"],
    荣誉物料: ["#4a3a1e", "#e2b64c"],
  };

  return categories.flatMap((category) =>
    Array.from({ length: 4 }, (_, index) => {
      const folder = defaultFolders[category][(index % 3) + 1];
      return {
        id: crypto.randomUUID(),
        category,
        folder,
        name: `${category}-${folder}-${index + 1}.png`,
        type: "image/png",
        width: 520,
        height: [680, 440, 760, 560][index % 4],
        createdAt: Date.now() - index * 1000,
        src: makePlaceholder(category, folder, index, palette[category]),
      };
    }),
  );
}

function makePlaceholder(category, folder, index, colors) {
  const width = 520;
  const height = [680, 440, 760, 560][index % 4];
  const label = `${category} / ${folder}`;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="g" x1="0" x2="1" y1="0" y2="1">
          <stop stop-color="${colors[0]}" offset="0"/>
          <stop stop-color="${colors[1]}" offset="1"/>
        </linearGradient>
      </defs>
      <rect width="520" height="${height}" fill="url(#g)"/>
      <circle cx="${110 + index * 40}" cy="${120 + index * 34}" r="78" fill="rgba(255,255,255,.22)"/>
      <rect x="56" y="${height - 156}" width="408" height="92" rx="18" fill="rgba(255,255,255,.20)"/>
      <text x="78" y="${height - 104}" fill="white" font-size="28" font-family="Arial, sans-serif" font-weight="700">${label}</text>
      <text x="78" y="${height - 68}" fill="rgba(255,255,255,.82)" font-size="18" font-family="Arial, sans-serif">示例素材，可替换为上传图片</text>
    </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function switchCategory(category) {
  state.category = category;
  state.folder = "全部";
  folderEditor = null;
  clearSelection();
  hideFolderMenu();
  render();
}

function switchFolder(folder) {
  state.folder = folder;
  folderEditor = null;
  clearSelection();
  hideFolderMenu();
  render();
}

function currentAssets() {
  const keyword = searchInput.value.trim().toLocaleLowerCase("zh-Hans-CN");
  return state.assets.filter((asset) => {
    const categoryMatch = asset.category === state.category;
    const folderMatch = state.folder === "全部" || asset.folder === state.folder;
    const searchableText = [
      asset.name,
      asset.category,
      asset.folder,
      assetFormat(asset),
    ].join(" ").toLocaleLowerCase("zh-Hans-CN");
    const searchMatch = !keyword || searchableText.includes(keyword);
    return categoryMatch && folderMatch && searchMatch;
  });
}

function render() {
  renderTheme();
  renderPermissions();
  tabs.forEach((tab) => {
    const isActive = tab.dataset.category === state.category;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-pressed", `${isActive}`);
  });
  categoryTitle.textContent = state.category;
  categoryIcon.src = categoryIcons[state.category];
  sortButton.textContent = `排序：${sortLabels[sortMode]}`;
  sortMenu.querySelectorAll("button[data-sort]").forEach((button) => {
    button.setAttribute("aria-checked", `${button.dataset.sort === sortMode}`);
  });
  renderUser();
  renderFolders();
  renderGallery();
  renderBulkActions();
}

function renderTheme() {
  document.body.classList.toggle("dark-mode", themeMode === "dark");
}

function renderPermissions() {
  document.body.classList.toggle("read-only-mode", !isAdminUser);
}

function refreshCurrentView() {
  renderGallery();
  requestAnimationFrame(() => {
    gallery.getBoundingClientRect();
    renderGallery();
  });
}

function renderUser() {
  userAvatar.src = userState.avatar;
  userName.textContent = authSession?.displayName || userState.name;
}

function renderFolders() {
  renderFolderToolbar();
}

function renderFolderToolbar() {
  if (!folderToolbar) return;

  folderToolbar.innerHTML = "";
  state.folders[state.category].forEach((folder) => {
    if (folderEditor?.mode === "rename" && folderEditor.folder === folder) {
      folderToolbar.append(createFolderRenameInput(folder));
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "filter-chip";
    button.textContent = folderLabel(folder);
    button.title = folder;
    button.classList.toggle("active", folder === state.folder);
    button.setAttribute("aria-pressed", `${folder === state.folder}`);
    button.addEventListener("click", () => switchFolder(folder));
    button.addEventListener("contextmenu", (event) => showFolderMenu(event, folder));
    folderToolbar.append(button);
  });

  if (folderEditor?.mode === "create") {
    folderToolbar.append(createToolbarFolderForm(folderEditor.folder));
  }

  if (isAdminUser) {
    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.className = "filter-chip folder-toolbar-add";
    addButton.textContent = "+";
    addButton.setAttribute("aria-label", "新建文件夹");
    addButton.title = "新建文件夹";
    addButton.addEventListener("click", () => startChildCreate("全部"));
    folderToolbar.append(addButton);
  }
}

function createToolbarFolderForm(parent) {
  const form = document.createElement("form");
  form.className = "folder-toolbar-form";

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = parent === "全部" ? "文件夹名称" : "子文件夹名称";
  input.maxLength = 24;
  input.setAttribute("aria-label", input.placeholder);

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.textContent = "确定";

  form.append(input, submit);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const nextName = input.value;
    folderEditor = null;
    if (!createFolder(nextName, parent)) render();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    folderEditor = null;
    render();
  });

  requestAnimationFrame(() => input.focus());
  return form;
}

function createFolderRow(className) {
  const row = document.createElement("div");
  row.className = className;
  return row;
}

function appendFolderControl(row, folder) {
  if (folderEditor?.mode === "rename" && folderEditor.folder === folder) {
    row.append(createFolderRenameInput(folder));
  } else {
    row.append(createFolderButton(folder));
  }
}

function appendChildEditor(row, folder) {
  const holder = document.createElement("div");
  holder.className = "folder-child-editor";
  holder.append(createChildFolderForm(folder));
  row.append(holder);
}

function createFolderButton(folder) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "folder-chip";
  button.textContent = folderLabel(folder);
  button.title = folder === "全部" ? "右键创建一级文件夹" : "右键重命名或创建子文件夹";
  button.classList.toggle("active", folder === state.folder);
  button.classList.toggle("ancestor", folder !== "全部" && state.folder.startsWith(`${folder}/`));
  button.addEventListener("click", () => switchFolder(folder));
  button.addEventListener("contextmenu", (event) => showFolderMenu(event, folder));
  return button;
}

function createFolderRenameInput(folder) {
  const input = document.createElement("input");
  input.className = "folder-inline-input";
  input.type = "text";
  input.value = folderLabel(folder);
  input.maxLength = 24;
  input.setAttribute("aria-label", "重命名文件夹");

  const finish = (shouldSave) => {
    if (shouldSave) applyRenameFolder(folder, input.value);
    folderEditor = null;
    render();
  };

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") finish(true);
    if (event.key === "Escape") finish(false);
  });
  input.addEventListener("blur", () => finish(true));

  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });
  return input;
}

function createChildFolderForm(parent) {
  const form = document.createElement("form");
  form.className = "folder-inline-form";

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = "子文件夹名称";
  input.maxLength = 24;
  input.setAttribute("aria-label", "创建子文件夹");

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.textContent = "确定";

  form.append(input, submit);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const nextName = input.value;
    folderEditor = null;
    if (!createFolder(nextName, parent)) render();
  });

  requestAnimationFrame(() => input.focus());
  return form;
}

function getFolderGroups() {
  const folders = state.folders[state.category];
  const rootFolders = folders.filter((folder) => folder === "全部" || parentFolder(folder) === "");
  const trail = state.folder === "全部" ? [] : folderTrail(state.folder);
  const activeParent = trail.length > 1 ? trail.at(-2) : state.folder;
  const children = folders.filter(
    (folder) =>
      folder !== "全部" &&
      parentFolder(folder) === activeParent &&
      !trail.includes(folder),
  );
  const parents = uniqueFolders([...rootFolders, ...trail]);
  return { parents, children };
}

function uniqueFolders(folders) {
  return folders.filter((folder, index) => folders.indexOf(folder) === index);
}

function folderLabel(folder) {
  if (folder === "全部") return folder;
  return folder.split("/").at(-1);
}

function parentFolder(folder) {
  const parts = folder.split("/");
  parts.pop();
  return parts.join("/");
}

function folderTrail(folder) {
  return folder.split("/").map((_, index, parts) => parts.slice(0, index + 1).join("/"));
}

function showFolderMenu(event, folder) {
  event.preventDefault();
  if (!isAdminUser) {
    notify("当前账号没有文件夹管理权限");
    return;
  }
  folderMenu.innerHTML = "";

  if (folder !== "全部") {
    const renameButton = document.createElement("button");
    renameButton.type = "button";
    renameButton.setAttribute("role", "menuitem");
    renameButton.textContent = "重命名";
    renameButton.addEventListener("click", () => startFolderRename(folder));
    folderMenu.append(renameButton);

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.setAttribute("role", "menuitem");
    deleteButton.className = "danger";
    deleteButton.textContent = "删除文件夹";
    deleteButton.addEventListener("click", () => deleteFolder(folder));
    folderMenu.append(deleteButton);
  }

  const childButton = document.createElement("button");
  childButton.type = "button";
  childButton.setAttribute("role", "menuitem");
  childButton.textContent = "创建子文件夹";
  childButton.addEventListener("click", () => startChildCreate(folder));
  folderMenu.append(childButton);

  folderMenu.classList.add("show");
  placeFloatingMenu(folderMenu, event.clientX, event.clientY);
}

function hideFolderMenu() {
  folderMenu.classList.remove("show");
}

function showAccountMenu(event) {
  event.preventDefault();
  accountMenu.innerHTML = "";

  [
    ["avatar", "更换头像"],
    ["logout", "退出登录"],
  ].forEach(([action, label]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "menuitem");
    button.textContent = label;
    button.addEventListener("click", () => openAccountModal(action));
    accountMenu.append(button);
  });

  accountMenu.classList.add("show");
  userProfile.setAttribute("aria-expanded", "true");
  const profileRect = userProfile.getBoundingClientRect();
  const usePointerPosition = event.type === "contextmenu" && event.clientX && event.clientY;
  placeFloatingMenu(
    accountMenu,
    usePointerPosition ? event.clientX : profileRect.right,
    usePointerPosition ? event.clientY : profileRect.bottom + 8,
  );
  accountMenu.querySelector("button")?.focus();
}

function hideAccountMenu() {
  accountMenu.classList.remove("show");
  userProfile.setAttribute("aria-expanded", "false");
}

function placeFloatingMenu(menu, x, y) {
  const margin = 10;
  const rect = menu.getBoundingClientRect();
  const left = Math.min(Math.max(margin, x), window.innerWidth - rect.width - margin);
  const top = Math.min(Math.max(margin, y), window.innerHeight - rect.height - margin);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function openAccountModal(action) {
  modalReturnTarget = userProfile;
  pendingAccountAction = action;
  hideAccountMenu();
  const messages = {
    avatar: "是否确认更换头像？",
    logout: "退出后需要重新登录才能进入素材库，是否确认退出？",
  };
  accountMessage.textContent = messages[action];
  accountModal.classList.add("show");
  accountModal.setAttribute("aria-hidden", "false");
  confirmAccount.focus();
}

function closeAccountModal() {
  pendingAccountAction = null;
  accountModal.classList.remove("show");
  accountModal.setAttribute("aria-hidden", "true");
  restoreModalFocus();
}

function restoreModalFocus() {
  if (modalReturnTarget instanceof HTMLElement && modalReturnTarget.isConnected) {
    modalReturnTarget.focus();
  }
  modalReturnTarget = null;
}

function runAccountAction() {
  if (pendingAccountAction === "avatar") avatarInput.click();
  if (pendingAccountAction === "logout") {
    window.MaterialAuth.signOut();
    window.location.replace("login.html");
    return;
  }
  closeAccountModal();
}

function cleanFolderName(name) {
  return name.trim().replaceAll("/", "-").slice(0, 24);
}

function createFolder(name, parent = state.folder) {
  if (!isAdminUser) return false;
  const folderName = cleanFolderName(name);
  if (!folderName) return false;

  const nextFolder = parent === "全部" || !parent ? folderName : `${parent}/${folderName}`;
  if (state.folders[state.category].includes(nextFolder)) return false;

  state.folders[state.category].push(nextFolder);
  state.folder = nextFolder;
  save();
  syncFolderCreate(state.category, nextFolder);
  render();
  return true;
}

function startChildCreate(parent) {
  if (!isAdminUser) return;
  hideFolderMenu();
  folderEditor = { mode: "create", folder: parent };
  state.folder = parent;
  render();
}

function startFolderRename(folder) {
  if (!isAdminUser) return;
  hideFolderMenu();
  folderEditor = { mode: "rename", folder };
  render();
}

function applyRenameFolder(folder, name) {
  if (!isAdminUser) return;
  const nextName = cleanFolderName(name);
  if (!nextName) return;

  const parent = parentFolder(folder);
  const nextFolder = parent ? `${parent}/${nextName}` : nextName;
  if (nextFolder === folder || state.folders[state.category].includes(nextFolder)) return;

  state.folders[state.category] = state.folders[state.category].map((item) =>
    item === folder || item.startsWith(`${folder}/`)
      ? item.replace(folder, nextFolder)
      : item,
  );
  state.assets = state.assets.map((asset) =>
    asset.category === state.category &&
    (asset.folder === folder || asset.folder.startsWith(`${folder}/`))
      ? { ...asset, folder: asset.folder.replace(folder, nextFolder) }
      : asset,
  );
  if (state.folder === folder || state.folder.startsWith(`${folder}/`)) {
    state.folder = state.folder.replace(folder, nextFolder);
  }
  save();
  syncFolderRename(state.category, folder, nextFolder);
  render();
}

function deleteFolder(folder) {
  if (!isAdminUser) return;
  if (folder === "全部") return;
  hideFolderMenu();
  folderEditor = null;

  state.folders[state.category] = state.folders[state.category].filter(
    (item) => item !== folder && !item.startsWith(`${folder}/`),
  );
  state.assets = state.assets.map((asset) =>
    asset.category === state.category &&
    (asset.folder === folder || asset.folder.startsWith(`${folder}/`))
      ? { ...asset, folder: "" }
      : asset,
  );
  if (state.folder === folder || state.folder.startsWith(`${folder}/`)) {
    state.folder = "全部";
  }
  save();
  syncFolderDelete(state.category, folder);
  render();
}

function renderGallery() {
  const assets = currentAssets().sort(compareAssets);
  const fragment = document.createDocumentFragment();
  const visibleIds = new Set(assets.map((asset) => asset.id));
  selectedAssetIds = new Set([...selectedAssetIds].filter((id) => visibleIds.has(id)));

  itemCount.textContent = `${assets.length} 个素材`;
  emptyState.style.display = assets.length ? "none" : "block";

  assets.forEach((asset) => {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    const selectButton = card.querySelector(".asset-select-toggle");
    const image = card.querySelector("img");
    const title = card.querySelector("h3");
    const meta = card.querySelector("p");
    const download = card.querySelector(".download-link");
    const settings = card.querySelector(".settings-button");
    const badge = card.querySelector(".format-badge");
    const format = assetFormat(asset);
    const isSelected = selectedAssetIds.has(asset.id);

    card.classList.toggle("manage-selectable", manageMode);
    card.classList.toggle("selected", isSelected);
    card.addEventListener("pointermove", updateCardGlow);
    card.addEventListener("pointerleave", resetCardGlow);
    image.src = asset.src;
    image.alt = asset.name;
    image.addEventListener("load", () => updateAssetDimensions(asset, image, meta));
    title.textContent = asset.name;
    title.title = isAdminUser ? "右键修改名称" : asset.name;
    if (isAdminUser) {
      title.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        startRename(title, asset.id);
      });
    }
    meta.textContent = assetMeta(asset);
    badge.textContent = format;
    badge.classList.add(format.toLowerCase());
    if (selectButton) {
      selectButton.hidden = !manageMode;
      selectButton.classList.toggle("selected", isSelected);
      selectButton.setAttribute("aria-pressed", `${isSelected}`);
      selectButton.addEventListener("click", () => toggleAssetSelection(asset.id));
    }
    card.addEventListener("click", (event) => {
      if (!manageMode || event.target.closest("a, button, .asset-actions")) return;
      toggleAssetSelection(asset.id);
    });
    download.href = asset.src;
    download.download = asset.name;
    settings.hidden = !isAdminUser;
    if (isAdminUser) settings.addEventListener("click", () => openDeleteModal(asset.id));
    fragment.append(card);
  });

  gallery.replaceChildren(fragment);
  renderBulkActions();
}

function toggleManageMode(forceMode) {
  if (!isAdminUser) {
    notify("当前账号没有素材管理权限");
    return;
  }
  manageMode = typeof forceMode === "boolean" ? forceMode : !manageMode;
  if (!manageMode) clearSelection();
  renderGallery();
  renderBulkActions();
}

function clearSelection() {
  selectedAssetIds.clear();
}

function toggleAssetSelection(assetId) {
  if (!manageMode) return;
  if (selectedAssetIds.has(assetId)) {
    selectedAssetIds.delete(assetId);
  } else {
    selectedAssetIds.add(assetId);
  }
  renderGallery();
}

function renderBulkActions() {
  if (!manageButton || !bulkActions) return;

  const count = selectedAssetIds.size;
  manageButton.classList.toggle("active", manageMode);
  manageButton.textContent = manageMode ? "完成管理" : "素材管理";
  bulkActions.classList.toggle("show", manageMode);
  selectedCount.textContent = `已选择 ${count} 个素材`;

  const folders = state.folders[state.category].filter(
    (folder) => folder !== "全部" && folder !== state.folder,
  );
  bulkMoveSelect.innerHTML = "";
  folders.forEach((folder) => {
    const option = document.createElement("option");
    option.value = folder;
    option.textContent = folderLabel(folder);
    bulkMoveSelect.append(option);
  });
  bulkMoveSelect.disabled = !folders.length || !count;
  bulkMoveButton.disabled = !folders.length || !count;
  bulkDeleteButton.disabled = !count;
}

async function bulkDeleteSelectedAssets() {
  if (!isAdminUser) return;
  if (!selectedAssetIds.size) return;
  const count = selectedAssetIds.size;
  if (!window.confirm(`是否删除已选择的 ${count} 个素材？`)) return;
  const assetsToDelete = state.assets.filter((asset) => selectedAssetIds.has(asset.id));
  state.assets = state.assets.filter((asset) => !selectedAssetIds.has(asset.id));
  clearSelection();
  save();
  render();

  if (cloudWritable) {
    for (const asset of assetsToDelete) {
      await window.MaterialCloud.deleteAsset(asset).catch((error) => {
        console.warn(`云端素材删除失败：${asset.name}`, error);
      });
    }
  }
}

async function bulkMoveSelectedAssets() {
  if (!isAdminUser) return;
  const targetFolder = bulkMoveSelect?.value;
  if (!selectedAssetIds.size || !targetFolder) return;
  const movedIds = new Set(selectedAssetIds);
  state.assets = state.assets.map((asset) =>
    movedIds.has(asset.id) ? { ...asset, folder: targetFolder } : asset,
  );
  clearSelection();
  save();
  render();

  if (cloudWritable) {
    await Promise.all([...movedIds].map((id) =>
      window.MaterialCloud.updateAsset(id, { folder: targetFolder }).catch((error) => {
        console.warn(`云端素材移动失败：${id}`, error);
      }),
    ));
  }
}

function updateCardGlow(event) {
  const card = event.currentTarget;
  const rect = card.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const centerX = rect.width / 2;
  const centerY = rect.height / 2;
  const dx = x - centerX;
  const dy = y - centerY;
  const scaleX = dx === 0 ? Infinity : centerX / Math.abs(dx);
  const scaleY = dy === 0 ? Infinity : centerY / Math.abs(dy);
  const edge = Math.min(Math.max(1 / Math.min(scaleX, scaleY), 0), 1);
  let angle = Math.atan2(dy, dx) * (180 / Math.PI) + 90;
  if (angle < 0) angle += 360;

  const rotateAmplitude = 8;
  const tiltX = Math.max(Math.min((dy / centerY) * -rotateAmplitude, rotateAmplitude), -rotateAmplitude);
  const tiltY = Math.max(Math.min((dx / centerX) * rotateAmplitude, rotateAmplitude), -rotateAmplitude);

  card.style.setProperty("--edge-proximity", `${(edge * 100).toFixed(3)}`);
  card.style.setProperty("--cursor-angle", `${angle.toFixed(3)}deg`);
  card.style.setProperty("--tilt-x", `${tiltX.toFixed(3)}deg`);
  card.style.setProperty("--tilt-y", `${tiltY.toFixed(3)}deg`);
}

function resetCardGlow(event) {
  const card = event.currentTarget;
  card.style.setProperty("--edge-proximity", "0");
  card.style.setProperty("--tilt-x", "0deg");
  card.style.setProperty("--tilt-y", "0deg");
}

function compareAssets(a, b) {
  if (sortMode === "time-asc") return a.createdAt - b.createdAt;
  if (sortMode === "name-asc") return nameCollator.compare(a.name, b.name);
  if (sortMode === "name-desc") return nameCollator.compare(b.name, a.name);
  return b.createdAt - a.createdAt;
}

function updateAssetDimensions(asset, image, meta) {
  if (!image.naturalWidth || !image.naturalHeight) return;
  if (asset.width === image.naturalWidth && asset.height === image.naturalHeight) return;

  asset.width = image.naturalWidth;
  asset.height = image.naturalHeight;
  meta.textContent = assetMeta(asset);
  if (cloudWritable && asset.cloud) {
    window.MaterialCloud.updateAsset(asset.id, {
      width: asset.width,
      height: asset.height,
    }).catch((error) => console.warn(`云端素材尺寸同步失败：${asset.name}`, error));
  }
  if (!asset.temporary) save();
}

function assetMeta(asset) {
  const format = assetFormat(asset);
  const size = asset.width && asset.height ? ` · ${asset.width}×${asset.height}px` : "";
  const time = asset.createdAt ? ` · ${formatUploadTime(asset.createdAt)}` : "";
  const folder = asset.folder ? `${folderLabel(asset.folder)} · ` : "";
  return `${folder}${format}${size}${time}`;
}

function assetFormat(asset) {
  const format = asset.type.replace("image/", "").toUpperCase();
  return format === "JPEG" ? "JPG" : format;
}

function formatUploadTime(timestamp) {
  const date = new Date(timestamp);
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  const hours = `${date.getHours()}`.padStart(2, "0");
  const minutes = `${date.getMinutes()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day} ${hours}:${minutes}`;
}

function openDeleteModal(assetId) {
  if (!isAdminUser) return;
  modalReturnTarget = document.activeElement;
  pendingDeleteId = assetId;
  deleteModal.classList.add("show");
  deleteModal.setAttribute("aria-hidden", "false");
  confirmDelete.focus();
}

function closeDeleteModal() {
  pendingDeleteId = null;
  deleteModal.classList.remove("show");
  deleteModal.setAttribute("aria-hidden", "true");
  restoreModalFocus();
}

async function deletePendingAsset() {
  if (!isAdminUser) return;
  if (!pendingDeleteId) return;
  const asset = state.assets.find((item) => item.id === pendingDeleteId);
  state.assets = state.assets.filter((item) => item.id !== pendingDeleteId);
  closeDeleteModal();
  refreshCurrentView();
  save();
  if (cloudWritable && asset) {
    try {
      await window.MaterialCloud.deleteAsset(asset);
    } catch (error) {
      console.warn(`云端素材删除失败：${asset.name}`, error);
      notify("素材已在本地删除，云端同步稍后再试");
    }
  }
}

function startRename(title, assetId) {
  if (!isAdminUser) return;
  const asset = state.assets.find((item) => item.id === assetId);
  if (!asset) return;

  const input = document.createElement("input");
  input.className = "rename-input";
  input.type = "text";
  input.value = asset.name;
  input.maxLength = 80;
  input.setAttribute("aria-label", "修改素材名称");
  title.replaceWith(input);
  input.focus();
  input.select();

  const finish = (shouldSave) => {
    const nextName = input.value.trim();
    if (shouldSave && nextName) {
      asset.name = nextName;
      save();
      if (cloudWritable && asset.cloud) {
        window.MaterialCloud.updateAsset(asset.id, { name: nextName })
          .catch((error) => {
            console.warn(`云端素材重命名失败：${asset.name}`, error);
            notify("名称已在本地修改，云端同步稍后再试");
          });
      }
    }
    render();
  };

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") finish(true);
    if (event.key === "Escape") finish(false);
  });
  input.addEventListener("blur", () => finish(true));
}

async function addFiles(files) {
  if (!isAdminUser) {
    notify("当前账号没有上传权限");
    return;
  }
  const selectedFiles = Array.from(files);
  const oversizedFiles = selectedFiles.filter((file) => file.size > maxAssetSize);
  const validFiles = selectedFiles.filter(
    (file) => isSupportedAssetFile(file) && file.size <= maxAssetSize,
  );
  if (oversizedFiles.length) {
    window.alert(`有 ${oversizedFiles.length} 个文件超过 100MB，未加入素材库。`);
  }
  if (!validFiles.length) return;

  const category = state.category;
  const folder = state.folder === "全部" ? state.folders[state.category][1] || "默认" : state.folder;
  searchInput.value = "";
  state.category = category;
  state.folder = folder;
  folderEditor = null;
  const uploads = validFiles.map((file, index) => ({
    file,
    asset: createUploadAsset(file, category, folder, index),
  }));

  state.assets = [...uploads.map((upload) => upload.asset), ...state.assets];
  render();

  uploads.forEach(async ({ file, asset }) => {
    try {
      const temporarySrc = asset.src;
      if (cloudWritable) {
        const cloudAsset = await window.MaterialCloud.uploadAsset(file, asset);
        Object.assign(asset, cloudAsset);
      } else {
        asset.src = await fileToDataUrl(file);
        asset.temporary = false;
      }
      await save();
      URL.revokeObjectURL(temporarySrc);
      render();
      notify(validFiles.length > 1 ? `${validFiles.length} 个素材已保存` : "素材已保存");
    } catch (error) {
      state.assets = state.assets.filter((item) => item.id !== asset.id);
      render();
      console.warn(`素材读取失败：${file.name}`, error);
      notify("素材读取失败，请重新上传");
    }
  });
}

function createUploadAsset(file, category, folder, index) {
  return {
    id: crypto.randomUUID(),
    category,
    folder,
    name: file.name,
    type: normalizeFileType(file),
    createdAt: Date.now() - index,
    src: URL.createObjectURL(file),
    temporary: true,
  };
}

function isSupportedAssetFile(file) {
  return supportedAssetTypes.includes(file.type) || supportedAssetExtensions.some((extension) =>
    file.name.toLocaleLowerCase("zh-Hans-CN").endsWith(extension),
  );
}

function normalizeFileType(file) {
  if (supportedAssetTypes.includes(file.type)) return file.type;
  const name = file.name.toLocaleLowerCase("zh-Hans-CN");
  if (name.endsWith(".gif")) return "image/gif";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  return "image/png";
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

tabs.forEach((tab) => tab.addEventListener("click", () => switchCategory(tab.dataset.category)));

manageButton?.addEventListener("click", () => toggleManageMode());
bulkCancelButton?.addEventListener("click", () => toggleManageMode(false));
bulkDeleteButton?.addEventListener("click", bulkDeleteSelectedAssets);
bulkMoveButton?.addEventListener("click", bulkMoveSelectedAssets);

fileInput.addEventListener("change", (event) => {
  addFiles(event.target.files);
  fileInput.value = "";
});

searchInput.addEventListener("input", renderGallery);

userProfile.addEventListener("click", showAccountMenu);
userProfile.addEventListener("contextmenu", showAccountMenu);

avatarInput.addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file || !["image/png", "image/jpeg"].includes(file.type)) return;

  const reader = new FileReader();
  reader.onload = () => {
    userState = { ...userState, avatar: reader.result };
    saveUser();
    renderUser();
    avatarInput.value = "";
  };
  reader.readAsDataURL(file);
});

["dragenter", "dragover"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("dragging");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("dragging");
  });
});

dropZone.addEventListener("drop", (event) => addFiles(event.dataTransfer.files));
dropZone.addEventListener("click", () => fileInput.click());
dropZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput.click();
  }
});

document.addEventListener("click", (event) => {
  if (!folderMenu.contains(event.target)) hideFolderMenu();
  if (!accountMenu.contains(event.target) && !userProfile.contains(event.target)) hideAccountMenu();
  if (!sortMenu.contains(event.target) && event.target !== sortButton) hideSortMenu();
});

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "k") {
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
    return;
  }

  const openModal = document.querySelector(".modal-backdrop.show");
  if (openModal && event.key === "Tab") {
    const focusable = [...openModal.querySelectorAll("button:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex='-1'])")]
      .filter((element) => !element.hidden);
    if (focusable.length) {
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  if (event.key === "Escape") {
    hideFolderMenu();
    hideAccountMenu();
    closeDeleteModal();
    closeAccountModal();
  }
});

confirmDelete.addEventListener("click", deletePendingAsset);
cancelDelete.addEventListener("click", closeDeleteModal);
deleteModal.addEventListener("click", (event) => {
  if (event.target === deleteModal) closeDeleteModal();
});
confirmAccount.addEventListener("click", runAccountAction);
cancelAccount.addEventListener("click", closeAccountModal);
accountModal.addEventListener("click", (event) => {
  if (event.target === accountModal) closeAccountModal();
});

sortButton.addEventListener("click", () => {
  const isOpen = sortMenu.classList.toggle("show");
  sortButton.setAttribute("aria-expanded", `${isOpen}`);
});

sortMenu.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-sort]");
  if (!button) return;
  sortMode = button.dataset.sort;
  hideSortMenu();
  render();
});

function hideSortMenu() {
  sortMenu.classList.remove("show");
  sortButton.setAttribute("aria-expanded", "false");
}

render();
hydrateAssets();
