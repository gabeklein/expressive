// app/index.tsx
export default class Site extends Route {
  Frame({ children }: Props) {
    return (
      <>
        <NavLinks />
        <main>{children}</main>
      </>
    );
  }
}

// app/(guides)/index.tsx
export default class Guides extends Route {
  label = "Guides";

  Index() {
    return <h1>Guides</h1>;
  }
}
