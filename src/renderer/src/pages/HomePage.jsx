import { useEffect, useState } from 'react';
import { InlineNotification, SkeletonText, StructuredListBody, StructuredListCell, StructuredListHead, StructuredListRow, StructuredListWrapper, Tile, Grid, Column } from '@carbon/react';
import { api } from '../api.js';

const COUNT_LABELS = {
  users: 'Users',
  spaces: 'Spaces',
  folders: 'Folders',
  projects: 'Projects',
  tasks: 'Tasks'
};

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function HomePage({ user, account }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.dbInfo().then(setInfo).catch((e) => setError(e.message));
  }, []);

  return (
    <div className="granite-page">
      <h1 className="granite-page__title">
        {greeting()}, {user.firstName || user.displayName}
      </h1>
      <p className="granite-type-body-01 granite-muted">
        {account?.businessName} · Signed in as {user.username} ({user.roleName}) · Stored on this PC
      </p>

      {error && <InlineNotification kind="error" title="Database problem" subtitle={error} hideCloseButton />}
      {!info && !error && <SkeletonText paragraph lineCount={4} />}

      {info && (
        <>
          <Grid withRowGap className="granite-tiles">
            {Object.entries(COUNT_LABELS).map(([key, label]) => (
              <Column as={Tile} sm={2} md={4} lg={4} key={key}>
                <div className="granite-type-label-01">{label}</div>
                <div className="granite-tile-value">{info.counts[key]}</div>
              </Column>
            ))}
          </Grid>

          <StructuredListWrapper aria-label="Database details">
            <StructuredListHead>
              <StructuredListRow head>
                <StructuredListCell head>Local database</StructuredListCell>
                <StructuredListCell head />
              </StructuredListRow>
            </StructuredListHead>
            <StructuredListBody>
              <StructuredListRow>
                <StructuredListCell>File</StructuredListCell>
                <StructuredListCell>{info.path}</StructuredListCell>
              </StructuredListRow>
              <StructuredListRow>
                <StructuredListCell>Schema version</StructuredListCell>
                <StructuredListCell>{info.schemaVersion}</StructuredListCell>
              </StructuredListRow>
              <StructuredListRow>
                <StructuredListCell>SQLite version</StructuredListCell>
                <StructuredListCell>{info.sqliteVersion}</StructuredListCell>
              </StructuredListRow>
            </StructuredListBody>
          </StructuredListWrapper>
        </>
      )}
    </div>
  );
}
