/** The generated root route: the pages for an address nothing matches and an error nothing caught. */
export const ROOT = `class Root extends Route {
  catch(error) {
    if (error instanceof NotFound) {
      this.fallback = <main><h1>404 - Not found</h1><p>No route matched.</p><a href="/">Home</a></main>;
      return;
    }
    console.error(error);
    return new Promise(retry => {
      this.fallback = <main><h1>Something went wrong</h1>{import.meta.env.DEV && <p>{error.message}</p>}<button onClick={() => retry()}>Try again</button><a href="/">Home</a></main>;
    });
  }
}`;
