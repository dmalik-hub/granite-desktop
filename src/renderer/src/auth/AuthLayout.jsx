import { Theme } from '@carbon/react';
import logoUrl from '../assets/logo.svg';

/** Two-panel layout for the setup and sign-in screens. */
export default function AuthLayout({ children }) {
  return (
    <div className="granite-auth">
      <Theme theme="g100" className="granite-auth__brand">
        <img src={logoUrl} alt="" width={64} height={64} className="granite-auth__logo" />
        <div>
          <p className="granite-auth__name">Granite</p>
          <p className="granite-auth__tagline">
            Projects, campaigns and client work, organised in one place. Everything stays on this PC.
          </p>
        </div>
      </Theme>
      <Theme theme="white" className="granite-auth__panel">
        <div className="granite-auth__form">{children}</div>
      </Theme>
    </div>
  );
}
