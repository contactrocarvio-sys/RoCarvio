let activeLock = null;
let storedScrollY = 0;
let storedBodyStyles = null;

const captureBodyStyles = (body) => ({
  position: body.style.position,
  top: body.style.top,
  left: body.style.left,
  right: body.style.right,
  width: body.style.width,
});

const restoreBodyStyles = (body, styles) => {
  Object.entries(styles || {}).forEach(([property, value]) => {
    body.style[property] = value || "";
  });
};

export const lockPageForModal = (lockName) => {
  const name = String(lockName || "modal");
  if (activeLock === name) return;
  if (activeLock) return;

  const root = document.documentElement;
  const body = document.body;
  storedScrollY = window.scrollY || window.pageYOffset || 0;
  storedBodyStyles = captureBodyStyles(body);
  activeLock = name;

  root.classList.add("modal-page-locked");
  body.classList.add("modal-page-locked");
  body.style.position = "fixed";
  body.style.top = `-${storedScrollY}px`;
  body.style.left = "0";
  body.style.right = "0";
  body.style.width = "100%";
};

export const unlockPageForModal = (lockName) => {
  const name = String(lockName || "modal");
  if (activeLock !== name) return;

  const root = document.documentElement;
  const body = document.body;
  root.classList.remove("modal-page-locked");
  body.classList.remove("modal-page-locked");
  restoreBodyStyles(body, storedBodyStyles);
  activeLock = null;
  storedBodyStyles = null;
  window.scrollTo(0, storedScrollY);
};
