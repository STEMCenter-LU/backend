# backend

.env - shared constants between all services

.env.[service] - service specific constants (ex: .env.account)

Google sign in (account service, `.env.account`):

- `GOOGLE_CLIENT_ID` - OAuth client id, the same one the frontend uses. ID tokens for any other audience are rejected
- Who can sign in comes from the school model: the email domain has to be in a school's `emailDomains`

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
