import { LogoF } from "./Logo";

// Foto do produto ou um placeholder com a marca quando ainda não há foto.
export function ProductThumb({ url, name, className = "" }: { url: string | null; name: string; className?: string }) {
  if (url) return <img src={url} alt={name} loading="lazy" className={`object-cover ${className}`} />;
  return (
    <div className={`flex items-center justify-center bg-gradient-to-br from-accent to-muted ${className}`} aria-hidden="true">
      <LogoF className="h-1/3 w-1/3 opacity-40" />
    </div>
  );
}
