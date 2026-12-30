import { Landing } from '../landing';
import { Vertical } from '../vertical';
import Tour from './_tour.mdx';

export default class Process extends Vertical {
  pages = ['getting-started', 'failure', 'waiting', 'examples'];

  Index() {
    return (
      <Landing
        name="Steps"
        title="A process that can take itself back."
        about="Write each step as a method. If one fails, what the others did is undone, newest first."
        start="/steps/getting-started"
        install="npm install @expressive/steps @expressive/mvc">
        <Tour />
      </Landing>
    );
  }
}
