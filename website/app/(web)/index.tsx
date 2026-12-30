import { Landing } from '../landing';
import { Vertical } from '../vertical';
import Tour from './_tour.mdx';

export default class Web extends Vertical {
  pages = [
    'getting-started',
    'pages',
    'server-calls',
    'mdx',
    'router',
    'examples'
  ];

  Index() {
    return (
      <Landing
        name="Web"
        title="A whole web app, from one install."
        about="Pages from files, typed calls to the server, MDX and static prerendering, on classes you already know. This site is built with it."
        start="/web/getting-started"
        install="npm install @expressive/web @expressive/mvc">
        <Tour />
      </Landing>
    );
  }
}
