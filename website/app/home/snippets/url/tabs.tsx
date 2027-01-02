<Route to="projects/:id" as={Project}>
  <Route as={Overview} label="Overview" />
  <Route to="tasks" as={Tasks} label="Tasks" />
  <Route to="files" as={Files} label="Files" />
</Route>;

const Project = ({ children }: Props) => (
  <article>
    <nav className="tabs">
      <NavLinks />
    </nav>
    {children}
  </article>
);

// at /projects/42, Tasks links to /projects/42/tasks
