import { readFile } from "node:fs/promises";
import path from "node:path";
import Markdown from "react-markdown";

/**
 * Renders content/legal/<name>.md on a plain centered page. The legal pages
 * are public (signed out too), so they sit outside the learner shell.
 */
export async function LegalDocument({ name, title }: { name: string; title: string }) {
  const text = await readFile(path.join(process.cwd(), "content", "legal", `${name}.md`), "utf8");
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-gutter-md px-gutter-md py-gutter-xl">
      <h1 className="font-headline text-display-lg text-on-surface">{title}</h1>
      <div className="flex flex-col gap-gutter-md font-body text-body-md text-on-surface-variant [&_a]:text-primary [&_a]:underline [&_h2]:text-headline-md [&_h2]:text-on-surface [&_h3]:text-headline-sm [&_h3]:text-on-surface [&_li]:ml-gutter-lg [&_ol]:list-decimal [&_ul]:list-disc">
        <Markdown>{text}</Markdown>
      </div>
    </main>
  );
}
