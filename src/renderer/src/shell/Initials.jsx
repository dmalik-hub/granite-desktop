// Round initials badge for the signed-in user (Carbon 1.123 does not ship a
// UserAvatar component yet, so this is plain markup styled with Carbon tokens).
export function initialsOf(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts.at(-1)[0]).toUpperCase();
}

export default function Initials({ name }) {
  return (
    <span className="granite-initials" aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}
