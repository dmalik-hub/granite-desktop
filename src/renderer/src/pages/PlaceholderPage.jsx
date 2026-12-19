import { Breadcrumb, BreadcrumbItem, Tile } from '@carbon/react';
import { PAGES } from '../routes.js';

/** A breadcrumb step that navigates inside the app instead of following a URL. */
export function CrumbLink({ onClick, children }) {
  return (
    <BreadcrumbItem
      href="#"
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
    >
      {children}
    </BreadcrumbItem>
  );
}

/** Empty page used until step 3 builds the real screen. */
export default function PlaceholderPage({ pageKey, title, trail = [], description, query, navigate }) {
  const page = PAGES[pageKey] ?? {};
  const Icon = page.icon;
  const heading = title ?? page.title;

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        {trail.map((t) => (
          <CrumbLink key={t.id} onClick={() => navigate({ page: t.page, id: t.id })}>
            {t.name}
          </CrumbLink>
        ))}
        <BreadcrumbItem isCurrentPage>{heading}</BreadcrumbItem>
      </Breadcrumb>
      <h1 className="granite-page__title">{heading}</h1>
      <p className="granite-type-body-01 granite-muted">{description ?? page.description}</p>

      <Tile className="granite-empty">
        {Icon && <Icon size={32} className="granite-empty__icon" aria-hidden="true" />}
        <h2 className="granite-type-heading-03">
          {query ? `Search for "${query}"` : 'Nothing here yet'}
        </h2>
        <p className="granite-type-body-01">
          This screen is part of step 3 of the Granite plan. The navigation and your local database are ready for it.
        </p>
      </Tile>
    </div>
  );
}
