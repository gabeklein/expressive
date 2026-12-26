import { known } from "../shared/kept";

export function GET() {
  return Response.json({ known: known() });
}
