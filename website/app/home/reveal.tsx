import { Component, ref } from '@expressive/mvc';

import { style } from './style';

/** Fades its content in as it comes into view. */
export class Reveal extends Component {
  delay = 0;
  shown = false;

  root = ref<HTMLDivElement>((element) => {
    const observer = new IntersectionObserver(
      ([{ isIntersecting }]) => {
        if (!isIntersecting) return;

        this.shown = true;
        observer.disconnect();
      },
      { rootMargin: '0px 0px -8% 0px' }
    );

    observer.observe(element);
    return () => observer.disconnect();
  });

  render() {
    const { delay, props, root, shown } = this;

    return (
      <div _away={!shown} ref={root} style={{ transitionDelay: `${delay}ms` }}>
        {props.children}
      </div>
    );
  }
}

style(Reveal, {
  transition: {
    opacity: { duration: 700, easing: 'ease-out' },
    transform: { duration: 700, easing: 'ease-out' }
  },
  _away: { opacity: 0, transform: 'translateY(24px)' },
  $still: { transition: 'none', _away: { opacity: 1, transform: 'none' } }
});
