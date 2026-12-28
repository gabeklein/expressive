#!/usr/bin/env node
import { main } from "@expressive/cli";
import { Dev } from "@expressive/dev/command";

import { Web } from "./web";

Dev.for(Web);

export default main(import.meta, Dev, { as: "expressive", name: "dev" });
