/* Use the release appearance and normalize preferences from earlier versions. */
(function (root) {
  "use strict";
  const page = root.document?.documentElement;
  if (page) {
    page.dataset.theme = "bench";
    page.dataset.classroomStyle = "";
  }

  try {
    const storage = root.localStorage;
    if (storage?.getItem("vzlet_theme") !== "bench") {
      storage?.setItem("vzlet_theme", "bench");
    }
  } catch {
    // The default appearance also works when the browser blocks storage.
  }
})(globalThis);
