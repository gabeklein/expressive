curl localhost:8080/__inspect -d '[
  "act",
  ["call", "Composer.submit"],
  { "until": { "Composer.status": "sent" } }
]'
