import { Landing } from '../landing';
import { Vertical } from '../vertical';
import Tour from './_tour.mdx';

export default class Mvc extends Vertical {
  pages = [
    'introduction',
    'getting-started',
    'why-classes',
    'migrating-from-hooks',
    'comparisons',
    'examples',
    'guides',
    'api'
  ];

  Index() {
    return (
      <Landing
        name="MVC"
        title="State and behavior, in one class."
        about="Fields are the state, methods are the handlers, and a component updates when a value it read changes. Works in the React app you already have."
        start="/mvc/getting-started"
        install="npm install @expressive/mvc @expressive/react">
        <Tour />
      </Landing>
    );
  }
}
