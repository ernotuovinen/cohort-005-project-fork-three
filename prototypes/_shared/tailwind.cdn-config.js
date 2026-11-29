// Source: app/app.css @theme inline block @ 7cbed21, 2026-11-29. Tailwind Play CDN config (v3 syntax).
// Load AFTER the CDN script: it reads tailwind.config at that point.
tailwind.config = { darkMode: "class", theme: { extend: {
  fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
  borderRadius: { sm: "calc(var(--radius) - 4px)", md: "calc(var(--radius) - 2px)", lg: "var(--radius)", xl: "calc(var(--radius) + 4px)" },
  colors: {
    background: "var(--background)", foreground: "var(--foreground)",
    card: { DEFAULT: "var(--card)", foreground: "var(--card-foreground)" },
    popover: { DEFAULT: "var(--popover)", foreground: "var(--popover-foreground)" },
    primary: { DEFAULT: "var(--primary)", foreground: "var(--primary-foreground)" },
    secondary: { DEFAULT: "var(--secondary)", foreground: "var(--secondary-foreground)" },
    muted: { DEFAULT: "var(--muted)", foreground: "var(--muted-foreground)" },
    accent: { DEFAULT: "var(--accent)", foreground: "var(--accent-foreground)" },
    destructive: "var(--destructive)", border: "var(--border)", input: "var(--input)", ring: "var(--ring)",
    sidebar: { DEFAULT: "var(--sidebar)", foreground: "var(--sidebar-foreground)", primary: "var(--sidebar-primary)",
      "primary-foreground": "var(--sidebar-primary-foreground)", accent: "var(--sidebar-accent)",
      "accent-foreground": "var(--sidebar-accent-foreground)", border: "var(--sidebar-border)", ring: "var(--sidebar-ring)" },
  },
} } };
