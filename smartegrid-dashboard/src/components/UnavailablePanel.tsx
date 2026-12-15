export function UnavailablePanel({ title, detail }: { title: string; detail: string }) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      <p className="notice">{detail}</p>
    </section>
  );
}
