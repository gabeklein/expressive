import { Docs } from '@expressive/mdx';

export default class Pages extends Docs {
  protected Badge({ children }: { children?: any }) {
    return <mark>{children}</mark>;
  }
}
