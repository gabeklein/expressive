$ curl -X POST localhost:3000/api/hold/ada
{"name":"ada","price":20}

# now make hold() charge double, and save
# ran again models/show.ts with 2 importing it in 6ms

$ curl -X POST localhost:3000/api/hold/bob
{"name":"bob","price":40}

$ curl localhost:3000/api/show
{"free":1,"held":["ada","bob"]}
