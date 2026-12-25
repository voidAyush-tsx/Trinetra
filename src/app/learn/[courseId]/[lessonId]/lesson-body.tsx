import "server-only";

export function LessonBody() {
  return (
    <div className="max-w-3xl space-y-5 leading-7 text-slate-700">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">Lesson 1 · Choose columns with SELECT</h1>
      <p>
        Imagine a library catalogue with a shelf number, title and author for each book.
        To print a reading list, you only need two of those columns.
      </p>
      <pre className="overflow-x-auto rounded-2xl bg-slate-900 p-6 text-sm text-teal-100">
        <code>{"SELECT title, author\nFROM library_books;"}</code>
      </pre>
      <p>
        <strong>SELECT</strong> names the columns to return. <strong>FROM</strong> names the table.
        Each book still gets a row, but the shelf number stays out of the result.
      </p>
      <p className="rounded-xl bg-teal-50 p-5"><strong>Try it</strong> · How would you list just the titles?</p>
    </div>
  );
}
