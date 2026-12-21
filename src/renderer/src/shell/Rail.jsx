import { IconButton } from '@carbon/react';
import { AREAS } from '../routes.js';

/**
 * Icon rail on the far left (ClickUp-style). Each icon picks the area whose
 * list the panel beside it shows. Carbon IconButton (ghost, lg = 48px) with
 * its tooltip naming the icon; icons at 16px as in Carbon's IconButton
 * stories and the left panel spec. The rail is Carbon's side-nav rail width.
 */
export default function Rail({ user, area, onPick }) {
  return (
    <nav aria-label="Areas" className="granite-rail">
      {AREAS.filter((a) => !a.permission || user.permissions.includes(a.permission)).map((a) => (
        <IconButton
          key={a.key}
          kind="ghost"
          size="lg"
          align="right"
          label={a.label}
          isSelected={area === a.key}
          onClick={() => onPick(a)}
        >
          <a.icon />
        </IconButton>
      ))}
    </nav>
  );
}
