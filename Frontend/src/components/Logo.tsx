/**
 * Static CloudGuard brand logo. Decorative: the adjacent wordmark already
 * names the product, so the image is hidden from assistive technology.
 */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    // A fixed-size static asset needs no Next.js image optimisation.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="brand-mark"
      src="/logo.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      decoding="async"
    />
  );
}
