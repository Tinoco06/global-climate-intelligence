import { GciMark } from './GciMark';

/**
 * The loading screen's brand (ADR-0022 §2): the mark draws itself, a ripple leaves it, and the wordmark settles.
 * Both are decorative, because the loading screen writes the product's full name next to them.
 */
export function BootBrand({ label }: { label: string }) {
  return (
    <div className="boot-mark">
      <span className="boot-mark-art">
        <span className="gci-wave" aria-hidden="true" />
        <GciMark variant="boot" />
      </span>
      <span className="gci-wordmark" aria-hidden="true">
        {label}
      </span>
    </div>
  );
}
