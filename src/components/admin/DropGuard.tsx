"use client";

import { useEffect } from "react";

/**
 * In the admin, a file dropped anywhere but a drop zone does nothing; the
 * browser would otherwise open it in the tab and lose the form.
 */
export function DropGuard() {
  useEffect(() => {
    const ignore = (event: DragEvent) => event.preventDefault();
    window.addEventListener("dragover", ignore);
    window.addEventListener("drop", ignore);
    return () => {
      window.removeEventListener("dragover", ignore);
      window.removeEventListener("drop", ignore);
    };
  }, []);
  return null;
}
