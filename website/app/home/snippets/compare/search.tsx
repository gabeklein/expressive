class Search extends Component {
  query = '';

  get found() {
    return CITIES.filter((x) => x.includes(this.query));
  }

  render() {
    const { query, found, is } = this;

    return (
      <>
        <input
          value={query}
          onChange={(e) => (is.query = e.target.value)}
        />
        <p>{found.join(', ')}</p>
      </>
    );
  }
}

// In a component you already have
function Sidebar() {
  const [open, setOpen] = useState(true);

  return open && <Search />;
}
