import { Component } from '@expressive/mvc';
import { Steps } from '@expressive/steps';

import { style } from '../home/style';
import { Icon } from '../icon';
import { Panel } from '../results';

const pause = () => new Promise((done) => setTimeout(done, 900));

/** As the snippet above it, with what each step would show. It opens on how a run ends. */
class Trip extends Steps {
  flight = 'cancelled';
  hotel = 'no rooms';

  async run() {
    this.flight = '';
    this.hotel = '';
    this.bookFlight();
    this.bookHotel();

    await this;
  }

  protected async bookFlight() {
    this.flight = 'booking…';
    await pause();
    this.flight = 'booked';

    this.then.on({
      reset: async () => {
        this.flight = 'cancelling…';
        await pause();
        this.flight = 'cancelled';
      }
    });
  }

  protected async bookHotel() {
    this.is.hotel = 'booking…';
    await pause();
    this.is.hotel = 'no rooms';
    throw new Error(this.hotel);
  }
}

export class Booking extends Component {
  trip = new Trip();

  book() {
    this.trip.run().catch(() => {});
  }

  render() {
    const { book, trip } = this;
    const { flight, hotel } = trip;
    const busy = [flight, hotel].some((each) => each.endsWith('…'));
    const failed = hotel == 'no rooms';
    const cancelled = flight == 'cancelled';

    return (
      <Panel>
        <div _row>
          <button type="button" disabled={busy} onClick={book}>
            trip.run()
          </button>
          <dl>
            <dt>Flight</dt>
            <dd _gone={cancelled} _done={flight == 'booked'}>
              {cancelled && <Icon of="restart" size={13} />}
              {flight || '-'}
            </dd>
            <dt>Hotel</dt>
            <dd _failed={failed}>
              {failed && <Icon of="close" size={13} />}
              {hotel || '-'}
            </dd>
          </dl>
        </div>
      </Panel>
    );
  }
}

style(Booking, ($) => ({
  _row: {
    row: 16,
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    fontSize: '13px',
    lineHeight: '20px'
  },
  _button: {
    padding: [6, 12],
    fontFamily: $.mono,
    fontSize: '13px',
    lineHeight: '20px',
    background: $.paper,
    edge: true,
    borderRadius: 99,
    $coarse: { minHeight: 44 },
    transition: { background: 150 },
    ':hover': { background: $.fill },
    ':disabled': { opacity: 0.5 }
  },
  _dl: {
    display: 'grid',
    gridTemplateColumns: 'max-content 7.5rem',
    gap: [4, 16],
    margin: 0
  },
  _dt: { color: $.soft },
  _dd: { row: 6, margin: 0, fontFamily: $.mono },
  _done: { color: $.accent },
  _gone: { color: $.soft },
  _failed: { color: '#e5484d' }
}));
