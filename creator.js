import "./platform/avatar-3d.js";
import { gameCatalog } from "./platform/catalog.js";
import { createEditorProject, addEditorScene, addSceneObject, updateSceneObject, addActionBlock, updateEditorAvatar, validateEditorProject } from "./platform/editor.js";
import { createGameRuntime, dispatchGameEvent, stepGameRuntime } from "./platform/runtime.js";
import { MotionGameBridge } from "./platform/motion-bridge.js";
import { MotionCamera } from "./platform/motion-camera.js";
import { mapSeatedMotionToAvatarPose } from "./platform/seated-avatar-pose.js";
import { SeatedPoseSmoother } from "./platform/seated-avatar-pose-driver.js";

const $ = (selector) => document.querySelector(selector);
const catalogRoot = $("#catalogGrid");
const editorRoot = $("#editorWorkspace");
const toast = $("#toast");
let project = null;
let activeSceneId = null;
let selectedTemplate = null;
let toastTimer = 0;
let dragState = null;
// Keep the legacy storage key so existing saved projects remain available after the rebrand.
const PROJECT_STORAGE_KEY = "stickman-creator-project";
const PROJECTS_STORAGE_KEY = "game-hub-projects";
let hasSavedProject = false;
let previewActive = false;
let previewScore = 0;
let previewRuntime = null;
let previewFrameId = 0;
let previewLastFrame = 0;
let motionLastFrameAt = 0;
let motionProfile = "сидя";
let pendingSeatedPose = null;
let motionAvatarStatus = "waiting";
const motionCamera = new MotionCamera();
const seatedPoseSmoother = new SeatedPoseSmoother();
let motionVideoElement = null;
const motionBridge = new MotionGameBridge({ onEvent: (motionEvent) => {
  if (!previewActive || !previewRuntime) return;
  previewRuntime = dispatchGameEvent(previewRuntime, motionEvent.type, motionEvent);
  previewScore = previewRuntime.score;
  const stage = editorRoot.querySelector(".scene-stage");
  if (stage) {
    const score = stage.querySelector("#previewScore");
    if (score) score.textContent = String(previewScore);
    for (const obj of Object.values(previewRuntime.objects)) {
      const node = stage.querySelector('[data-preview-object="' + obj.id + '"]');
      if (node) {
        node.style.left = Math.max(2, Math.min(98, (obj.x + 10) * 5)) + "%";
        node.style.top = Math.max(8, Math.min(95, (10 - obj.y) * 5)) + "%";
      }
    }
  }
} });


function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function notify(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2400);
}
function showView(name) {
  document.querySelectorAll("[data-view]").forEach((node) => node.classList.toggle("active", node.dataset.view === name));
  document.querySelectorAll("[data-nav]").forEach((node) => node.classList.toggle("active", node.dataset.nav === name));
}
let activeCategory = "all";
const FAVORITES_STORAGE_KEY = "game-hub-favorites";
const PROFILE_STORAGE_KEY = "game-hub-local-profile";
function readStoredJson(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
let favorites = readStoredJson(FAVORITES_STORAGE_KEY, []);
let localProfile = readStoredJson(PROFILE_STORAGE_KEY, { nickname: "Игрок" });
if (!Array.isArray(favorites)) favorites = [];
if (!localProfile || typeof localProfile.nickname !== "string") localProfile = { nickname: "Игрок" };
function isFavorite(id) { return favorites.includes(id); }
function favoriteButton(item) {
  const active = isFavorite(item.id);
  return '<button type="button" class="favorite-toggle' + (active ? ' is-favorite' : '') + '" data-favorite-template="' + escapeHtml(item.id) + '" aria-label="' + (active ? 'Убрать из избранного' : 'Добавить в избранное') + '" aria-pressed="' + active + '">' + (active ? '♥' : '♡') + '</button>';
}
function toggleFavorite(id) {
  if (!gameCatalog.get(id)) return;
  favorites = isFavorite(id) ? favorites.filter((value) => value !== id) : [...favorites, id];
  try { localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites)); } catch { notify("Не удалось сохранить избранное на этом устройстве."); }
  renderCatalog($("#catalogSearch").value, activeCategory);
  notify(isFavorite(id) ? "Добавлено в избранное." : "Удалено из избранного.");
}
function openLocalProfile() {
  let dialog = document.querySelector("#localProfileDialog");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "localProfileDialog";
    dialog.className = "game-details-dialog profile-dialog";
    dialog.innerHTML = '<div class="details-content"><div class="eyebrow">ПРОФИЛЬ УСТРОЙСТВА</div><h2>Твой профиль</h2><p>Это локальный профиль для этой версии платформы. Он пока не является онлайн-аккаунтом.</p><label class="profile-label" for="profileNickname">Имя игрока</label><input id="profileNickname" maxlength="24" autocomplete="nickname" placeholder="Например, Player"><div class="details-actions"><button type="button" class="outline" data-profile-close>Отмена</button><button type="button" class="primary" data-profile-save>Сохранить</button></div></div>';
    document.body.appendChild(dialog);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog || event.target.closest("[data-profile-close]")) dialog.close();
      if (event.target.closest("[data-profile-save]")) {
        const nickname = dialog.querySelector("#profileNickname").value.trim().slice(0, 24);
        localProfile = { nickname: nickname || "Игрок" };
        try { localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(localProfile)); } catch {}
        dialog.close(); updateProfileButton(); notify("Локальный профиль сохранён.");
      }
    });
  }
  dialog.querySelector("#profileNickname").value = localProfile.nickname;
  if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open", "");
}
function updateProfileButton() {
  const button = document.querySelector("#openProfile");
  if (button) button.textContent = localProfile.nickname;
}
function renderShelfCard(item) {
  const glyph = item.category === "motion" ? "✦" : item.category === "adventure" ? "◆" : "↗";
  return `
    <article class="shelf-card">
      <div class="shelf-art ${escapeHtml(item.category)}"><span>${glyph}</span>${favoriteButton(item)}</div>
      <div class="shelf-card-info">
        <b>${escapeHtml(item.title)}</b>
        <small>${item.category === "motion" ? "Управление движением" : item.category === "adventure" ? "Приключение" : "Аркада"}</small>
        <div class="shelf-card-actions">
          <button class="primary" data-play-template="${escapeHtml(item.id)}">Играть</button>
          <button class="outline" data-details-template="${escapeHtml(item.id)}" aria-label="Подробнее: ${escapeHtml(item.title)}">ⓘ</button>
        </div>
      </div>
    </article>`;
}
function renderCatalog(query = "", category = activeCategory) {
  activeCategory = category;
  const allTemplates = gameCatalog.list();
  const templates = (category === "favorites" ? allTemplates.filter((item) => favorites.includes(item.id)) : gameCatalog.list({ query, category: category === "all" ? undefined : category })).filter((item) => !query.trim() || (item.title + " " + item.description).toLocaleLowerCase("ru").includes(query.toLocaleLowerCase("ru")));
  const showShelves = !query.trim() && category === "all";
  const favoriteGames = allTemplates.filter((item) => favorites.includes(item.id));
  const motionGames = allTemplates.filter((item) => item.category === "motion");
  const nonMotionGames = allTemplates.filter((item) => item.category !== "motion");
  const favoriteShelf = showShelves && favoriteGames.length ? `<section class="game-shelf" aria-label="Избранное"><div class="shelf-heading"><div><span class="eyebrow">ТВОЯ КОЛЛЕКЦИЯ</span><h3>Избранное</h3><p>Игры, которые ты сохранил на этом устройстве.</p></div><span class="shelf-count">${favoriteGames.length} игр</span></div><div class="shelf-track">${favoriteGames.map(renderShelfCard).join("")}</div></section>` : "";
  const shelves = showShelves ? `
    <section class="game-shelf" aria-label="Рекомендуемые игры">
      <div class="shelf-heading"><div><span class="eyebrow">РЕКОМЕНДУЕМ</span><h3>Попробуй эти игры</h3></div><span class="shelf-count">${allTemplates.length} игр</span></div>
      <div class="shelf-track">${allTemplates.slice(0, 4).map(renderShelfCard).join("")}</div>
    </section>` : "";
  const continueButton = hasSavedProject ? '<button class="outline continue-project" data-continue-project>Продолжить последний проект ↗</button>' : "";
  const grid = templates.length ? templates.map((item) => {
    const glyph = item.category === "motion" ? "✦" : item.category === "adventure" ? "◆" : "↗";
    const categoryName = item.category === "motion" ? "Движение" : item.category === "adventure" ? "Приключение" : "Аркада";
    return `
    <article class="template-card">
      <div class="template-art ${escapeHtml(item.category)}"><span>${glyph}</span>${favoriteButton(item)}</div>
      <div class="template-info">
        <div class="chips"><span>${categoryName}</span></div>
        <h3>${escapeHtml(item.title)}</h3>
        <p>${escapeHtml(item.description)}</p>
        <div class="template-actions"><button class="primary" data-play-template="${escapeHtml(item.id)}">▶ Играть</button><button class="outline" data-details-template="${escapeHtml(item.id)}">Подробнее</button></div>
      </div>
    </article>`;
  }).join("") : '<p class="empty">Игры по этому запросу не найдены.</p>';
  catalogRoot.innerHTML = favoriteShelf + shelves + '<div class="catalog-all-heading"><div><span class="eyebrow">ВСЯ КОЛЛЕКЦИЯ</span><h3>Все демо-игры</h3></div><span class="shelf-count">' + templates.length + ' найдено</span></div>' + continueButton + '<div class="catalog-grid">' + grid + '</div>';
  document.querySelectorAll("[data-category]").forEach((button) => button.classList.toggle("active", button.dataset.category === activeCategory));
}

function showTemplateDetails(templateId) {
  const item = gameCatalog.get(templateId);
  if (!item) return;
  const categoryName = item.category === "motion" ? "Управление движением" : item.category === "adventure" ? "Приключения" : "Аркада";
  const inputNames = { motion: "Камера и движения", touch: "Сенсорный экран", keyboard: "Клавиатура", controller: "Геймпад" };
  const requirements = item.supportedInputs.includes("motion")
    ? "Для режима движения браузер запросит доступ к камере только после нажатия «Играть». Можно использовать и сенсорное управление."
    : "Для этой демо-игры камера не нужна. Управление зависит от выбранного шаблона.";
  let dialog = document.querySelector("#gameDetailsDialog");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "gameDetailsDialog";
    dialog.className = "game-details-dialog";
    document.body.appendChild(dialog);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog || event.target.closest("[data-details-close]")) dialog.close();
      const play = event.target.closest("[data-details-play]");
      const create = event.target.closest("[data-details-create]");
      if (play || create) {
        const id = dialog.dataset.templateId;
        dialog.close();
        createFromTemplate(id, Boolean(play));
      }
    });
  }
  dialog.dataset.templateId = item.id;
  dialog.innerHTML = `
    <div class="details-art ${escapeHtml(item.category)}"><span>${item.category === "motion" ? "✦" : item.category === "adventure" ? "◆" : "↗"}</span><button type="button" class="details-close" data-details-close aria-label="Закрыть">×</button></div>
    <div class="details-content">
      <div class="chips"><span>${escapeHtml(categoryName)}</span><span>Демо-шаблон</span></div>
      <h2>${escapeHtml(item.title)}</h2>
      <p>${escapeHtml(item.description)}</p>
      <div class="details-facts"><div><small>СЛОЖНОСТЬ</small><b>Для новичков</b></div><div><small>ПОДДЕРЖКА</small><b>${item.motionProfile === "seated" ? "Сидя" : item.motionProfile === "standing" ? "Стоя" : "Обычное управление"}</b></div></div>
      <div class="details-inputs"><small>СПОСОБЫ УПРАВЛЕНИЯ</small><p>${item.supportedInputs.map((input) => escapeHtml(inputNames[input] || input)).join(" · ")}</p></div>
      <p class="details-requirement">${escapeHtml(requirements)}</p>
      <div class="details-actions"><button type="button" class="primary" data-details-play>▶ Играть в демо</button><button type="button" class="outline" data-details-create>Создать на основе</button></div>
    </div>`;
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

function createFromTemplate(templateId, launch = false) {
  selectedTemplate = gameCatalog.get(templateId);
  if (!selectedTemplate) return;
  const title = selectedTemplate.title;
  const slug = title.toLocaleLowerCase("ru").replace(/[^a-zа-я0-9]+/giu, "-").replace(/^-|-$/g, "").replace(/[^a-z0-9-]/g, "game").slice(0, 30);
  const id = ("game-" + slug + "-" + Date.now().toString(36)).replace(/-+/g, "-").slice(0, 64);
  try {
    project = createEditorProject(gameCatalog.createManifest(templateId, {
      id: id.length >= 3 ? id : "my-game",
      title,
      creator: "Игрок",
    }));
    project = addEditorScene(project, { id: "main", name: "Главная сцена" });
    activeSceneId = "main";
    persistProject();
    showView("editor");
    renderEditor();
    if (launch) { startPreview(); notify("Запущено демо. Нажимай на объекты, чтобы проверить игру."); }
    else notify("Проект создан. Добавь объекты и события.");
  } catch (error) { notify(error.message); }
}
function currentScene() { return project?.scenes.find((scene) => scene.id === activeSceneId) ?? null; }
function renderEditor() {
  if (!project) {
    editorRoot.innerHTML = '<div class="empty-state"><div class="empty-icon">✦</div><h2>Начни с шаблона</h2><p>Выбери игру в каталоге, чтобы открыть конструктор.</p><button class="primary" data-go-catalog>Открыть каталог</button></div>';
    return;
  }
  const scene = currentScene();
  if (!scene) return;
  previewActive = false;
  editorRoot.innerHTML = '<div class="editor-layout"><div class="workspace-card"><div class="scene-toolbar"><div><b id="sceneName">Главная сцена</b><div class="muted small">Редактирование сцены</div></div><div><select id="sceneSelector" aria-label="Выбор сцены"></select> <button id="addScene" class="outline">+ Сцена</button></div></div><div class="scene-stage"><div class="scene-placeholder"><b>Пространство сцены</b><span>Объекты и игровые элементы будут отображаться здесь.</span></div></div><div class="stats"><span class="stat">Сцен: <b id="sceneCount">1</b></span><span class="stat">Объектов: <b id="objectCount">0</b></span><span class="stat">Блоков: <b id="blockCount">0</b></span></div><div class="tool-section"><h3>Объекты сцены</h3><div id="sceneObjects" class="object-list"></div></div><div class="tool-section"><h3>Логика игры</h3><div id="sceneBlocks" class="block-list"></div></div></div><aside class="tool-card"><section class="avatar-customizer"><div class="eyebrow">ПЕРСОНАЖ ПРОЕКТА</div><h3>Настрой аватара</h3><div class="avatar-preview-card"><div class="editor-avatar wood-mannequin preset-${project.avatar?.preset || "hero"} outfit-${project.avatar?.outfit || "explorer"} accessory-${project.avatar?.accessory || "none"}" style="--avatar-color:${project.avatar?.color || "#35c9a5"};--avatar-accent:${project.avatar?.accent || "#e8edf2"}"><i class="avatar-head"></i><i class="avatar-neck"></i><i class="avatar-accessory"></i><i class="avatar-body"></i><i class="avatar-joint joint-shoulder-left"></i><i class="avatar-joint joint-shoulder-right"></i><i class="avatar-arm arm-left"></i><i class="avatar-arm arm-right"></i><i class="avatar-joint joint-elbow-left"></i><i class="avatar-joint joint-elbow-right"></i><i class="avatar-hand hand-left"></i><i class="avatar-hand hand-right"></i><i class="avatar-joint joint-waist"></i><i class="avatar-joint joint-hip-left"></i><i class="avatar-joint joint-hip-right"></i><i class="avatar-leg leg-left"></i><i class="avatar-leg leg-right"></i><i class="avatar-joint joint-knee-left"></i><i class="avatar-joint joint-knee-right"></i><i class="avatar-joint joint-ankle-left"></i><i class="avatar-joint joint-ankle-right"></i></div><span>Твой персонаж</span></div><label class="avatar-label" for="avatarPreset">Тип персонажа</label><select id="avatarPreset"><option value="hero" ${(!project.avatar || project.avatar.preset === "hero") ? "selected" : ""}>Герой</option><option value="robot" ${project.avatar?.preset === "robot" ? "selected" : ""}>Робот</option><option value="runner" ${project.avatar?.preset === "runner" ? "selected" : ""}>Спортсмен</option></select><label class="avatar-label" for="avatarColor">Основной цвет</label><select id="avatarColor"><option value="#35c9a5" ${(project.avatar?.color || "#35c9a5") === "#35c9a5" ? "selected" : ""}>Мятный</option><option value="#5d8df5" ${project.avatar?.color === "#5d8df5" ? "selected" : ""}>Синий</option><option value="#e5a34b" ${project.avatar?.color === "#e5a34b" ? "selected" : ""}>Золотой</option><option value="#bd7ce8" ${project.avatar?.color === "#bd7ce8" ? "selected" : ""}>Фиолетовый</option><option value="#e87591" ${project.avatar?.color === "#e87591" ? "selected" : ""}>Розовый</option><option value="#e8edf2" ${project.avatar?.color === "#e8edf2" ? "selected" : ""}>Светлый</option></select><label class="avatar-label" for="avatarAccent">Цвет деталей</label><select id="avatarAccent"><option value="#e8edf2" ${(project.avatar?.accent || "#e8edf2") === "#e8edf2" ? "selected" : ""}>Светлый</option><option value="#35c9a5" ${project.avatar?.accent === "#35c9a5" ? "selected" : ""}>Мятный</option><option value="#5d8df5" ${project.avatar?.accent === "#5d8df5" ? "selected" : ""}>Синий</option><option value="#e5a34b" ${project.avatar?.accent === "#e5a34b" ? "selected" : ""}>Золотой</option><option value="#bd7ce8" ${project.avatar?.accent === "#bd7ce8" ? "selected" : ""}>Фиолетовый</option><option value="#e87591" ${project.avatar?.accent === "#e87591" ? "selected" : ""}>Розовый</option></select><label class="avatar-label" for="avatarOutfit">Одежда</label><select id="avatarOutfit"><option value="explorer" ${(!project.avatar?.outfit || project.avatar.outfit === "explorer") ? "selected" : ""}>Исследователь</option><option value="armor" ${project.avatar?.outfit === "armor" ? "selected" : ""}>Броня</option><option value="sport" ${project.avatar?.outfit === "sport" ? "selected" : ""}>Спортивный</option></select><label class="avatar-label" for="avatarAccessory">Аксессуар</label><select id="avatarAccessory"><option value="none" ${(!project.avatar?.accessory || project.avatar.accessory === "none") ? "selected" : ""}>Нет</option><option value="visor" ${project.avatar?.accessory === "visor" ? "selected" : ""}>Визор</option><option value="cap" ${project.avatar?.accessory === "cap" ? "selected" : ""}>Кепка</option></select><p class="avatar-save-note">Внешний вид сохраняется вместе с проектом.</p></section><div class="tool-section"><h3>Добавить объект</h3><p>Выбери элемент для текущей сцены.</p><div class="tool-buttons"><button data-add-object="target">◎ Цель</button><button data-add-object="platform">▰ Платформа</button><button data-add-object="spawn">⌖ Появление</button><button data-add-object="text">T Текст</button><button data-add-object="sprite">◇ Объект</button></div></div><div class="tool-section"><h3>Добавить событие</h3><p>Событие запускает простое игровое действие.</p><div class="tool-buttons"><button data-add-block="start-score">▶ Старт → очки</button><button data-add-block="tap-score">☝ Касание → очки</button><button data-add-block="reach-target">↗ Reach left</button><button data-add-block="hands-up">↑ Руки вверх</button><button data-add-block="move-target">→ Reach right</button></div></div><div class="tool-section"><button id="renameProject" class="outline">Переименовать игру</button><p id="exportStatus" class="export-line">Изменения сохраняются в этом браузере.</p></div></aside></div>';
  const stage = $(".scene-stage");
  stage.innerHTML = '<div class="stage-hint">ПЕРЕТАСКИВАЙ ОБЪЕКТЫ ПАЛЬЦЕМ ИЛИ МЫШЬЮ</div>' + renderAvatarFigure(project.avatar) + scene.objects.filter((obj) => obj.visible).map((obj) => {
    const left = Math.max(2, Math.min(98, (obj.x + 10) * 5));
    const top = Math.max(5, Math.min(95, (10 - obj.y) * 5));
    const glyph = obj.type === "target" ? "◎" : obj.type === "platform" ? "▰" : obj.type === "spawn" ? "⌖" : obj.type === "text" ? "T" : "◇";
    return '<button type="button" class="scene-object object-' + escapeHtml(obj.type) + '" data-scene-object="' + escapeHtml(obj.id) + '" style="left:' + left + '%;top:' + top + '%;--object-scale:' + obj.scale + '" aria-label="' + escapeHtml(obj.name) + '"><span>' + glyph + '</span><small>' + escapeHtml(obj.name) + '</small></button>';
  }).join("");
  $("#projectTitle").textContent = project.game.title;
  $("#projectMeta").textContent = project.game.supportedInputs.join(" · ") + " · " + project.game.id;
  $("#sceneName").textContent = scene.name;
  $("#sceneCount").textContent = String(project.scenes.length);
  $("#objectCount").textContent = String(scene.objects.length);
  $("#blockCount").textContent = String(scene.blocks.length);
  $("#sceneObjects").innerHTML = scene.objects.length ? scene.objects.map((obj) => `
    <div class="object-row"><span class="object-icon">${obj.type === "target" ? "◎" : obj.type === "platform" ? "▰" : obj.type === "text" ? "T" : obj.type === "spawn" ? "⌖" : "◇"}</span>
      <span><b>${escapeHtml(obj.name)}</b><small>${escapeHtml(obj.type)} · x ${obj.x}, y ${obj.y}</small></span><span class="object-state">${obj.visible ? "Видим" : "Скрыт"}</span>
    </div>`).join("") : '<p class="muted small">Пока нет объектов. Добавь первый справа.</p>';
  $("#sceneBlocks").innerHTML = scene.blocks.length ? scene.blocks.map((block) => `
    <div class="block-row"><span class="block-dot"></span><span><b>${escapeHtml(block.event)}</b><small>${escapeHtml(block.when || "любое событие")} → ${escapeHtml(block.action)}</small></span></div>`).join("") : '<p class="muted small">Событий пока нет. Добавь блок ниже.</p>';
  $("#sceneSelector").innerHTML = project.scenes.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === activeSceneId ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("");
  $("#exportStatus").textContent = "Изменения сохраняются в этом браузере.";
  persistProject();
}

function renderAvatarFigure(avatar = {}) {
  const preset = ["hero", "robot", "runner"].includes(avatar.preset) ? avatar.preset : "hero";
  const color = /^#[0-9a-f]{6}$/i.test(avatar.color || "") ? avatar.color : "#35c9a5";
  const accent = /^#[0-9a-f]{6}$/i.test(avatar.accent || "") ? avatar.accent : "#e8edf2";
  const outfit = ["explorer", "armor", "sport"].includes(avatar.outfit) ? avatar.outfit : "explorer";
  const accessory = ["none", "visor", "cap"].includes(avatar.accessory) ? avatar.accessory : "none";
  return '<div class="editor-avatar-stage" aria-label="Персонаж на сцене"><canvas class="avatar-3d-canvas" hidden></canvas><div class="editor-avatar wood-mannequin preset-' + preset + ' outfit-' + outfit + ' accessory-' + accessory + '" style="--avatar-color:' + color + ';--avatar-accent:' + accent + '"><i class="avatar-head"></i><i class="avatar-neck"></i><i class="avatar-accessory"></i><i class="avatar-body"></i><i class="avatar-joint joint-shoulder-left"></i><i class="avatar-joint joint-shoulder-right"></i><i class="avatar-arm arm-left"></i><i class="avatar-arm arm-right"></i><i class="avatar-joint joint-elbow-left"></i><i class="avatar-joint joint-elbow-right"></i><i class="avatar-hand hand-left"></i><i class="avatar-hand hand-right"></i><i class="avatar-joint joint-waist"></i><i class="avatar-joint joint-hip-left"></i><i class="avatar-joint joint-hip-right"></i><i class="avatar-leg leg-left"></i><i class="avatar-leg leg-right"></i><i class="avatar-joint joint-knee-left"></i><i class="avatar-joint joint-knee-right"></i><i class="avatar-joint joint-ankle-left"></i><i class="avatar-joint joint-ankle-right"></i></div><small>АВАТАР</small></div>';
}
function saveAvatarSettings() {
  if (!project) return;
  try {
    project = updateEditorAvatar(project, {
      preset: $("#avatarPreset")?.value,
      color: $("#avatarColor")?.value,
      accent: $("#avatarAccent")?.value,
      outfit: $("#avatarOutfit")?.value,
      accessory: $("#avatarAccessory")?.value,
    });
    persistProject();
    const stageAvatar = editorRoot.querySelector(".editor-avatar-stage");
    if (stageAvatar) stageAvatar.outerHTML = renderAvatarFigure(project.avatar);
    const cardAvatar = editorRoot.querySelector(".avatar-preview-card .editor-avatar");
    if (cardAvatar) {
      cardAvatar.className = "editor-avatar preset-" + project.avatar.preset + " outfit-" + (project.avatar.outfit || "explorer") + " accessory-" + (project.avatar.accessory || "none");
      const accessoryNode = cardAvatar.querySelector(".avatar-accessory");
      if (!accessoryNode) cardAvatar.insertAdjacentHTML("afterbegin", '<i class="avatar-accessory"></i>');
      cardAvatar.style.setProperty("--avatar-color", project.avatar.color);
      cardAvatar.style.setProperty("--avatar-accent", project.avatar.accent);
    }
    notify("Внешний вид персонажа сохранён.");
  } catch (error) { notify(error.message); }
}

function addObject(type) {
  if (!project || !currentScene()) return;
  const count = currentScene().objects.length + 1;
  const names = { target: "Цель " + count, platform: "Платформа " + count, spawn: "Точка появления " + count, text: "Текст " + count, sprite: "Объект " + count };
  const id = type + "_" + count;
  try {
    project = addSceneObject(project, activeSceneId, { id, type, name: names[type], x: 0, y: count * 1.5, z: 0, scale: 1 });
    persistProject();
    renderEditor(); notify("Объект добавлен.");
  } catch (error) { notify(error.message); }
}
function addBlock(event, action, when, targetId) {
  if (!project || !currentScene()) return;
  const count = currentScene().blocks.length + 1;
  try {
    project = addActionBlock(project, activeSceneId, { id: "block_" + count, event, action, when, targetId: targetId || null, value: action === "addScore" ? 1 : 1 });
    persistProject();
    renderEditor(); notify("Блок события добавлен.");
  } catch (error) { notify(error.message); }
}

function applyPendingSeatedPose() {
  if (!pendingSeatedPose) return false;
  const canvas = editorRoot.querySelector(".scene-stage .avatar-3d-canvas");
  if (canvas?.dataset.ready !== "1" || typeof canvas.setSeatedPose !== "function") {
    motionAvatarStatus = "initializing";
    return false;
  }
  const applied = canvas.setSeatedPose(pendingSeatedPose);
  motionAvatarStatus = applied ? (pendingSeatedPose.ready ? "ready" : "tracking") : "unavailable";
  return applied;
}

function startPreview() {
  if (!project || !currentScene()) { notify("Сначала создай проект."); return; }
  previewActive = true;
  pendingSeatedPose = null;
  motionAvatarStatus = "waiting";
  motionBridge.reset();
  previewRuntime = createGameRuntime(project, activeSceneId);
  previewRuntime = dispatchGameEvent(previewRuntime, "onStart");
  previewScore = previewRuntime.score;
  previewLastFrame = 0;
  renderPreview();
  previewFrameId = requestAnimationFrame(previewTick);
  // Request motion capture only after the player deliberately starts a motion-enabled game.
  if (project.game.supportedInputs.includes("motion")) {
    queueMicrotask(() => { if (previewActive) toggleMotionCamera(); });
  }
}
function renderPreview() {
  const scene = currentScene();
  const stage = editorRoot.querySelector(".scene-stage");
  if (!scene || !stage) return;
  const runtimeObjects = previewRuntime?.objects ?? Object.fromEntries(scene.objects.map((obj) => [obj.id, obj]));
  const visible = Object.values(runtimeObjects).filter((obj) => obj.visible);
  stage.classList.add("preview-mode");
  stage.innerHTML = `<div class="preview-hud"><b>ПРЕДПРОСМОТР · ФИЗИКА</b><span id="motionInputStatus">ДВИЖЕНИЕ: ОЖИДАНИЕ КАМЕРЫ</span><span>Очки: <strong id="previewScore">${previewScore}</strong></span><button type="button" id="toggleMotionProfile">Режим: стоя</button><button type="button" id="toggleMotionCamera">Включить камеру</button><button type="button" id="stopPreview">Остановить</button></div>` + renderAvatarFigure(project.avatar) + visible.map((obj) => {
    const left = Math.max(2, Math.min(98, (obj.x + 10) * 5));
    const top = Math.max(8, Math.min(95, (10 - obj.y) * 5));
    const glyph = obj.type === "target" ? "◎" : obj.type === "platform" ? "▰" : obj.type === "spawn" ? "⌖" : obj.type === "text" ? "T" : "◇";
    return `<button type="button" class="preview-object preview-${escapeHtml(obj.type)}" data-preview-object="${escapeHtml(obj.id)}" style="left:${left}%;top:${top}%"><span>${glyph}</span><small>${escapeHtml(obj.name)}</small></button>`;
  }).join("") + (visible.length ? "" : '<p class="preview-empty">Добавь объекты в сцену, чтобы увидеть игру.</p>');
  ensureMotionVideo(stage);
}
function ensureMotionVideo(stage) {
  if (!motionVideoElement) {
    motionVideoElement = document.createElement("video");
    motionVideoElement.id = "creatorMotionVideo";
    motionVideoElement.autoplay = true;
    motionVideoElement.muted = true;
    motionVideoElement.playsInline = true;
    Object.assign(motionVideoElement.style, {
      position: "absolute", right: "10px", bottom: "10px", width: "min(28%, 150px)",
      aspectRatio: "3 / 4", objectFit: "cover", borderRadius: "10px",
      border: "1px solid #7ebcff", background: "#07101d", zIndex: "4",
      display: "none", transform: "scaleX(-1)",
    });
  }
  stage.appendChild(motionVideoElement);
  const cameraButton = stage.querySelector("#toggleMotionCamera");
  if (cameraButton) cameraButton.textContent = motionCamera.running ? "Отключить камеру" : "Включить камеру";
  const profileButton = stage.querySelector("#toggleMotionProfile");
  if (profileButton) profileButton.textContent = motionCamera.profile === "seated" ? "Режим: сидя" : "Режим: стоя";
}
async function toggleMotionCamera() {
  const button = editorRoot.querySelector("#toggleMotionCamera");
  if (motionCamera.running) {
    motionCamera.stop();
    motionBridge.reset();
    seatedPoseSmoother.reset();
    pendingSeatedPose = null;
    motionAvatarStatus = "waiting";
    editorRoot.querySelector(".scene-stage .avatar-3d-canvas")?.clearSeatedPose?.();
    motionLastFrameAt = 0;
    if (motionVideoElement) motionVideoElement.style.display = "none";
    if (button) button.textContent = "Включить камеру";
    notify("Камера отключена.");
    return;
  }
  try {
    const stage = editorRoot.querySelector(".scene-stage");
    ensureMotionVideo(stage);
    motionVideoElement.style.display = "block";
    if (button) button.disabled = true;
    await motionCamera.start(motionVideoElement, (frame) => {
      const now = Date.now();
      motionBridge.ingest(frame, now);
      motionLastFrameAt = now;
      motionProfile = frame.profile === "seated" ? "сидя" : "стоя";
      if (frame.profile === "seated") {
        const mappedPose = mapSeatedMotionToAvatarPose(frame, { mirrorX: true });
        pendingSeatedPose = seatedPoseSmoother.update(mappedPose, now);
        motionAvatarStatus = mappedPose.ready ? "initializing" : "tracking";
        applyPendingSeatedPose();
      } else {
        pendingSeatedPose = null;
        motionAvatarStatus = "unsupported-profile";
        editorRoot.querySelector(".scene-stage .avatar-3d-canvas")?.clearSeatedPose?.();
      }
    });
    if (button) { button.disabled = false; button.textContent = "Отключить камеру"; }
    notify("Камера подключена. Движения управляют событиями игры.");
  } catch (error) {
    motionCamera.stop();
    if (motionVideoElement) motionVideoElement.style.display = "none";
    if (button) { button.disabled = false; button.textContent = "Включить камеру"; }
    notify(error?.message || "Не удалось подключить камеру.");
  }
}
function previewTick(timestamp) {
  if (!previewActive || !previewRuntime) return;
  const delta = previewLastFrame ? (timestamp - previewLastFrame) / 1000 : 0;
  previewLastFrame = timestamp;
  previewRuntime = stepGameRuntime(previewRuntime, delta);
  const stage = editorRoot.querySelector(".scene-stage");
  if (stage) {
    applyPendingSeatedPose();
    const objects = Object.values(previewRuntime.objects);
    const visibilityChanged = objects.some((obj) => Boolean(stage.querySelector('[data-preview-object="' + obj.id + '"]')) !== obj.visible);
    if (visibilityChanged) renderPreview();
    else {
      for (const obj of objects) {
        const node = stage.querySelector('[data-preview-object="' + obj.id + '"]');
        if (!node) continue;
        node.style.left = Math.max(2, Math.min(98, (obj.x + 10) * 5)) + "%";
        node.style.top = Math.max(8, Math.min(95, (10 - obj.y) * 5)) + "%";
      }
    }
    const score = stage.querySelector("#previewScore");
    if (score && score.textContent !== String(previewRuntime.score)) score.textContent = String(previewRuntime.score);
    const motionStatus = stage.querySelector("#motionInputStatus");
    if (motionStatus) {
      const fresh = Date.now() - motionLastFrameAt < 500;
      const avatarLabel = motionAvatarStatus === "ready" ? "АВАТАР: ГОТОВ" : motionAvatarStatus === "initializing" ? "АВАТАР: ЗАГРУЗКА" : motionAvatarStatus === "tracking" ? "АВАТАР: ОЖИДАЕТ ПЛЕЧИ" : motionAvatarStatus === "unavailable" ? "АВАТАР: НЕДОСТУПЕН" : motionAvatarStatus === "unsupported-profile" ? "АВАТАР: НУЖЕН РЕЖИМ СИДЯ" : "АВАТАР: ОЖИДАНИЕ";
      motionStatus.textContent = fresh ? "ДВИЖЕНИЕ: ПОДКЛЮЧЕНО · " + motionProfile + " · " + avatarLabel : motionCamera.running ? "ДВИЖЕНИЕ: НЕТ НОВЫХ КАДРОВ · " + avatarLabel : "ДВИЖЕНИЕ: ОЖИДАНИЕ КАМЕРЫ";
    }
  }
  previewFrameId = requestAnimationFrame(previewTick);
}
function stopPreview() {
  previewActive = false;
  motionCamera.stop();
  motionBridge.reset();
  seatedPoseSmoother.reset();
  pendingSeatedPose = null;
  motionAvatarStatus = "waiting";
  editorRoot.querySelector(".scene-stage .avatar-3d-canvas")?.clearSeatedPose?.();
  motionLastFrameAt = 0;
  if (motionVideoElement) motionVideoElement.style.display = "none";
  if (previewFrameId) cancelAnimationFrame(previewFrameId);
  previewFrameId = 0; previewRuntime = null; previewLastFrame = 0;
  renderEditor();
}

function persistProject() {
  if (!project) return;
  const snapshot = { schemaVersion: 1, project, activeSceneId, templateId: selectedTemplate?.id ?? null, updatedAt: Date.now() };
  try {
    localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(snapshot));
    const previous = readStoredJson(PROJECTS_STORAGE_KEY, []);
    const list = Array.isArray(previous) ? previous.filter((item) => item?.project?.game?.id !== project.game.id) : [];
    list.unshift(snapshot);
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(list.slice(0, 40)));
    hasSavedProject = true;
  } catch { notify("Не удалось сохранить проект. Проверь свободное место в браузере."); }
}
function renderMyGames() {
  const root = document.querySelector("#myGamesGrid");
  if (!root) return;
  const saved = readStoredJson(PROJECTS_STORAGE_KEY, []);
  const projects = Array.isArray(saved) ? saved.filter((item) => item?.project?.game?.id && typeof item.project.game.title === "string") : [];
  if (!projects.length) {
    root.innerHTML = '<div class="empty-state"><div class="empty-icon">✦</div><h2>Здесь пока пусто</h2><p>Создай игру из шаблона — и она появится в этой коллекции.</p><button class="primary" data-nav="catalog">Найти игру</button></div>';
    return;
  }
  root.innerHTML = projects.map((item) => {
    const p = item.project;
    const date = new Date(item.updatedAt || Date.now()).toLocaleDateString("ru-RU");
    return '<article class="my-game-card"><div class="my-game-art">◇</div><div class="my-game-info"><h3>' + escapeHtml(p.game.title) + '</h3><p>Сцен: ' + p.scenes.length + ' · Обновлено: ' + date + '</p><div class="my-game-actions"><button class="primary" data-open-project="' + escapeHtml(p.game.id) + '">Открыть</button><button class="outline" data-delete-project="' + escapeHtml(p.game.id) + '">Удалить</button></div></div></article>';
  }).join("");
}
function openSavedProject(id) {
  const saved = readStoredJson(PROJECTS_STORAGE_KEY, []);
  const item = Array.isArray(saved) ? saved.find((entry) => entry?.project?.game?.id === id) : null;
  if (!item || !validateEditorProject(item.project)) { notify("Не удалось открыть этот проект."); return; }
  project = item.project;
  activeSceneId = project.scenes.some((scene) => scene.id === item.activeSceneId) ? item.activeSceneId : project.scenes[0].id;
  selectedTemplate = item.templateId ? gameCatalog.get(item.templateId) : null;
  try { localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(item)); } catch {}
  hasSavedProject = true; showView("editor"); renderEditor(); notify("Проект открыт.");
}
function deleteSavedProject(id) {
  const saved = readStoredJson(PROJECTS_STORAGE_KEY, []);
  if (!Array.isArray(saved)) return;
  try { localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(saved.filter((item) => item?.project?.game?.id !== id))); } catch {}
  if (project?.game?.id === id) { project = null; selectedTemplate = null; activeSceneId = null; hasSavedProject = false; }
  renderMyGames(); notify("Проект удалён из списка.");
}
function restoreProject() {
  try {
    const raw = localStorage.getItem(PROJECT_STORAGE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    const candidate = saved?.project ?? saved;
    if (!validateEditorProject(candidate)) return false;
    if (!candidate.scenes.length) return false;
    project = candidate;
    activeSceneId = candidate.scenes.some((scene) => scene.id === saved.activeSceneId) ? saved.activeSceneId : candidate.scenes[0].id;
    selectedTemplate = saved.templateId ? gameCatalog.get(saved.templateId) : gameCatalog.list().find((item) => JSON.stringify(item.supportedInputs) === JSON.stringify(candidate.game.supportedInputs)) ?? null;
    hasSavedProject = true;
    return true;
  } catch {
    try { localStorage.removeItem(PROJECT_STORAGE_KEY); } catch {}
    hasSavedProject = false;
    return false;
  }
}

catalogRoot.addEventListener("click", (event) => {
  const resume = event.target.closest("[data-continue-project]");
  if (resume && restoreProject()) { showView("editor"); renderEditor(); notify("Последний проект восстановлен."); return; }
  const favoriteButtonNode = event.target.closest("[data-favorite-template]");
  if (favoriteButtonNode) { toggleFavorite(favoriteButtonNode.dataset.favoriteTemplate); return; }
  const detailsButton = event.target.closest("[data-details-template]");
  if (detailsButton) { showTemplateDetails(detailsButton.dataset.detailsTemplate); return; }
  const playButton = event.target.closest("[data-play-template]");
  if (playButton) { createFromTemplate(playButton.dataset.playTemplate, true); return; }
  const button = event.target.closest("[data-create-template]");
  if (button) createFromTemplate(button.dataset.createTemplate);
});
document.querySelectorAll("[data-category]").forEach((button) => button.addEventListener("click", () => renderCatalog($("#catalogSearch").value, button.dataset.category)));
document.querySelectorAll("[data-scroll-games]").forEach((button) => button.addEventListener("click", () => $("#gamesSection").scrollIntoView({ behavior: "smooth", block: "start" })));
document.addEventListener("click", (event) => {
  const openProjectButton = event.target.closest("[data-open-project]");
  if (openProjectButton) { openSavedProject(openProjectButton.dataset.openProject); return; }
  const deleteProjectButton = event.target.closest("[data-delete-project]");
  if (deleteProjectButton) { deleteSavedProject(deleteProjectButton.dataset.deleteProject); return; }
  if (event.target.closest("#playPreview")) { startPreview(); return; }
  if (event.target.closest("#toggleMotionProfile")) {
    const nextProfile = motionCamera.setProfile(motionCamera.profile === "standing" ? "seated" : "standing");
    motionProfile = nextProfile === "seated" ? "сидя" : "стоя";
    const profileButton = editorRoot.querySelector("#toggleMotionProfile");
    if (profileButton) profileButton.textContent = nextProfile === "seated" ? "Режим: сидя" : "Режим: стоя";
    notify(nextProfile === "seated" ? "Включён режим управления сидя." : "Включён режим управления стоя.");
    return;
  }
  if (event.target.closest("#toggleMotionCamera")) { toggleMotionCamera(); return; }
  if (event.target.closest("#stopPreview")) { stopPreview(); return; }
  const previewObject = event.target.closest("[data-preview-object]");
  if (previewObject && previewActive) {
    previewRuntime = dispatchGameEvent(previewRuntime, "onTap", { targetId: previewObject.dataset.previewObject });
    previewScore = previewRuntime.score;
    renderPreview();
    notify("Событие касания обработано.");
    return;
  }
  const nav = event.target.closest("[data-nav]");
  if (nav) {
    if (nav.dataset.nav !== "editor" && previewActive) stopPreview();
    showView(nav.dataset.nav);
    if (nav.dataset.nav === "my-games") renderMyGames();
  }
  if (event.target.closest("[data-go-catalog]")) {
    if (previewActive) stopPreview();
    showView("catalog");
  }
  const object = event.target.closest("[data-add-object]");
  if (object) addObject(object.dataset.addObject);
  const block = event.target.closest("[data-add-block]");
  if (block) {
    const scene = currentScene();
    const targetId = scene?.objects[0]?.id;
    const spec = {
      "start-score": ["onStart", "addScore", null, null],
      "tap-score": ["onTap", "addScore", null, null],
      "reach-target": ["onMotionAction", "addScore", "reach.left", null],
      "hands-up": ["onGesture", "addScore", "hands.up", null],
      "move-target": ["onMotionAction", "moveObject", "reach.right", targetId],
    }[block.dataset.addBlock];
    if (spec) addBlock(...spec);
  }
});
$("#catalogSearch").addEventListener("input", (event) => renderCatalog(event.target.value, activeCategory));
document.querySelector("#openProfile")?.addEventListener("click", openLocalProfile);
updateProfileButton();
document.addEventListener("change", (event) => {
  if (event.target.id === "sceneSelector") { activeSceneId = event.target.value; renderEditor(); return; }
  if (["avatarPreset", "avatarColor", "avatarAccent", "avatarOutfit", "avatarAccessory"].includes(event.target.id)) saveAvatarSettings();
});
document.addEventListener("click", (event) => { if (event.target.closest("#addScene")) {
  if (!project) return;
  const id = "scene_" + (project.scenes.length + 1);
  project = addEditorScene(project, { id, name: "Сцена " + (project.scenes.length + 1) });
  activeSceneId = id; persistProject(); renderEditor(); notify("Новая сцена добавлена.");
} });
document.addEventListener("click", (event) => { if (event.target.closest("#renameProject")) {
  if (!project) return;
  const title = prompt("Название игры", project.game.title);
  if (!title?.trim()) return;
  const manifest = gameCatalog.createManifest(selectedTemplate.id, {
    id: project.game.id, title: title.trim().slice(0, 60), creator: project.game.creator, version: project.game.version,
  });
  project = Object.freeze({ ...project, game: manifest });
  persistProject(); renderEditor(); notify("Название обновлено.");
} });
$("#exportProject").addEventListener("click", () => {
  if (!project) return;
  try {
    validateEditorProject(project);
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = project.game.id + ".game-project.json";
    link.click(); URL.revokeObjectURL(url);
    $("#exportStatus").textContent = "Файл проекта подготовлен.";
    notify("Проект экспортирован в JSON.");
  } catch (error) { notify("Не удалось проверить проект: " + error.message); }
});
editorRoot.addEventListener("pointerdown", (event) => {
  const object = event.target.closest("[data-scene-object]");
  if (!object || !currentScene()) return;
  event.preventDefault();
  const stage = object.closest(".scene-stage");
  dragState = { id: object.dataset.sceneObject, stage, object, pointerId: event.pointerId };
  object.classList.add("dragging");
  object.setPointerCapture?.(event.pointerId);
});
editorRoot.addEventListener("pointermove", (event) => {
  if (!dragState || event.pointerId !== dragState.pointerId) return;
  const rect = dragState.stage.getBoundingClientRect();
  const x = Math.max(2, Math.min(98, (event.clientX - rect.left) / rect.width * 100));
  const y = Math.max(5, Math.min(95, (event.clientY - rect.top) / rect.height * 100));
  dragState.object.style.left = x + "%";
  dragState.object.style.top = y + "%";
});
function finishObjectDrag(event) {
  if (!dragState || (event && event.pointerId !== dragState.pointerId)) return;
  const rect = dragState.stage.getBoundingClientRect();
  const left = parseFloat(dragState.object.style.left) / 100;
  const top = parseFloat(dragState.object.style.top) / 100;
  const x = Math.max(-10, Math.min(10, left * 20 - 10));
  const y = Math.max(-10, Math.min(10, 10 - top * 20));
  const id = dragState.id;
  dragState = null;
  try { project = updateSceneObject(project, activeSceneId, id, { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) }); persistProject(); renderEditor(); notify("Положение объекта сохранено."); }
  catch (error) { renderEditor(); notify(error.message); }
}
editorRoot.addEventListener("pointerup", finishObjectDrag);
editorRoot.addEventListener("pointercancel", finishObjectDrag);
$("#backHome").addEventListener("click", () => { window.location.href = "./index.html"; });
hasSavedProject = restoreProject();
renderCatalog();
renderEditor();
