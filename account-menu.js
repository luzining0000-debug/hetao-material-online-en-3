(function () {
  const userKey = "material-site-user";
  const profile = document.querySelector("#userProfile");
  const avatar = document.querySelector("#userAvatar");
  const avatarInput = document.querySelector("#avatarInput");
  const nameTarget = document.querySelector("[data-account-name]");
  const session = window.__materialAuthSession || window.MaterialAuth?.getSession?.();

  if (!profile || !avatar || !avatarInput) return;

  const menu = document.createElement("div");
  menu.className = "folder-menu account-menu";
  menu.setAttribute("role", "menu");
  document.body.append(menu);

  function loadUser() {
    try {
      return JSON.parse(localStorage.getItem(userKey)) || {};
    } catch (error) {
      return {};
    }
  }

  function saveUser(nextUser) {
    const merged = { ...loadUser(), ...nextUser };
    localStorage.setItem(userKey, JSON.stringify(merged));
    return merged;
  }

  function renderUser() {
    const user = loadUser();
    avatar.src = user.avatar || "assets/logo.png";
    if (nameTarget) nameTarget.textContent = session?.displayName || user.name || "内部用户";
  }

  function placeMenu(x, y) {
    const margin = 10;
    menu.classList.add("show");
    profile.setAttribute("aria-expanded", "true");
    const rect = menu.getBoundingClientRect();
    const left = Math.min(Math.max(margin + window.scrollX, x), window.scrollX + window.innerWidth - rect.width - margin);
    const top = Math.min(Math.max(margin + window.scrollY, y), window.scrollY + window.innerHeight - rect.height - margin);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }

  function hideMenu() {
    menu.classList.remove("show");
    profile.setAttribute("aria-expanded", "false");
  }

  function openMenu(event) {
    event.preventDefault();
    menu.innerHTML = "";

    [
      ["avatar", "更换头像"],
      ["logout", "退出登录"],
    ].forEach(([action, label]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.textContent = label;
      button.addEventListener("click", () => runAction(action));
      menu.append(button);
    });

    const profileRect = profile.getBoundingClientRect();
    const usePointerPosition = event.type === "contextmenu" && event.pageX && event.pageY;
    placeMenu(
      usePointerPosition ? event.pageX : profileRect.right + window.scrollX,
      usePointerPosition ? event.pageY : profileRect.bottom + window.scrollY + 8,
    );
    menu.querySelector("button")?.focus();
  }

  function runAction(action) {
    hideMenu();
    if (action === "avatar") {
      if (window.confirm("是否确认更换头像？")) avatarInput.click();
      return;
    }

    if (action === "logout" && window.confirm("退出后需要重新登录，是否确认退出？")) {
      window.MaterialAuth?.signOut?.();
      window.location.replace("login.html");
    }
  }

  profile.addEventListener("click", openMenu);
  profile.addEventListener("contextmenu", openMenu);

  avatarInput.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      saveUser({ avatar: reader.result });
      renderUser();
      avatarInput.value = "";
    });
    reader.readAsDataURL(file);
  });

  document.addEventListener("click", (event) => {
    if (!menu.contains(event.target) && !profile.contains(event.target)) hideMenu();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideMenu();
  });

  renderUser();
})();
