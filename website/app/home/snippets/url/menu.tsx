class Menu extends NavLinks {
  List({ children }: Props) {
    return <ul className="menu">{children}</ul>;
  }

  Item({ path, label, active, children }: Entry) {
    return (
      <li className={active ? "here" : ""}>
        <Link to={path}>{label}</Link>
        {children}
      </li>
    );
  }
}
