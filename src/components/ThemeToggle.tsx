"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { Button, Tooltip } from "./ui/primitives";

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const label = `Switch to ${theme === "light" ? "dark" : "light"} mode`;

  return (
    <Tooltip content={label}>
      <Button type="button" variant="outline" size="icon" onClick={toggleTheme} aria-label={label}>
        {theme === "light" ? (
          <Moon className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Sun className="h-5 w-5" aria-hidden="true" />
        )}
      </Button>
    </Tooltip>
  );
}
