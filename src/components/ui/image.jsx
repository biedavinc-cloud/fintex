import { cn } from "@/lib/utils"

// Plain lazily-loaded image; `fittingType="fit"` keeps the whole picture, anything else fills the box.
export function Image({ src, alt = "", fittingType = "fill", className, ...props }) {
  if (!src) return null
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className={cn(fittingType === "fit" ? "object-contain" : "object-cover", className)}
      {...props}
    />
  )
}
