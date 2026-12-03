---
"@expressive/dev": minor
---

Catch thrown Redirect and NotFound errors during rendering and route unmatched paths through Catch. The NotFound route export and Route.NotFound field are removed. Root Redirect and NotFound exports now refer to rpc's error classes. A `Redirect` to another origin or a path no route serves loads that page in full, thrown from a route `default` as from render. Only a `Redirect` instance navigates - an error carrying a 3xx `status` and `location` reaches `Catch`, from a route `default` as from render.
