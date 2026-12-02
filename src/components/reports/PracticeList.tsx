/** Which practice sheets were done: each name with its topic, newest first. */
export function PracticeList({ practice }: { practice: { label: string; topic: string | null }[] }) {
  if (practice.length === 0) return null;
  return (
    <ul aria-label="התרגולים שנעשו" className="flex flex-col gap-0.5 text-sm">
      {practice.map((p, i) => (
        <li key={i}>
          <bdi>{p.label}</bdi>
          {p.topic ? (
            <span className="text-text-muted">
              {' · '}
              <bdi>{p.topic}</bdi>
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
