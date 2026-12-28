"use client";

import Form from "next/form";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Icon } from "@/components/ui/Icon";

const roundButton =
  "tap flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-on-surface hover:bg-surface-container md:hidden";

/**
 * Searches the courses on Discover, or what `action` lists. Computers always show the box. Phones show
 * an icon that lays the box over the top bar, where it stays while there are
 * results on screen.
 */
export function SearchBox({ action = "/", label = "Search courses" }: { action?: string; label?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const q = useSearchParams().get("q") ?? "";
  // The page it was opened on: moving to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname || q !== "";
  const input = useRef<HTMLInputElement>(null);

  function show() {
    // iPhones bring up the keyboard only for a focus inside the tap itself.
    flushSync(() => setOpenOn(pathname));
    input.current?.focus();
  }
  function close() {
    setOpenOn(null);
    if (input.current) input.current.value = "";
    if (q) router.push(action);
  }

  return (
    <>
      <button type="button" aria-label="Search" onClick={show} className={`${roundButton} ml-auto ${open ? "invisible" : ""}`}>
        <Icon name="search" />
      </button>
      <Form
        action={action}
        role="search"
        onKeyDown={(event) => {
          if (event.key === "Escape") close();
        }}
        className={`items-center md:static md:mx-auto md:flex md:max-w-[540px] md:flex-1 md:p-0 ${
          open ? "absolute inset-0 flex gap-gutter-xs bg-surface px-gutter-xs" : "hidden"
        }`}
      >
        <button type="button" aria-label="Back" onClick={close} className={roundButton}>
          <Icon name="arrow_back" />
        </button>
        <div className="flex h-9 min-w-0 flex-1 items-center overflow-hidden rounded-full bg-surface-container md:h-10 md:border md:border-outline-variant md:bg-surface md:focus-within:border-primary">
          <input
            key={q}
            ref={input}
            type="search"
            name="q"
            defaultValue={q}
            aria-label={label}
            placeholder={label}
            className="h-full min-w-0 flex-1 bg-transparent px-gutter-md text-[16px] text-on-surface placeholder:text-outline focus:outline-none md:text-[15px] max-md:[&::-webkit-search-cancel-button]:hidden"
          />
          <button
            type="submit"
            aria-label="Search"
            className="tap hidden h-full items-center border-l border-outline-variant bg-surface-container-low px-[18px] text-on-surface hover:bg-surface-container md:flex"
          >
            <Icon name="search" />
          </button>
        </div>
        <button type="button" aria-label="Close search" onClick={close} className={roundButton}>
          <Icon name="close" />
        </button>
      </Form>
    </>
  );
}
