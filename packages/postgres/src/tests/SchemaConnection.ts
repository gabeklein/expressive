import { PostgresConnection } from '../PostgresConnection';

export class SchemaConnection extends PostgresConnection {
  declare query: any;
  declare exec: any;
  declare listen: any;
}
