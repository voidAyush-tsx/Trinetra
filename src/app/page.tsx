import Link from "next/link";

const workspaces = [
  {
    href: "/learn", name: "Learn", description: "Courses and lessons",
    color: "bg-teal-50 text-teal-800",
    icon: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  },
  {
    href: "/support", name: "Support", description: "Help requests and replies",
    color: "bg-indigo-50 text-indigo-700",
    icon: "M20 14a4 4 0 0 1-4 4h-6l-6 4V7a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4zM8.5 9h7m-7 4h4",
  },
  {
    href: "/ops", name: "Operations", description: "Case review and diagnostics",
    color: "bg-amber-50 text-amber-800",
    icon: "M3 4h7v9H3zM14 4h7v5h-7zM3 17h7v3H3zM14 13h7v7h-7z",
  },
];

export default function Home() {
  return (
    <>
      <div className="banner rounded-3xl px-7 py-10 sm:px-12 sm:py-14">
        <div className="md:w-[54%]">
          <p className="mb-4 text-xs font-bold uppercase tracking-[0.18em] text-teal-800">Workspace preview</p>
          <h1 className="text-4xl font-bold tracking-tight lg:text-5xl">Welcome to Trinetra</h1>
          <p className="mt-4 max-w-md text-base leading-7 text-slate-700 sm:text-lg">
            Choose a workspace to explore. Course access, support requests and case reviews are currently unavailable.
          </p>
        </div>
      </div>
      <nav aria-label="Workspaces" className="mt-7 grid gap-5 md:grid-cols-3">
        {workspaces.map(({ href, name, description, color, icon }) => (
          <Link key={href} href={href} className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs md:p-6 transition hover:border-teal-500 hover:shadow-md lg:p-8">
            <div className="mb-3 flex items-center justify-between md:mb-6">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" className={`size-12 rounded-xl p-3 ${color}`}>
                <path d={icon}/>
              </svg>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 text-slate-500 group-hover:text-teal-800" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M3 12h17m-7-7 7 7-7 7"/>
              </svg>
            </div>
            <h2 className="text-2xl font-bold tracking-tight">{name}</h2>
            <p className="mt-1 text-slate-600">{description}</p>
          </Link>
        ))}
      </nav>
    </>
  );
}
