import { useTheme } from "@/lib/ThemeContext";

// Same palette as the --ui-* variables of src/index.css, for canvas / SVG charts that need plain colours.
export const UI_COLORS = {
  dark: { bg: "#090D16", inset: "#0B111C", panel: "#111827", raised: "#182234", line: "#1F2937", strong: "#F9FAFB", body: "#D1D5DB", muted: "#9CA3AF", subtle: "#6B7280" },
  light: { bg: "#F3F6FA", inset: "#F8FAFC", panel: "#FFFFFF", raised: "#ECF1F7", line: "#DFE5ED", strong: "#0B1220", body: "#1F2937", muted: "#475569", subtle: "#64748B" },
};

export function useUiColors() {
  const { theme } = useTheme();
  return UI_COLORS[theme === "dark" ? "dark" : "light"];
}
