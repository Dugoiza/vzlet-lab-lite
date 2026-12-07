(function (root) {
  "use strict";
  const VZ = root.VZ;
  const byId = id => document.getElementById(id);
  function applyQuality(enabled) {
    document.documentElement.classList.toggle("low-detail", enabled);
    byId("home-quality").setAttribute("aria-pressed", String(enabled));
  }
  function init() {
    const task = VZ.classroom?.currentAssignment();
    const model = VZ.ui.State.model;
    byId("home-context").textContent = task ? "Задание учителя" : "Личный проект";
    byId("home-title").textContent = task ? task.title : model.name;
    byId("home-detail").textContent = task
      ? [task.group, task.due && "Срок · " + task.due].filter(Boolean).join(" · ")
      : "Размах " + VZ.core.F.mm(VZ.core.wingGeometry(model).installedSpan || 0) + " мм · " + VZ.core.AIRFOILS[model.wing.airfoil].name;
    const first = byId("home-main"), second = byId("home-second");
    first.textContent = task ? "Открыть задание →" : "Продолжить проект →";
    second.textContent = task ? "Мой проект" : "Мои задания";
    first.onclick = () => task ? VZ.classroom.openAssignment(task.id) : VZ.ui.go("builder");
    byId("home-teacher-videos").onclick = () => VZ.classroom.openTeacherCourse();
    const presBtn = byId("home-presentations");
    if (presBtn) presBtn.onclick = () => VZ.classroom.openPresentations();
    second.onclick = () => task ? VZ.ui.go("builder") : VZ.classroom.openAssignment(null);
    applyQuality(localStorage.getItem("vzlet_low_detail") === "1");
    byId("home-quality").onclick = () => {
      const enabled = !document.documentElement.classList.contains("low-detail");
      localStorage.setItem("vzlet_low_detail", enabled ? "1" : "0");
      applyQuality(enabled);
    };
  }
  document.addEventListener("DOMContentLoaded", () => {
    const checkHome = () => { if (!document.hidden && VZ.ui.State.screen === "home") init(); };
    setInterval(checkHome, 15000);
    window.addEventListener("focus", checkHome);
    window.addEventListener("storage", checkHome);
    applyQuality(localStorage.getItem("vzlet_low_detail") === "1");
    const dialog = byId("section-dialog");
    const query = byId("section-query");
    const list = byId("section-links");
    const normalize = value => value.toLocaleLowerCase("ru").replace(/ё/g, "е").trim();
    function filterSections() {
      const words = normalize(query.value).split(/\s+/);
      list.replaceChildren();
      const groups = new Map();
      for (const screen of VZ.ui.screens) {
        const terms = normalize([screen.label, screen.tab, screen.group, screen.keywords].join(" "));
        if (!words.every(word => terms.includes(word))) continue;
        let group = groups.get(screen.group);
        if (!group) {
          group = document.createElement("section");
          const heading = document.createElement("h3");
          heading.textContent = screen.group;
          group.append(heading);
          groups.set(screen.group, group);
          list.append(group);
        }
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.sectionId = screen.id;
        button.setAttribute("aria-current", String(screen.id === VZ.ui.State.screen));
        button.innerHTML = VZ.ui.icon(screen.icon, 18);
        button.append(screen.label);
        group.append(button);
      }
      byId("section-empty").hidden = groups.size > 0;
    }
    function openSections() {
      query.value = "";
      filterSections();
      if (!dialog.open) dialog.showModal();
      query.focus();
    }
    list.addEventListener("click", event => {
      const button = event.target.closest("[data-section-id]");
      if (!button) return;
      dialog.close();
      VZ.ui.go(button.dataset.sectionId);
    });
    query.addEventListener("input", filterSections);
    query.addEventListener("keydown", event => {
      const first = list.querySelector("button");
      if (!first) return;
      if (event.key === "Enter" || event.key === "ArrowDown") {
        event.preventDefault();
        if (event.key === "Enter") first.click();
        else first.focus();
      }
    });
    byId("section-menu").onclick = openSections;
    byId("home-open-sections").onclick = openSections;
    byId("section-close").onclick = () => dialog.close();
    document.addEventListener("keydown", event => {
      if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.shiftKey || event.code !== "KeyK") return;
      if (document.querySelector("dialog[open]") && !dialog.open) return;
      event.preventDefault();
      openSections();
    });
  });
  VZ.home = { init };
})(globalThis);
