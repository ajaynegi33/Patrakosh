export type CrayonIllustrationName =
  | "empty-caught-up"
  | "empty-clients"
  | "empty-vehicles"
  | "empty-vault"
  | "spot-csv-import"
  | "spot-owner-lock"
  | "home-renewal-calendar"
  | "home-whatsapp-zero"
  | "home-rc-lookup"
  | "home-breakin-camera"
  | "home-masked-aadhaar"
  | "home-private-vault"
  | "home-excel-export";

interface CrayonIllustrationProps {
  name: CrayonIllustrationName;
  size?: number;
  alt?: string;
  className?: string;
}

export function CrayonIllustration({
  name,
  size = 96,
  alt = "",
  className = "",
}: CrayonIllustrationProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/illustrations/${name}.svg`}
      alt={alt}
      aria-hidden={alt === "" ? true : undefined}
      width={size}
      height={size}
      decoding="async"
      draggable={false}
      className={`pk-spot-enter shrink-0 select-none object-contain ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
