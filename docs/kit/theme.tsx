import { Icons } from "./icons";
import { style } from "./style";

/** Switches `.dark` on `<html>`, remembered as `theme`. */
export function ThemeToggle() {
  const toggle = () => {
    const dark = document.documentElement.classList.toggle("dark");

    try {
      localStorage.setItem("theme", dark ? "dark" : "light");
    } catch {}
  };

  return (
    <button type="button" aria-label="Toggle theme" onClick={toggle} _icon>
      <span _light><Icons.Sun size={18} /></span>
      <span _night><Icons.Moon size={18} /></span>
    </button>
  );
}

style(ThemeToggle, $ => ({
  _span: { display: "grid" },
  _light: { $dark: { display: "none" } },
  _night: { display: "none", $dark: { display: "grid" } },
}));
