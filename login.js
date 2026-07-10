(function () {
  "use strict";

  const form = document.querySelector("#loginForm");
  const username = document.querySelector("#username");
  const password = document.querySelector("#password");
  const remember = document.querySelector("#remember");
  const passwordToggle = document.querySelector("#passwordToggle");
  const loginButton = document.querySelector("#loginButton");
  const modeToggle = document.querySelector("#modeToggle");
  const loginError = document.querySelector("#loginError");
  const usernameField = document.querySelector("#usernameField");
  const passwordField = document.querySelector("#passwordField");
  const loginTitle = document.querySelector("#loginTitle");
  const cardHeadingText = document.querySelector(".card-heading > span");
  const captchaBlock = document.querySelector("#captchaBlock");
  const captchaQuestion = document.querySelector("#captchaQuestion");
  const captchaAnswer = document.querySelector("#captchaAnswer");
  const captchaRefresh = document.querySelector("#captchaRefresh");
  const targetPage = window.location.protocol.startsWith("http") ? "library.html" : "library.html";
  let mode = "login";
  let captchaValue = 0;

  if (window.MaterialAuth.getSession()) {
    window.location.replace(targetPage);
    return;
  }

  function clearError() {
    loginError.textContent = "";
    usernameField.classList.remove("invalid");
    passwordField.classList.remove("invalid");
  }

  function showError(message, field) {
    loginError.textContent = message;
    field?.classList.add("invalid");
    field?.querySelector("input")?.focus();
  }

  function resetButton(text) {
    loginButton.disabled = false;
    loginButton.classList.remove("loading", "success");
    loginButton.querySelector("span").textContent = text;
  }

  function makeCaptcha() {
    const first = Math.floor(Math.random() * 8) + 2;
    const second = Math.floor(Math.random() * 8) + 2;
    captchaValue = first + second;
    captchaQuestion.textContent = `${first} + ${second} = ?`;
    captchaAnswer.value = "";
  }

  function setMode(nextMode) {
    mode = nextMode;
    clearError();
    const isRegister = mode === "register";
    captchaBlock.hidden = !isRegister;
    loginTitle.textContent = isRegister ? "注册账号" : "欢迎登录";
    cardHeadingText.textContent = isRegister ? "创建内部账号后进入素材库" : "验证身份后进入内部素材库";
    username.placeholder = isRegister ? "请输入包含 hetao101 的账号" : "请输入邮箱或内部账号";
    password.autocomplete = isRegister ? "new-password" : "current-password";
    modeToggle.textContent = isRegister ? "返回登录" : "注册账号";
    resetButton(isRegister ? "注册并进入" : "登录素材库");
    if (isRegister) makeCaptcha();
  }

  username.addEventListener("input", clearError);
  password.addEventListener("input", clearError);
  captchaAnswer.addEventListener("input", clearError);
  captchaRefresh.addEventListener("click", makeCaptcha);
  modeToggle.addEventListener("click", () => setMode(mode === "login" ? "register" : "login"));

  passwordToggle.addEventListener("click", () => {
    const showPassword = password.type === "password";
    password.type = showPassword ? "text" : "password";
    passwordToggle.setAttribute("aria-pressed", `${showPassword}`);
    passwordToggle.setAttribute("aria-label", showPassword ? "隐藏密码" : "显示密码");
    password.focus();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearError();

    if (!username.value.trim()) {
      showError("请输入登录名", usernameField);
      return;
    }
    if (!password.value) {
      showError("请输入密码", passwordField);
      return;
    }
    if (mode === "register") {
      const normalizedUsername = username.value.trim().toLocaleLowerCase("zh-Hans-CN");
      if (!normalizedUsername.includes("hetao101")) {
        showError("注册账号必须包含 hetao101", usernameField);
        return;
      }
      if (captchaAnswer.value.trim() !== `${captchaValue}`) {
        showError("验证码不正确，请重新输入", null);
        captchaAnswer.focus();
        return;
      }
    }

    loginButton.disabled = true;
    loginButton.classList.add("loading");
    loginButton.querySelector("span").textContent = mode === "register" ? "正在注册..." : "正在登录...";

    window.setTimeout(async () => {
      const authResult = mode === "register"
        ? window.MaterialAuth.register(username.value, password.value, remember.checked)
        : await window.MaterialAuth.signIn(username.value, password.value, remember.checked);
      const authSession = mode === "register" ? authResult?.session : authResult;
      if (!authSession) {
        resetButton(mode === "register" ? "注册并进入" : "登录素材库");
        showError(authResult?.message || "登录名或密码不正确，请重新输入", mode === "register" ? usernameField : passwordField);
        if (mode === "register") makeCaptcha();
        else password.select();
        return;
      }

      loginButton.classList.remove("loading");
      loginButton.classList.add("success");
      loginButton.querySelector("span").textContent = mode === "register" ? "注册成功" : "登录成功";
      window.setTimeout(() => window.location.replace(targetPage), 420);
    }, 520);
  });
})();
