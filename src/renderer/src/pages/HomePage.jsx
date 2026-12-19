import { useEffect, useState } from 'react';
import {
  InlineNotification,
  SkeletonText,
  StructuredListBody,
  StructuredListCell,
  StructuredListHead,
  StructuredListRow,
  StructuredListWrapper,
  Tag,
  Tile
} from '@carbon/react';

const COUNT_LABELS = {
  roles: 'Roles',
  permissions: 'Permissions',
  users: 'Users',
  spaces: 'Spaces',
  folders: 'Folders',
  projects: 'Projects',
  tasks: 'Tasks'
};

export default function HomePage({ appInfo }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!window.granite) {
      setError('The app bridge is not available. Start Granite with npm start.');
      return;
    }
    window.granite.db.info().then(setInfo).catch((e) => setError(String(e)));
  }, []);

  return (
    <div>
      <h1 className="cds--type-productive-heading-05 granite-page-title">Welcome to Granite</h1>
      <p className="cds--type-body-long-02">
        Your offline workspace for internal and client marketing projects.{' '}
        {appInfo && <Tag type="cool-gray">v{appInfo.version}</Tag>}
      </p>

      {error && (
        <InlineNotification kind="error" title="Database problem" subtitle={error} hideCloseButton />
      )}

      {!info && !error && <SkeletonText paragraph lineCount={4} />}

      {info && (
        <>
          <div className="granite-tiles">
            {Object.entries(COUNT_LABELS).map(([key, label]) => (
              <Tile key={key}>
                <div className="cds--type-label-01">{label}</div>
                <div className="granite-tile-value">{info.counts[key]}</div>
              </Tile>
            ))}
          </div>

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
