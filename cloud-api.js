(function () {
  "use strict";

  const config = window.MaterialCloudConfig;
  const supportedBuckets = {
    assets: config?.assetBucket || "materials",
  };

  function isReady() {
    return Boolean(config?.supabaseUrl && config?.publishableKey);
  }

  function normalizeBaseUrl() {
    return config.supabaseUrl.replace(/\/$/, "");
  }

  function getAuthSession() {
    return window.MaterialAuth?.getSession?.() || null;
  }

  function getHeaders(extra = {}) {
    const authSession = getAuthSession();
    return {
      apikey: config.publishableKey,
      Authorization: `Bearer ${authSession?.accessToken || config.publishableKey}`,
      ...extra,
    };
  }

  async function request(path, options = {}) {
    if (!isReady()) throw new Error("云端配置缺失");
    const response = await fetch(`${normalizeBaseUrl()}${path}`, {
      ...options,
      headers: {
        ...getHeaders(),
        ...(options.headers || {}),
      },
    });

    if (!response.ok) {
      const message = await response.text().catch(() => "");
      throw new Error(message || `云端请求失败：${response.status}`);
    }

    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  function folderRowsToState(rows, categories, defaultFolders) {
    const folders = categories.reduce((result, category) => {
      result[category] = ["全部"];
      return result;
    }, {});

    rows.forEach((row) => {
      if (!folders[row.category]) folders[row.category] = ["全部"];
      if (row.name && !folders[row.category].includes(row.name)) {
        folders[row.category].push(row.name);
      }
    });

    categories.forEach((category) => {
      if (folders[category].length === 1 && Array.isArray(defaultFolders?.[category])) {
        folders[category] = [...defaultFolders[category]];
      }
    });

    return folders;
  }

  async function signAssetPath(storagePath) {
    if (!storagePath) return "";
    const encodedPath = storagePath.split("/").map(encodeURIComponent).join("/");
    const result = await request(`/storage/v1/object/sign/${supportedBuckets.assets}/${encodedPath}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expiresIn: 3600 }),
    });
    return result?.signedURL ? `${normalizeBaseUrl()}${result.signedURL}` : "";
  }

  async function loadLibrary(categories, defaultFolders) {
    const [folderRows, assetRows] = await Promise.all([
      request("/rest/v1/material_folders?select=category,name,created_at&order=created_at.asc"),
      request("/rest/v1/material_assets?select=*&order=created_at.desc"),
    ]);

    const assets = await Promise.all((assetRows || []).map(async (row) => ({
      id: row.id,
      category: row.category,
      folder: row.folder || "",
      name: row.name,
      type: row.mime_type,
      createdAt: Date.parse(row.created_at),
      updatedAt: Date.parse(row.updated_at || row.created_at),
      src: await signAssetPath(row.storage_path),
      storagePath: row.storage_path,
      width: row.width,
      height: row.height,
      sizeBytes: row.size_bytes,
      cloud: true,
    })));

    return {
      assets,
      folders: folderRowsToState(folderRows || [], categories, defaultFolders),
    };
  }

  async function uploadAsset(file, asset) {
    const extension = asset.name.split(".").pop() || "png";
    const safeName = asset.name.replace(/[^\w\u4e00-\u9fa5.-]+/g, "-");
    const storagePath = `${asset.category}/${asset.id}-${safeName || `asset.${extension}`}`;

    await request(`/storage/v1/object/${supportedBuckets.assets}/${storagePath.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST",
      headers: {
        "Content-Type": asset.type,
        "x-upsert": "false",
      },
      body: file,
    });

    const rows = await request("/rest/v1/material_assets?select=*", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        id: asset.id,
        category: asset.category,
        folder: asset.folder || "",
        name: asset.name,
        mime_type: asset.type,
        size_bytes: file.size || 0,
        width: asset.width || null,
        height: asset.height || null,
        storage_path: storagePath,
      }),
    });

    const row = rows?.[0];
    return {
      ...asset,
      cloud: true,
      temporary: false,
      storagePath,
      sizeBytes: file.size || 0,
      createdAt: row?.created_at ? Date.parse(row.created_at) : asset.createdAt,
      src: await signAssetPath(storagePath),
    };
  }

  async function updateAsset(assetId, changes) {
    await request(`/rest/v1/material_assets?id=eq.${encodeURIComponent(assetId)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(changes),
    });
  }

  async function deleteAsset(asset) {
    await request(`/rest/v1/material_assets?id=eq.${encodeURIComponent(asset.id)}`, {
      method: "DELETE",
      headers: { Prefer: "return=minimal" },
    });

    if (asset.storagePath) {
      await request(`/storage/v1/object/${supportedBuckets.assets}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: [asset.storagePath] }),
      }).catch(() => {});
    }
  }

  async function createFolder(category, name) {
    await request("/rest/v1/material_folders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ category, name }),
    });
  }

  async function renameFolder(category, oldName, nextName) {
    await request(`/rest/v1/material_folders?category=eq.${encodeURIComponent(category)}&name=eq.${encodeURIComponent(oldName)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ name: nextName }),
    });
  }

  async function deleteFolder(category, name) {
    await request(`/rest/v1/material_folders?category=eq.${encodeURIComponent(category)}&name=eq.${encodeURIComponent(name)}`, {
      method: "DELETE",
      headers: { Prefer: "return=minimal" },
    });
  }

  window.MaterialCloud = {
    isReady,
    loadLibrary,
    uploadAsset,
    updateAsset,
    deleteAsset,
    createFolder,
    renameFolder,
    deleteFolder,
  };
})();
