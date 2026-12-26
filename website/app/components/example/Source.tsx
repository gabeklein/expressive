import { Component, set } from '@expressive/mvc';

import { examples, highlight } from '@/routes/examples/loader';

export default class Source extends Component {
  name = '';
  file = '';
  html = set(() => highlight(this.name, this.file), false);

  render() {
    const { file, html, name } = this;

    return (
      <div
        data-line-numbers
        tabIndex={0}
        role="region"
        aria-label={`${file} source`}
        className="shiki min-h-0 flex-1 overflow-auto! rounded-none! py-3.5 text-[0.8125rem] leading-6 focus-visible:outline-1 focus-visible:outline-offset-[-2px] focus-visible:outline-fd-ring">
        {html ? (
          <pre>
            <code className="flex flex-col" dangerouslySetInnerHTML={{ __html: html }} />
          </pre>
        ) : (
          <pre>
            <code className="flex flex-col">
              {examples[name][file].trimEnd().split('\n').map((line, i) => (
                <span className="line" key={i}>{line}</span>
              ))}
            </code>
          </pre>
        )}
      </div>
    );
  }
}
