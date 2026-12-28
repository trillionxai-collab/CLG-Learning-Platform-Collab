import Image from "next/image";

const COLORS = ["#126845", "#27506b", "#6b5a27", "#5b3b56", "#8a4b2d", "#3f5f8a"];

/** A person's photo, or their first letter on a colour that stays the same for them. */
export function Avatar({ name, photo, className = "h-10 w-10 text-[18px]" }: { name: string; photo: string | null; className?: string }) {
  const color = COLORS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % COLORS.length];
  return (
    <span
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full text-surface ${className}`}
      style={{ backgroundColor: color }}
    >
      {photo ? <Image src={photo} alt="" fill unoptimized className="object-cover" /> : name.charAt(0)}
    </span>
  );
}
