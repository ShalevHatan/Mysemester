/** The app's logo (src/app/icon.png). Decorative by default: the name beside it says the same. */
export function Logo({
  className = "size-10",
  label,
}: {
  className?: string;
  label?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a fixed 512px file, no optimizer needed
    <img
      src="/icon.png"
      alt={label ?? ""}
      width={512}
      height={512}
      className={`shrink-0 rounded-[22%] ${className}`}
    />
  );
}
