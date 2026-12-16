try {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.setAttribute("content", localStorage.getItem("color-scheme") ?? "light dark");
} catch {}
