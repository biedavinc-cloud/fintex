import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/lib/ThemeContext";

export default function ThemeToggle({ className = "", tone = "site" }) {
  const { theme, toggle } = useTheme();

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === "dark" ? "Switch to day mode" : "Switch to night mode"}
      title={theme === "dark" ? "Day mode" : "Night mode"}
      className={`grid h-9 w-9 shrink-0 place-items-center transition-colors ${
        tone === "app"
          ? "border border-ui-line text-ui-muted hover:border-[#10B981]/60 hover:text-ui-strong"
          : "rounded-full border border-border text-ink/60 hover:border-brand hover:text-brand"
      } ${className}`}
    >
      <Sun className="h-4 w-4 dark:hidden" />
      <Moon className="hidden h-4 w-4 dark:block" />
    </button>
  );
}