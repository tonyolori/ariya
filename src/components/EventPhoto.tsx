import { eventPhoto } from "@/lib/event-photos";

/**
 * The event's photo, cropped to whatever box it is given, on a dark ground that shows while it
 * loads (and stays, quietly, if it never does).
 */
export function EventPhoto({
  title,
  category,
  copy = false,
  className = "",
  imgClassName = "",
  sizes = "(min-width: 1024px) 26rem, (min-width: 640px) 50vw, 100vw",
  priority = false,
}: {
  title: string;
  category: string;
  copy?: boolean;
  className?: string;
  imgClassName?: string;
  sizes?: string;
  priority?: boolean;
}) {
  const photo = eventPhoto(title, category, { copy });
  return (
    <div className={`relative overflow-hidden bg-[linear-gradient(160deg,var(--color-night-2),var(--color-abyss))] ${className}`}>
      {photo && (
        // Unsplash's CDN already serves each width, so next/image would only resize it twice.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo.src}
          srcSet={photo.srcSet}
          sizes={sizes}
          alt=""
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          decoding="async"
          className={`absolute inset-0 h-full w-full object-cover ${imgClassName}`}
        />
      )}
    </div>
  );
}
