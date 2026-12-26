declare module "virtual:docs-search" {
  const documents: import("./kit/search.vite").Document[];
  export default documents;
}
