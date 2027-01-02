import { BrowserRouter, NavLinks, Route } from "@expressive/url";

const App = () => (
  <BrowserRouter>
    <Route as={Frame}>
      <Route as={Home} label="Home" />
      <Route to="guides" as={Guides} label="Guides">
        <Route to="start" as={Start} label="Start" />
        <Route to="deploy" as={Deploy} label="Deploy" />
      </Route>
    </Route>
  </BrowserRouter>
);

const Frame = ({ children }: Props) => (
  <>
    <NavLinks />
    <main>{children}</main>
  </>
);
