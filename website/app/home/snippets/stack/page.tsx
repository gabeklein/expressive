// app/(blog)/[slug].tsx
import { Route } from '@expressive/web';
import { set } from '@expressive/mvc';
import { read } from '../../api/blog';

export default class Post extends Route {
  slug = '';
  post = set(() => read(this.slug), true);

  Index() {
    return <article>{this.post.body}</article>;
  }
}
