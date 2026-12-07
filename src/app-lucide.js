/* Lucide artwork is bundled from src/vendor/lucide at build time. */
(function (root) {
  "use strict";

  const VZ = root.VZ = root.VZ || {};

  function svg(name, size = 16) {
    const artwork = VZ.lucideAssets;
    if (!artwork || !Object.hasOwn(artwork, name)) throw new Error("Unknown Lucide icon: " + name);
    return artwork[name].trim().replace(/^<svg\b[^>]*>/, opening => opening
      .replace("<svg", '<svg aria-hidden="true" focusable="false" data-lucide="' + name + '"')
      .replace(/\b(width|height)="24"/g, '$1="' + size + '"'));
  }

  function hydrate(scope) {
    for (const placeholder of scope.querySelectorAll("[data-control-icon]")) {
      placeholder.innerHTML = svg(placeholder.dataset.controlIcon, Number(placeholder.dataset.iconSize) || 16);
    }
  }

  VZ.lucide = { svg, hydrate };
})(typeof globalThis !== "undefined" ? globalThis : window);
