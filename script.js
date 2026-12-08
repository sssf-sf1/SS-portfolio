const menuButton = document.querySelector(".menu-toggle");
const mobileMenu = document.querySelector(".mobile-nav");

if (menuButton && mobileMenu) {
  const closeMenu = () => {
    menuButton.setAttribute("aria-expanded", "false");
    mobileMenu.classList.remove("is-open");
    document.body.classList.remove("menu-open");
  };

  menuButton.addEventListener("click", () => {
    const isOpen = menuButton.getAttribute("aria-expanded") === "true";
    menuButton.setAttribute("aria-expanded", String(!isOpen));
    mobileMenu.classList.toggle("is-open", !isOpen);
    document.body.classList.toggle("menu-open", !isOpen);
  });

  mobileMenu.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", closeMenu);
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 980) closeMenu();
  });
}

const revealArea = document.querySelector("[data-reveal-area]");
let revealTimer;

if (revealArea && window.matchMedia("(hover: hover)").matches) {
  let targetX = revealArea.clientWidth / 2;
  let targetY = revealArea.clientHeight / 2;
  let currentX = targetX;
  let currentY = targetY;
  let previousX = currentX;
  let previousY = currentY;
  let frameId;

  const renderReveal = () => {
    currentX += (targetX - currentX) * 0.075;
    currentY += (targetY - currentY) * 0.075;

    const drift = Math.max(-7, Math.min(7, (currentX - previousX) * 0.35));
    const x = (currentX / revealArea.clientWidth) * 100;
    const y = (currentY / revealArea.clientHeight) * 100;

    revealArea.style.setProperty("--x", `${x}%`);
    revealArea.style.setProperty("--y", `${y}%`);
    revealArea.style.setProperty("--spot-rotation", `${-4 + drift}deg`);

    previousX = currentX;
    previousY = currentY;

    if (
      Math.abs(targetX - currentX) > 0.1 ||
      Math.abs(targetY - currentY) > 0.1
    ) {
      frameId = window.requestAnimationFrame(renderReveal);
    } else {
      frameId = null;
    }
  };

  const updateReveal = (event) => {
    const bounds = revealArea.getBoundingClientRect();
    targetX = event.clientX - bounds.left;
    targetY = event.clientY - bounds.top;

    revealArea.classList.add("is-revealing");

    window.clearTimeout(revealTimer);
    revealTimer = window.setTimeout(() => {
      revealArea.classList.remove("is-revealing");
    }, 4200);

    if (!frameId) {
      frameId = window.requestAnimationFrame(renderReveal);
    }
  };

  revealArea.addEventListener("pointermove", updateReveal);
  revealArea.addEventListener("pointerleave", () => {
    window.clearTimeout(revealTimer);
    revealTimer = window.setTimeout(() => {
      revealArea.classList.remove("is-revealing");
    }, 3600);
  });
}

document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener("click", (event) => {
    const targetId = link.getAttribute("href");
    const target = document.querySelector(targetId);

    if (!target || targetId === "#") return;

    event.preventDefault();
    target.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth"
    });
  });
});