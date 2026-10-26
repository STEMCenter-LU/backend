# backend

.env - shared constants between all services
.env.[service] - service specific constants (ex: .env.account)

.env.account - PORT for the account service (4001), run with `deno task account-dev`
.env.listing - PORT for the listing service (4002), run with `deno task listing-dev`
