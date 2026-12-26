import { date, str, type Connection, type Field } from '@expressive/orm';
import { codecs as sql } from '@expressive/sql';

type Sized = Field & { precision?: number, collate?: string };

const base = {
  text: sql.get(str)!,
  time: sql.get(date)!
};

function keyed(field: Field){
  const { primary, unique, index, parent } = field;

  return !!(primary || unique || index || parent?.fields.get("id")?.parts?.includes(field));
}

const text: Connection.Codec<Sized> = {
  ...base.text,
  storage(field){
    const { datatype, length, collate } = field;

    if (datatype === "uuid")
      return "char(36)";

    let storage: string = datatype === "text" && keyed(field) ? "varchar(255)" : datatype;

    if (datatype.endsWith("char") && length)
      storage += `(${length})`;

    if (collate)
      storage += ` COLLATE ${collate}`;

    return storage;
  }
};

const time: Connection.Codec<Sized> = {
  ...base.time,
  storage({ datatype, precision }){
    if (datatype === "timestamp")
      return `datetime(${precision ?? 3})`;

    return precision === undefined || datatype === "date" ? datatype : `${datatype}(${precision})`;
  },
  encode(field, value){
    const out = base.time.encode(field, value);

    return field.datatype === "timestamp" ? (out as string).slice(0, 23).replace("T", " ") : out;
  }
};

const codecs: ReadonlyMap<Function, Connection.Codec> = new Map([...sql, [str, text], [date, time]]);

export { codecs };
