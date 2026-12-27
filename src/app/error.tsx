"use client";
export default function ErrorView({reset}:{reset:()=>void}) {
  return <section className="surface" role="alert">
    <h1 className="title">This view couldn’t load</h1>
    <p className="my-4">Check your connection and try loading the latest records.</p>
    <button className="action" onClick={reset}>Try again</button>
  </section>;
}
