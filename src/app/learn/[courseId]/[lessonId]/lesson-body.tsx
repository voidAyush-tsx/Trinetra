import "server-only";
import { Lightbulb } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";

const SQL_EXAMPLE = "SELECT title, author\nFROM library_books;";

export function LessonBody() {
  return (
    <div className="max-w-3xl space-y-6 text-base leading-7 text-slate-700">
      <header className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-teal-950 sm:text-3xl">
          Lesson 1 · Choose columns with SELECT
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Learn how to pick only the columns you need from a relational table.
        </p>
      </header>

      <p>
        Imagine a library catalogue with a shelf number, title and author for each book. To print a
        reading list, you only need two of those columns.
      </p>

      <div className="overflow-hidden rounded-xl border border-teal-950/15 bg-teal-950 shadow-xs">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs text-teal-100/80">
          <span className="font-mono font-semibold uppercase tracking-wider">SQL</span>
          <CopyButton
            value={SQL_EXAMPLE}
            label="Copy SQL"
            copiedLabel="Copied"
            size="xs"
            className="border-white/20 bg-white/10 text-white hover:border-teal-100 hover:bg-white/20"
          />
        </div>
        <pre className="overflow-x-auto p-5 font-mono text-sm leading-7 text-teal-100 sm:p-6">
          <code>
            <span className="font-semibold text-amber-500">SELECT</span>{" "}
            <span className="text-white">title, author</span>
            {"\n"}
            <span className="font-semibold text-amber-500">FROM</span>{" "}
            <span className="text-teal-100">library_books;</span>
          </code>
        </pre>
      </div>

      <p>
        <strong className="font-semibold text-teal-950">SELECT</strong> names the columns to return.{" "}
        <strong className="font-semibold text-teal-950">FROM</strong> names the table. Each book
        still gets a row, but the shelf number stays out of the result.
      </p>

      <div className="flex gap-3.5 rounded-xl border border-teal-200 bg-teal-50/80 p-5 text-sm leading-6 text-teal-950">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-white text-teal-800 ring-1 ring-inset ring-teal-200">
          <Lightbulb className="size-4" aria-hidden="true" />
        </span>
        <p>
          <strong>Try it</strong> · How would you list just the titles?
        </p>
      </div>
    </div>
  );
}
