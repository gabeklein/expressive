import { Snippet } from '../home/snippet';
import expense from '../home/snippets/steps/expense.ts?snippet';
import plan from '../home/snippets/steps/plan.ts?snippet';
import retry from '../home/snippets/steps/retry.ts?snippet';
import stop from '../home/snippets/steps/stop.ts?snippet';
import trip from '../home/snippets/steps/trip.ts?snippet';
import { Feature, Landing, Running, Ways } from '../landing';
import { Vertical } from '../vertical';
import { Booking } from './booking';

export default class Steps extends Vertical {
  site = 'Expressive Steps';
  pages = [
    'getting-started',
    'undo',
    'order',
    'parallel',
    'retries',
    'waiting',
    'pages',
    'servers',
    'testing',
    'reference',
    'checkout'
  ];

  Index() {
    return (
      <Landing
        name="Steps"
        of="@expressive/steps"
        kicker="Jobs, as classes"
        title={
          <>
            No hotel?
            <br />
            Cancel the flight.
          </>
        }
        about="Write a job as a class, and each method is a step. Say how to undo a step right where you do it. If a later one fails, those run by themselves, newest first."
        glow="oklch(0.62 0.17 20)"
        install="npm install @expressive/steps @expressive/mvc"
        examples="/steps/checkout"
        demo={
          <>
            <Snippet of={trip} />
            <Booking />
          </>
        }>
        <Feature
          shaded
          title="The plan is in one place."
          about="In turn, together, or fine to fail: run says so, from top to bottom. Each step makes one call, and leaves the rest to functions of yours."
          to="/steps/order"
          more="About order">
          <Snippet of={plan} />
        </Feature>
        <Feature
          flip
          title="Try again, or try something else."
          about="Repeat the part which failed and leave the rest alone. How often, and for which errors, is code you can read."
          to="/steps/retries"
          more="About retries">
          <Snippet of={retry} />
        </Feature>
        <Feature
          shaded
          title="It can wait for a person."
          about="Name the steps which answer, and the run pauses until one is called. Add a time limit if nobody might."
          to="/steps/waiting"
          more="About waiting">
          <Snippet of={expense} />
        </Feature>
        <Feature
          flip
          title="A page can follow along."
          about="Status, results and the answers wanted now are fields a component reads. Place this order, then press Stop to see it taken back."
          to="/steps/pages"
          more="Show a run">
          <Running of="steps/checkout" height={560} />
        </Feature>
        <Feature
          shaded
          title="It lives in memory."
          about="There is no queue, worker or database to set up. That also means a run ends with its process: after a crash nothing resumes, and nothing is undone."
          to="/steps/undo#when-the-process-ends"
          more="Plan for that">
          <Snippet of={stop} />
        </Feature>
        <Ways
          title="Where to go."
          of={[
            {
              to: '/steps/getting-started',
              label: 'Getting started',
              about: 'When to use it, a first class, and the rules'
            },
            {
              to: '/steps/undo',
              label: 'Undo',
              about: 'Exactly what goes back, and what does not'
            },
            {
              to: '/steps/parallel',
              label: 'In parallel',
              about: 'Several at once, each with its own state'
            },
            {
              to: '/steps/servers',
              label: 'On a server',
              about: 'Start from a request or a command, and stop cleanly'
            },
            {
              to: '/steps/testing',
              label: 'Testing',
              about: 'Check the undo, and skip three days of waiting'
            },
            {
              to: '/steps/checkout',
              label: 'Checkout',
              about: 'A whole example, running beside its source'
            }
          ]}
        />
      </Landing>
    );
  }
}
