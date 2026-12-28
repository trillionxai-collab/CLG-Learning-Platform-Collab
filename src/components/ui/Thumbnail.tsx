import Image from "next/image";
import { publicUrl } from "@/lib/storage";

/**
 * 16:9 course image from the public thumbnails bucket. With no thumbnail it
 * renders a plain surface-colour block. A path starting with "/" is a file in
 * `public` (the affiliate demo's pictures). Children (badges, progress bars) are
 * positioned over it.
 */
export function Thumbnail({
  path,
  alt,
  className = "",
  children,
}: {
  path: string | null;
  alt: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={`relative aspect-video overflow-hidden bg-surface-container ${className}`}>
      {path && (
        // Public URLs are already CDN-served, so skip the image optimiser.
        <Image
          src={path.startsWith("/") ? path : publicUrl("thumbnails", path)}
          alt={alt}
          fill
          unoptimized
          sizes="(min-width: 1024px) 33vw, 100vw"
          className="object-cover"
        />
      )}
      {children}
    </div>
  );
}
