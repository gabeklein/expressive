export function GET(this: { id: string }) {
  return { photo: this.id };
}
