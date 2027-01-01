import { Snippet } from '../home/snippet';
import relations from '../home/snippets/orm/relations.ts?snippet';
import rows from '../home/snippets/orm/rows.ts?snippet';
import user from '../home/snippets/orm/user.ts?snippet';
import { Feature, Landing, Ways } from '../landing';
import { UserResult } from '../results';
import { Vertical } from '../vertical';

export default class Orm extends Vertical {
  site = 'Expressive ORM';
  pages = [
    'getting-started',
    'relations',
    'queries',
    'pages',
    'schema',
    'databases'
  ];

  Index() {
    return (
      <Landing
        name="ORM"
        of="@expressive/sql"
        kicker="SQL, as live objects"
        title={
          <>
            A table
            <br />
            is a class.
          </>
        }
        about="Declare columns as fields, then query, relate and watch rows as live objects. There is no schema file and no code to generate. SQLite to start with, Postgres when you need it."
        glow="oklch(0.6 0.12 185)"
        install="npm install @expressive/sql @expressive/mvc"
        demo={
          <>
            <Snippet of={user} />
            <UserResult />
          </>
        }>
        <Feature
          shaded
          title="Rows are Models."
          about="An effect or a component reading a row updates when the row does, as with any other Model."
          to="/orm/getting-started"
          more="Write and read">
          <Snippet of={rows} />
        </Feature>
        <Feature
          flip
          title="Relations are properties."
          about="One side is stored as an id and read as the row itself. The other is a list which loads when it is first needed."
          to="/orm/relations"
          more="About relations">
          <Snippet of={relations} />
        </Feature>
        <Ways
          shaded
          title="Where to go."
          of={[
            {
              to: '/orm/getting-started',
              label: 'Getting started',
              about: 'Declare a table, then write and query it'
            },
            {
              to: '/orm/pages',
              label: 'Use from a page',
              about: 'Read and write rows in the browser, under rules you give'
            },
            {
              to: '/orm/schema',
              label: 'Schema changes',
              about: 'What the database does when a class changes'
            },
            {
              to: '/orm/databases',
              label: 'Databases',
              about: 'SQLite, Postgres, and memory for tests'
            }
          ]}
        />
      </Landing>
    );
  }
}
