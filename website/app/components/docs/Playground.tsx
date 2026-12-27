import { Link } from 'react-router';
import { examples } from '@/routes/examples/loader';
import Example from '@/components/example/Example';

interface PlaygroundProps {
  of: string;
  height?: number;
}

export default function Playground({ of, height = 480 }: PlaygroundProps) {
  if (!examples[of])
    throw new Error(`No example found for <Playground of="${of}" />`);

  return (
    <div className="not-prose my-6">
      <div style={{ height }}>
        <Example name={of} />
      </div>
      <div className="mt-2 text-right">
        <Link
          className="text-sm text-fd-muted-foreground no-underline hover:text-fd-foreground"
          to={`/examples/${of}`}>
          Open in Playground →
        </Link>
      </div>
    </div>
  );
}
