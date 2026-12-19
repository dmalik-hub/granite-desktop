import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  StructuredListBody,
  StructuredListCell,
  StructuredListRow,
  StructuredListWrapper,
  Tag
} from '@carbon/react';
import { Logout } from '@carbon/icons-react';
import Initials from '../shell/Initials.jsx';
import { CrumbLink } from './PlaceholderPage.jsx';

/** Read-only profile for now; editing arrives with profile management in step 3. */
export default function ProfilePage({ user, account, onSignOut, navigate }) {
  const rows = [
    ['Name', user.displayName],
    ['Username', user.username],
    ['Email', user.email || 'Not set'],
    ['Role', user.roleName],
    ['Workspace', account?.businessName],
    ['Last sign-in', user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Now']
  ];

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>Profile</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-profile-head">
        <Initials name={user.displayName} />
        <div>
          <h1 className="granite-page__title">{user.displayName}</h1>
          <Tag type="purple">{user.roleName}</Tag>
        </div>
      </div>
      <StructuredListWrapper aria-label="Profile details" isCondensed>
        <StructuredListBody>
          {rows.map(([label, value]) => (
            <StructuredListRow key={label}>
              <StructuredListCell noWrap>{label}</StructuredListCell>
              <StructuredListCell>{value}</StructuredListCell>
            </StructuredListRow>
          ))}
        </StructuredListBody>
      </StructuredListWrapper>
      <p className="granite-type-body-01 granite-muted granite-gap">
        Editing your profile, password and the account holder details arrives in step 3.
      </p>
      <Button kind="tertiary" renderIcon={Logout} iconDescription="Sign out" onClick={onSignOut}>
        Sign out
      </Button>
    </div>
  );
}
