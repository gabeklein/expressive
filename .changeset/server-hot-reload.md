---
"@expressive/dev": minor
"@expressive/web": minor
---

Hot reload for server code keeps state. An edit runs that file and the files importing it, no others, and Models they made with `X.new()` stay live with the edited methods. A Model whose fields changed starts over, with those holding it. An edit to a table swaps it together with its connection, keeping its rows. The terminal says what started over, and takes Vite's shortcuts - `r` and enter starts everything over.
