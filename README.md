# backend

.env - shared constants between all services

.env.[service] - service specific constants (ex: .env.account)

To run the backend services, we are currently using deno.

Account service
```
deno run account-dev
```
Listing service
```
deno run listing-dev
```
Testing
```
deno run test
```
