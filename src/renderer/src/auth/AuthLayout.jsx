import { Column, Grid, Theme } from '@carbon/react';
import logoUrl from '../assets/logo.svg';

/**
 * Split-screen sign-in (Carbon login pattern): the brand panel and the form
 * both sit on Carbon's 2x Grid, the form centred in its half.
 */
export default function AuthLayout({ children }) {
  return (
    <Theme theme="g100" className="granite-auth">
      <Grid fullWidth condensed className="granite-auth__grid">
        <Column sm={4} md={3} lg={6} className="granite-auth__brand">
          <img src={logoUrl} alt="" width={64} height={64} className="granite-auth__logo" />
          <div>
            <p className="granite-auth__name">Granite</p>
            <p className="granite-auth__tagline">
              Projects, campaigns and client work, organised in one place. Everything stays on this PC.
            </p>
          </div>
        </Column>
        <Column as={Theme} theme="white" sm={4} md={5} lg={10} className="granite-auth__panel">
          <Grid>
            <Column sm={4} md={5} lg={{ span: 6, offset: 2 }} className="granite-auth__form">
              {children}
            </Column>
          </Grid>
        </Column>
      </Grid>
    </Theme>
  );
}
