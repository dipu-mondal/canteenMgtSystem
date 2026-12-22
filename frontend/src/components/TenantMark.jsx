/**
 * The tenant's own mark at the top of the sidebar: the logo the org admin uploaded, and while
 * there is none, a circle drawn from the first word of the canteen's name — all capped at 12px
 * font-size, never changing. It is never the product's logo — that belongs to the sign-in pages.
 */
export default function TenantMark({ logo, initial, name, size = 'large' }) {
  const className = size === 'large' ? 'tenant-logo' : `tenant-logo tenant-logo--${size}`;

  if (logo) {
    return <img className={className} src={logo} alt={`${name ?? 'Canteen'} logo`} />;
  }

  // take the first word of the name, uppercase it, and put it in the circle
  const display = initial ?? (name ?? '').trim().split(/\s+/)[0]?.[0]?.toUpperCase() ?? '.';

  return (
    <div
      className={`${className} tenant-logo--initial`}
      aria-label={`${name ?? 'Canteen'} logo`}
      role="img"
    >
      {display}
    </div>
  );
}