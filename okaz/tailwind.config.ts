import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        emerald: { deep: "#064B35" },
        brand: { DEFAULT: "#08764F", dark: "#064B35", 50: "#EAF5F0", 100: "#CFE8DC" },
        gold: { DEFAULT: "#D9B36C", light: "#F1E2BF", dark: "#B48E45" },
        ivory: "#F7F4EA",
        charcoal: "#202824",
        mist: "#E9EDE9",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Tahoma", "Arial", "sans-serif"],
      },
      borderRadius: { xl: "0.9rem", "2xl": "1.25rem" },
      boxShadow: {
        card: "0 1px 2px rgba(6,75,53,.06), 0 4px 16px rgba(6,75,53,.06)",
        lift: "0 8px 30px rgba(6,75,53,.12)",
      },
    },
  },
  plugins: [],
} satisfies Config;
