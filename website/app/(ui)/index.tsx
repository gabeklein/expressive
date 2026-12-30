import { Landing } from '../landing';
import { Vertical } from '../vertical';
import Tour from './_tour.mdx';
import { Plan } from './plan';

export default class Ui extends Vertical {
  pages = ['getting-started', 'styling', 'email'];

  Plan = Plan;

  Index() {
    return (
      <Landing
        name="UI"
        title="Render it, style it, send it."
        about="A small renderer for class components, styles written beside them as plain objects, and the same JSX for email."
        start="/ui/getting-started"
        install="npm install @expressive/dom @expressive/mvc">
        <Tour />
      </Landing>
    );
  }
}
