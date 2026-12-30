import { Landing } from '../landing';
import { Vertical } from '../vertical';
import Tour from './_tour.mdx';

export default class Data extends Vertical {
  pages = ['getting-started', 'relations', 'postgres'];

  Index() {
    return (
      <Landing
        name="Data"
        title="A table is a class."
        about="Declare columns as fields, then query, relate and watch rows as live objects. SQLite to start with, Postgres when you need it."
        start="/data/getting-started"
        install="npm install @expressive/sql @expressive/mvc">
        <Tour />
      </Landing>
    );
  }
}
